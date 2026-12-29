import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import EnStorStarkAPI
import HTTPTypes
import OpenAPIRuntime
import OpenAPIURLSession

/// The app's entry point to the JSON API (`/api/v1`).
///
/// It wraps the generated `Client`: it adds the bearer token, converts problem responses
/// into `APIError.problem`, and returns plain values. All methods throw `APIError`.
public final class APIClient: Sendable {
    public let serverOrigin: URL
    private let tokens: TokenBox
    private let client: Client
    private let transport: any ClientTransport
    /// For requests that the generated client cannot make, see `send`.
    private let middlewares: [any ClientMiddleware]

    public convenience init(serverOrigin: URL = AppConfiguration.serverOrigin) {
        self.init(serverOrigin: serverOrigin, transport: URLSessionTransport())
    }

    /// Tests pass a fake transport.
    init(serverOrigin: URL, transport: any ClientTransport) {
        let tokens = TokenBox()
        self.serverOrigin = serverOrigin
        self.tokens = tokens
        self.transport = transport
        self.middlewares = [AuthenticationMiddleware(tokens: tokens), ProblemMiddleware(tokens: tokens)]
        self.client = Client(
            serverURL: serverOrigin.appendingPathComponent("api/v1"),
            // The server writes dates with `Date.toISOString()`, which always has milliseconds.
            configuration: Configuration(dateTranscoder: .iso8601WithFractionalSeconds),
            transport: transport,
            middlewares: [
                AuthenticationMiddleware(tokens: tokens),
                ConditionalHeaderMiddleware(),
                ExplicitBeerNullsMiddleware(),
                ProblemMiddleware(tokens: tokens)
            ]
        )
    }

    /// The bearer token for signed-in requests, or nil in reader mode.
    public var token: String? {
        get { tokens.token }
        set { tokens.token = newValue }
    }

    /// Called (on any thread) when the server rejects the token. The token is already cleared.
    public func setUnauthorizedHandler(_ handler: (@Sendable () -> Void)?) {
        tokens.setUnauthorizedHandler(handler)
    }

    /// Resolves a path from the API (for example `review.image.url`) against the server origin.
    public func url(forPath path: String) -> URL? {
        URL(string: path, relativeTo: serverOrigin)?.absoluteURL
    }

    // MARK: Reader endpoints

    public func reviewMetadata() async throws -> ReviewMetadata {
        try await call {
            switch try await client.getReviewMetadata() {
            case .ok(let ok): return try ok.body.json
            case let other: throw unexpected(other)
            }
        }
    }

    public func reviews(search: String? = nil, sort: ReviewSort = .latest) async throws -> [Review] {
        let search = search?.trimmingCharacters(in: .whitespacesAndNewlines)
        return try await call {
            let query = Operations.ListReviews.Input.Query(
                search: search?.isEmpty == false ? search : nil,
                sort: sort
            )
            switch try await client.listReviews(query: query) {
            case .ok(let ok): return try ok.body.json.reviews
            case let other: throw unexpected(other)
            }
        }
    }

    /// Returns the review and its `ETag`. Send the `ETag` as `If-Match` when you edit it.
    public func review(slug: String) async throws -> Tagged<Review> {
        try await call {
            switch try await client.getReview(path: .init(slug: slug)) {
            case .ok(let ok): return Tagged(value: try ok.body.json, eTag: ok.headers.eTag)
            case let other: throw unexpected(other)
            }
        }
    }

    public func reviewHistory(slug: String) async throws -> ReviewHistory {
        try await call {
            switch try await client.getReviewHistory(path: .init(slug: slug)) {
            case .ok(let ok): return try ok.body.json
            case let other: throw unexpected(other)
            }
        }
    }

    /// Map markers. The device location is never sent to the API.
    public func map() async throws -> ReviewMap {
        try await call {
            switch try await client.getMap() {
            case .ok(let ok): return try ok.body.json
            case let other: throw unexpected(other)
            }
        }
    }

    public func statistics(region: StatisticsRegion) async throws -> ReviewStatistics {
        try await call {
            switch try await client.getStatistics(query: .init(region: region)) {
            case .ok(let ok): return try ok.body.json
            case let other: throw unexpected(other)
            }
        }
    }

    /// All award categories with their current winners, in the catalog's order.
    public func barAwards() async throws -> [BarAward] {
        struct List: Decodable { var categories: [BarAward] }
        return try await call {
            let data = try await send("listBarAwards", .get, path: "/bar-awards")
            return try JSONDecoder().decode(List.self, from: data).categories
        }
    }

