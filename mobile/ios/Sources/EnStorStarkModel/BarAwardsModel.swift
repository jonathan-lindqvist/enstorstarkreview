import Observation

/// An award category with its current winner, from `GET /bar-awards`.
///
/// Written by hand: the generated type drops `winner`, a `oneOf` with null, and then rejects
/// the response. `key` is a string, so a category that the web adds later still shows.
public struct BarAward: Decodable, Identifiable, Equatable, Sendable {
    public struct Winner: Decodable, Equatable, Sendable {
        /// The ID of the published review.
        public var id: String
        public var title: String
        public var slug: String
    }

    public var key: String
    public var label: String
    /// Sent back with a new choice, so it never overwrites someone else's.
    public var version: Int
    public var winner: Winner?

    public var id: String { key }

    /// What the award recognises. The API has no descriptions, so these copy the web's
    /// `src/lib/bar-awards.ts`. Nil for a category that this version does not know.
    public var description: String? { Self.descriptions[key] }

    private static let descriptions = [
        "bast-sunkhak": "Sliten inredning, enkel öl och gott om karaktär.",
        "bast-pris": "En stor stark som är ovanligt billig.",
        "bast-lage": "Ett läge som gör det lätt att träffas eller svänga förbi.",
        "bast-vibe": "Stämningen som får oss att vilja stanna en öl till.",
        "basta-uteservering": "Sköna platser utomhus där man gärna sitter kvar.",
        "basta-kvarterskrog": "En naturlig mötesplats för folk i kvarteret.",
        "basta-pubquiz": "Bra frågor och en quizledare som får med hela rummet.",
        "bast-for-en-barrunda": "Ett bra stopp med flera krogar inom gångavstånd.",
        "bast-olutbud": "Ett varierat ölutbud där det finns något nytt att prova.",
        "basta-fatolen": "En riktigt god fatöl, välskänkt och serverad vid rätt temperatur.",
        "basta-personal": "Personal som får en att känna sig välkommen, även när det är fullt."
    ]
}

/// The award labels on a feed card: two of them, then "+N", like the web.
public struct BarAwardBadges: Equatable, Sendable {
    public static let maxVisible = 2

    public var visible: [String]
    /// "+2" when two labels are left out, otherwise nil.
    public var more: String?
    /// The names behind `more`, for VoiceOver.
    public var hidden: String

    public init(labels: [String]) {
        let rest = labels.dropFirst(Self.maxVisible)
        visible = Array(labels.prefix(Self.maxVisible))
        more = rest.isEmpty ? nil : "+\(rest.count)"
        hidden = rest.joined(separator: ", ")
    }
}

/// Utmärkelser: the award categories, their winners, and the labels on feed cards.
@MainActor @Observable public final class BarAwardsModel {
    public let list: Loader<[BarAward]>
    /// All published reviews, newest first: the winners' photos come from here. Drafts are
    /// left out when it loads, so it never holds one.
    public let reviews: Loader<[Review]>
    private let api: APIClient

    public init(api: APIClient) {
        self.api = api
        list = Loader { try await api.barAwards() }
        reviews = Loader { try await api.reviews().filter { !$0.isDraft } }
    }

    /// Categories with a winner, in the catalog's order.
    public var assigned: [BarAward] { (list.value ?? []).filter { $0.winner != nil } }

    /// Categories without a winner, in the catalog's order.
    public var open: [BarAward] { (list.value ?? []).filter { $0.winner == nil } }

    /// The awards of a published review. Empty until the awards have loaded.
    public func labels(for review: Review) -> [String] {
        review.isDraft ? [] : assigned.filter { $0.winner?.id == review.id }.map(\.label)
    }

    /// The winning review, for its photo. Nil until the reviews have loaded.
    public func review(of winner: BarAward.Winner) -> Review? {
        reviews.value?.first { $0.id == winner.id }
    }

    /// After a published review changed: a winner may have a new name or be gone.
    public func reload() async {
        await list.load()
        if reviews.value != nil { await reviews.load() }
    }

    // MARK: Choosing winners (signed-in reviewers)

    /// The last failed choice per category key.
    public private(set) var errors: [String: String] = [:]
    /// The category that is being saved.
    public private(set) var savingKey: String?

    static let conflictMessage = "Utmärkelsen ändrades medan du valde. Kontrollera valet och försök igen."

    /// Gives the award to a published review, or removes it with nil. Returns true when it was
    /// saved. After a conflict the category is read again, so the reviewer can check it first.
    public func choose(_ reviewID: String?, for key: String) async -> Bool {
        guard savingKey == nil, let award = list.value?.first(where: { $0.key == key }) else { return false }
        savingKey = key
        defer { savingKey = nil }
        errors[key] = nil
        do {
            try await api.setBarAwardWinner(category: key, reviewID: reviewID, version: award.version)
        } catch {
            let error = APIError.from(error)
            let isConflict = error.problem?.knownCode == .concurrentUpdate
            if isConflict { await list.load() }
            errors[key] = isConflict ? Self.conflictMessage : error.localizedDescription
            return false
        }
        await list.load()
        return true
    }

    /// Forgets a failed choice, for example when the picker opens again.
    public func clearError(for key: String) {
        errors[key] = nil
    }

    /// The published reviews whose name or address contains `search`, newest first.
    public func candidates(_ search: String) -> [Review] {
        let query = search.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let reviews = reviews.value ?? []
        guard !query.isEmpty else { return reviews }
        return reviews.filter { review in
            [review.title, review.location].contains { $0.range(of: query, options: .caseInsensitive) != nil }
        }
    }
}
