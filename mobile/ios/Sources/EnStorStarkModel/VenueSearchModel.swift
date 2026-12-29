import Foundation
import Observation

/// Venue suggestions for the bar step, like the web's name field. Choosing one fills in the
/// address and, when the server has verified it, its position on the map.
///
/// The view calls `edit` for each change that the reviewer types, and runs `search` in a task
/// that restarts with `revision`.
@MainActor @Observable public final class VenueSearchModel {
    public enum Status: Equatable, Sendable { case idle, loading, results, empty, limited, error }

    /// The lengths that the API accepts, in Unicode code points.
    static let queryLength = 3...120
    /// How long the reviewer must stop typing before a search.
    static let pause: TimeInterval = 0.6

    public private(set) var status = Status.idle
    public private(set) var suggestions: [PlaceSuggestion] = []
    /// Goes up with each change. An answer for an older revision is dropped.
    public private(set) var revision = 0

    private let api: APIClient
    private let now: () -> Date
    private let wait: (TimeInterval) async throws -> Void
    private var query: String?
    /// After a 429: when the server accepts a search again.
    private var retryAt: Date?

    init(api: APIClient, now: @escaping () -> Date = { Date() },
         wait: @escaping (TimeInterval) async throws -> Void = { try await Task.sleep(for: .seconds($0)) }) {
        self.api = api
        self.now = now
        self.wait = wait
    }

    /// The reviewer typed a new name: the old suggestions go away and a new search is due.
    public func edit(_ name: String) {
        cancel()
        let clean = String(String.UnicodeScalarView(name.unicodeScalars.filter {
            $0.properties.generalCategory != .control || $0.properties.isWhitespace
        }))
        let query = clean.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        guard Self.queryLength.contains(query.unicodeScalars.count) else { return }
        self.query = query
        if retryDelay > 0 { status = .limited }
    }

    /// Drops the search and its suggestions, for example when one is chosen.
    public func cancel() {
        revision += 1
        query = nil
        suggestions = []
        status = .idle
    }

    /// Searches for the last typed name after a pause, or when the server allows it.
    public func search() async {
        guard let query else { return }
        let current = revision
        do { try await wait(max(Self.pause, retryDelay)) } catch { return }
        guard current == revision else { return }
        status = .loading
        do {
            let found = try await api.placeSuggestions(query: query)
            guard current == revision else { return }
            suggestions = found
            status = found.isEmpty ? .empty : .results
        } catch {
            guard current == revision else { return }
            let problem = APIError.from(error).problem
            if let seconds = problem?.retryAfter, seconds > 0 { retryAt = now().addingTimeInterval(TimeInterval(seconds)) }
            status = problem?.status == 429 ? .limited : .error
        }
    }

    private var retryDelay: TimeInterval { retryAt.map { $0.timeIntervalSince(now()) } ?? 0 }

    /// The web's status texts.
    public var statusText: String {
        switch status {
        case .idle: ""
        case .loading: "Söker efter adresser …"
        case .results: "\(suggestions.count) adressförslag"
        case .empty: "Inga adressförslag. Du kan skriva adressen själv."
        case .limited: "Vänta en stund och försök igen, eller skriv adressen själv."
        case .error: "Adressökningen är tillfälligt otillgänglig. Du kan skriva adressen själv."
        }
    }

    /// False when the text only repeats what the screen shows; VoiceOver still reads it.
    public var showsStatus: Bool { status != .idle && status != .results }
}

extension PlaceSuggestion {
    /// Set by the server only for suggestions that differ in nothing but their position.
    public var sourceLabel: String? {
        switch source {
        case .publishedReview: "Tidigare recension"
        case .openStreetMap: "OpenStreetMap"
        case nil: nil
        }
    }
}
