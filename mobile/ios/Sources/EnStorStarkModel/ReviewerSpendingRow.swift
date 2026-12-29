/// A row under "Per recensent": what one reviewer has spent, one beer per reviewed bar.
public struct ReviewerSpendingRow: Identifiable, Equatable, Sendable {
    public var username: String
    public var name: String
    /// `1 228 kr`, with non-breaking spaces.
    public var amount: String

    public var id: String { username }

    /// In the API's order, highest first.
    public static func rows(_ statistics: ReviewStatistics) -> [ReviewerSpendingRow] {
        statistics.reviewerSpending.map { spending in
            ReviewerSpendingRow(
                username: spending.username,
                name: Formatting.authorName(spending.username),
                amount: "\(Formatting.wholeNumber(spending.totalSpentKr))\u{00A0}kr"
            )
        }
    }
}