    /// Sends a "tipsa om en bar" request. Returns the Swedish confirmation message.
    public func submitReviewRequest(barName: String, location: String, motivation: String?) async throws -> String {
        try await call {
            let body = Components.Schemas.ReviewRequestCreateRequest(
                barName: barName,
                location: location,
                motivation: motivation?.isEmpty == false ? motivation : nil
            )
            switch try await client.createReviewRequest(body: .json(body)) {
            case .accepted(let accepted): return try accepted.body.json.message
            case let other: throw unexpected(other)
            }
        }
    }

    // MARK: Notifications

    /// Registers this device for notifications about new reviews, or refreshes it. With a
    /// token the device belongs to the signed-in reviewer; without one it is anonymous.
    public func registerPushDevice(token: String, environment: APNsEnvironment) async throws {
        try await call {
            let body = Components.Schemas.PushDeviceRegistration(
                platform: .ios,
                token: token,
                apnsEnvironment: environment == .production ? .production : .sandbox
            )
            switch try await client.registerPushDevice(body: .json(body)) {
            case .noContent: return
            case let other: throw unexpected(other)
            }
        }
    }

    /// Stops notifications to this device. Never sends the bearer token (see
    /// `AuthenticationMiddleware`).
    public func unregisterPushDevice(token: String) async throws {
        try await call {
            switch try await client.unregisterPushDevice(body: .json(.init(token: token))) {
            case .noContent: return
            case let other: throw unexpected(other)
            }
        }
    }

    // MARK: Images

    /// A server-scaled WebP copy of a review photo (see `getImage` in the contract).
    public enum ImagePreview: String, Sendable {
        /// At most 768 pixels wide, for list rows and cards.
        case card = "card-v1"
        /// At most 1280 pixels wide, for detail screens and the review form.
        case detail = "detail-v1"
    }

    /// Downloads a review photo. Sends the token, because photos of drafts need it.
    /// Published photos are immutable, so `URLCache` serves them after the first download.
    ///
    /// Pass a `preview` for anything on screen. Originals can be tens of megapixels, and Android
    /// refuses to draw a bitmap over 100 MB.
    public func imageData(path: String, preview: ImagePreview? = nil) async throws -> Data {
        guard var url = url(forPath: path) else {
            throw APIError.invalidResponse("Invalid image path: \(path)")
        }
        if let preview {
            guard var components = URLComponents(url: url, resolvingAgainstBaseURL: true) else {
                throw APIError.invalidResponse("Invalid image path: \(path)")
            }
            components.queryItems = (components.queryItems ?? []) + [URLQueryItem(name: "preview", value: preview.rawValue)]
            guard let previewURL = components.url else {
                throw APIError.invalidResponse("Invalid image path: \(path)")
            }
            url = previewURL
        }
        var request = URLRequest(url: url)
        let token = tokens.token
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw APIError.from(error)
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401, let token {
            tokens.expire(sentToken: token)
        }
        guard status == 200 else {
            throw APIError.invalidResponse("Image request failed with status \(status)")
        }
        return data
    }

    // MARK: Sessions

    public struct SignedIn: Sendable {
        public var username: String
        public var token: String
        public var expiresAt: Date
    }

    /// Signs in. The caller stores the token and sets `token`.
    public func signIn(username: String, password: String) async throws -> SignedIn {
        try await call {
            let body = Components.Schemas.SessionCreateRequest(username: username, password: password)
            switch try await client.createSession(body: .json(body)) {
            case .created(let created):
                let session = try created.body.json
                return SignedIn(
                    username: session.value1.user.username,
                    token: session.value2.token,
                    expiresAt: session.value1.expiresAt
                )
            case let other: throw unexpected(other)
            }
        }
    }

    /// Checks the token. Throws `APIError.problem` with status 401 when it is not valid.
    public func currentUsername() async throws -> String {
        try await call {
            switch try await client.getCurrentSession() {
            case .ok(let ok): return try ok.body.json.user.username
            case let other: throw unexpected(other)
            }
        }
    }

    /// Invalidates the token on the server.
    public func signOut() async throws {
        try await call {
            switch try await client.deleteCurrentSession() {
            case .noContent: return
            case let other: throw unexpected(other)
            }
        }
    }

    // MARK: Reviewer endpoints

    /// Reviewer usernames for the author picker, sorted with Swedish collation.
    public func users() async throws -> [String] {
        try await call {
            switch try await client.listUsers() {
            case .ok(let ok): return try ok.body.json.users.map(\.username)
            case let other: throw unexpected(other)
            }
        }
    }

    /// Creates a draft. New reviews are always drafts.
    public func createReview(_ fields: ReviewFields, image: ImageUpload) async throws -> Tagged<Review> {
        try await call {
            let body = Components.Schemas.ReviewCreateRequest(value1: fields, value2: .init(image: image))
            switch try await client.createReview(body: .json(body)) {
            case .created(let created): return Tagged(value: try created.body.json, eTag: created.headers.eTag)
            case let other: throw unexpected(other)
            }
        }
    }

