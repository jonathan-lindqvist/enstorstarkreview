package se.enstorstarkreview.app.model

import se.enstorstarkreview.api.models.ReviewStatistics

/**
 * A row under "Per recensent": what one reviewer has spent, one beer per reviewed bar.
 * [amount] is `1 228 kr`, with non-breaking spaces.
 */
data class ReviewerSpendingRow(val username: String, val name: String, val amount: String) {
    companion object {
        /** In the API's order, highest first. */
        fun rows(statistics: ReviewStatistics): List<ReviewerSpendingRow> = statistics.reviewerSpending.map {
            ReviewerSpendingRow(it.username, Formatting.authorName(it.username), "${Formatting.wholeNumber(it.totalSpentKr)}\u00A0kr")
        }
    }
}
