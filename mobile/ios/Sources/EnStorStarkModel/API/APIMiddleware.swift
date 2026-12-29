import Foundation
import HTTPTypes
import OpenAPIRuntime

/// Holds the bearer token. The API ignores cookies, so this is the only credential.
final class TokenBox: @unchecked Sendable {
    private let lock = NSLock()
    private var value: String?
    private var unauthorizedHandler: (@Sendable () -> Void)?

    var token: String? {
        get {
            lock.lock()
            defer { lock.unlock() }
            return value
        }
        set {
            lock.lock()
            defer { lock.unlock() }
            value = newValue
        }
    }

    func setUnauthorizedHandler(_ handler: (@Sendable () -> Void)?) {
        lock.lock()
        defer { lock.unlock() }
        unauthorizedHandler = handler
    }

    /// Clears the token after a 401, but only when it is still the token that the failed
    /// request sent. A late 401 from an old session must not sign out a new one.
    func expire(sentToken: String) {
        lock.lock()
        guard value == sentToken else {
            lock.unlock()
            return
        }
        value = nil
        let handler = unauthorizedHandler
        lock.unlock()
        handler?()
    }
}

/// Adds `Authorization: Bearer <token>` when the app has a token, except to operations
/// that take no credentials.
struct AuthenticationMiddleware: ClientMiddleware {
    /// Anyone holding the push token may remove it, so the session token stays home.
    static let anonymousOperations: Set<String> = ["unregisterPushDevice"]

    let tokens: TokenBox

    func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var request = request
        if !Self.anonymousOperations.contains(operationID), let token = tokens.token {
            request.headerFields[.authorization] = "Bearer \(token)"
        }
        return try await next(request, body, baseURL)
    }
}

/// Converts every `application/problem+json` response into a thrown `APIProblem`, so the
/// generated output enums only reach the app for success responses.
///
/// A 401 on a request that sent a token means that the token is invalid or expired:
/// the middleware then expires the token, and the app falls back to reader mode.
struct ProblemMiddleware: ClientMiddleware {
    static let maxProblemBytes = 64 * 1024

    let tokens: TokenBox

    func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let (response, responseBody) = try await next(request, body, baseURL)

        if response.status == .unauthorized, let authorization = request.headerFields[.authorization] {
            tokens.expire(sentToken: String(authorization.dropFirst("Bearer ".count)))
        }

        guard let contentType = response.headerFields[.contentType],
              contentType.lowercased().hasPrefix("application/problem+json") else {
            return (response, responseBody)
        }

        var data = Data()
        if let responseBody {
            data = try await Data(collecting: responseBody, upTo: Self.maxProblemBytes)
        }
        if var problem = try? JSONDecoder().decode(APIProblem.self, from: data) {
            problem.retryAfter = response.headerFields[.retryAfter].flatMap { Int($0) }
            throw problem
        }
        throw APIError.invalidResponse("Undecodable problem response with status \(response.status.code)")
    }
}

/// Sends `If-Match` and `If-None-Match` as raw entity tags.
///
/// The generated client writes header parameters in URI "simple" style, so the quotes of an
/// entity tag (`"v1-…"`) arrive as `%22v1-…%22` and never match. HTTP conditional headers are
/// not URI-encoded, so this middleware decodes them before sending.
struct ConditionalHeaderMiddleware: ClientMiddleware {
    func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var request = request
        for name in [HTTPField.Name.ifMatch, .ifNoneMatch] {
            if let value = request.headerFields[name], let decoded = value.removingPercentEncoding {
                request.headerFields[name] = decoded
            }
        }
        return try await next(request, body, baseURL)
    }
}

/// Sends `"volumeCl": null` and `"brand": null` when a review write has no volume or brand.
///
/// The contract keeps the stored volume when `beer.volumeCl` is omitted and clears it on null,
/// but the generated client omits nil properties. The form always sends its full state (like
/// `attributes`), so a missing volume means "unknown" and must clear the old value.
/// `beer.brand` is required, and null means an unknown brand, so omitting it is a 422.
struct ExplicitBeerNullsMiddleware: ClientMiddleware {
    static let nullableFields = ["volumeCl", "brand"]
    static let operations: Set<String> = ["createReview", "updateReview"]
    /// Above the 22 MiB request budget of review writes.
    static let maxBodyBytes = 24 * 1024 * 1024

    func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        guard Self.operations.contains(operationID), let body else {
            return try await next(request, body, baseURL)
        }
        let data = try await Data(collecting: body, upTo: Self.maxBodyBytes)
        guard var object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              var beer = object["beer"] as? [String: Any],
              Self.nullableFields.contains(where: { beer[$0] == nil }) else {
            return try await next(request, HTTPBody(data), baseURL)
        }
        for field in Self.nullableFields where beer[field] == nil { beer[field] = NSNull() }
        object["beer"] = beer
        let rewritten = try JSONSerialization.data(withJSONObject: object)
        var request = request
        if request.headerFields[.contentLength] != nil {
            request.headerFields[.contentLength] = String(rewritten.count)
        }
        return try await next(request, HTTPBody(rewritten), baseURL)
    }
}