    /// Replaces the editable fields. `eTag` is the `ETag` from the last read (sent as
    /// `If-Match`). A nil `image` keeps the current photo. The slug may change.
    public func updateReview(slug: String, eTag: String, _ fields: ReviewFields, image: ImageUpload?) async throws -> Tagged<Review> {
        try await call {
            let body = Components.Schemas.ReviewUpdateRequest(value1: fields, value2: .init(image: image))
            switch try await client.updateReview(path: .init(slug: slug), headers: .init(ifMatch: eTag), body: .json(body)) {
            case .ok(let ok): return Tagged(value: try ok.body.json, eTag: ok.headers.eTag)
            case let other: throw unexpected(other)
            }
        }
    }

    /// Gives an award to a published review, or removes it with a nil `reviewID`. `version` is
    /// the category's from the last read; an older one is a 409.
    public func setBarAwardWinner(category: String, reviewID: String?, version: Int) async throws {
        try await call {
            // The contract requires `reviewId`, also as null.
            let body: [String: Any] = ["reviewId": reviewID ?? NSNull(), "version": version]
            _ = try await send("setBarAwardWinner", .put, path: "/bar-awards/\(category)", json: JSONSerialization.data(withJSONObject: body))
        }
    }

    /// Up to five venues whose name matches `query` (3 to 120 characters). Requires a token.
    public func placeSuggestions(query: String) async throws -> [PlaceSuggestion] {
        try await call {
            switch try await client.searchPlaceSuggestions(body: .json(.init(query: query))) {
            case .ok(let ok): return try ok.body.json.suggestions
            case let other: throw unexpected(other)
            }
        }
    }

    /// Counts reviewed bars near the chosen venue, or near the saved position of `address`.
    /// Requires a token.
    public func nearbyReviews(address: String, excluding slug: String?, placeSelectionID: String? = nil) async throws -> NearbyReviews {
        try await call {
            switch try await client.getNearbyReviews(query: .init(address: address, exclude: slug, placeSelectionId: placeSelectionID)) {
            case .ok(let ok): return try ok.body.json
            case let other: throw unexpected(other)
            }
        }
    }

    /// Deletes the review if it is still the version with `eTag`; otherwise 412.
    public func deleteReview(slug: String, eTag: String) async throws {
        try await call {
            switch try await client.deleteReview(path: .init(slug: slug), headers: .init(ifMatch: eTag)) {
            case .noContent: return
            case let other: throw unexpected(other)
            }
        }
    }

    /// Publishes a draft. Publication is one-way.
    public func publish(slug: String) async throws -> Tagged<Review> {
        try await call {
            switch try await client.publishReview(path: .init(slug: slug)) {
            case .ok(let ok): return Tagged(value: try ok.body.json, eTag: ok.headers.eTag)
            case let other: throw unexpected(other)
            }
        }
    }

    /// Asks the server to geocode at most one published address. Returns the updated map,
    /// or nil when nothing was resolved.
    public func resolveNextMapMarker() async throws -> ReviewMap? {
        try await call {
            switch try await client.resolveNextMapMarker() {
            case .ok(let ok): return try ok.body.json
            case .noContent: return nil
            case let other: throw unexpected(other)
            }
        }
    }

    // MARK: Helpers

    private func call<T>(_ operation: () async throws -> T) async throws -> T {
        do {
            return try await operation()
        } catch {
            throw APIError.from(error)
        }
    }

    /// Makes a request without the generated client, for the operations where it drops a `oneOf`
    /// with null from the contract. Same token, problem handling and transport.
    private func send(_ operationID: String, _ method: HTTPRequest.Method, path: String, json: Data? = nil) async throws -> Data {
        var next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?) = { [transport] in
            try await transport.send($0, body: $1, baseURL: $2, operationID: operationID)
        }
        for middleware in middlewares.reversed() {
            let inner = next
            next = { try await middleware.intercept($0, body: $1, baseURL: $2, operationID: operationID, next: inner) }
        }
        var request = HTTPRequest(method: method, scheme: nil, authority: nil, path: path, headerFields: [.accept: "application/json"])
        if json != nil { request.headerFields[.contentType] = "application/json" }
        let (response, body) = try await next(request, json.map { HTTPBody($0) }, serverOrigin.appendingPathComponent("api/v1"))
        guard response.status.kind == .successful else { throw unexpected(response) }
        guard let body else { return Data() }
        return try await Data(collecting: body, upTo: 1024 * 1024)
    }

    private func unexpected(_ output: Any) -> APIError {
        .invalidResponse("Unexpected response: \(output)")
    }
}
