package se.enstorstarkreview.app.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import se.enstorstarkreview.api.models.ReviewStatistics
import se.enstorstarkreview.api.models.ReviewStatisticsReviewerSpendingInner

class StatisticsTest {
    private val statistics = ApiJson.decodeFromString<ReviewStatistics>(Fixtures.text("statistics"))

    /** Like the web's brand table: prices for every brand, kr/cl where a volume was given. */
    @Test fun brandRowsJoinPricesAndValues() {
        val rows = BeerBrandRow.rows(statistics, BeerBrandRow.Sort.Price)
        assertEquals(statistics.beerBrandPrices.size, rows.size)
        val falcon = rows.first { it.brand == "Falcon Export" }
        assertEquals(43.5, falcon.averagePriceKr, 0.0)
        assertEquals(2, falcon.priceCount)
        assertEquals(0.91, falcon.averageKrPerCl!!, 0.0)
        assertEquals(2, falcon.valueCount)
        val unknown = rows.first { it.brand == "Budvar" }
        assertNull(unknown.averageKrPerCl)
        assertEquals(0, unknown.valueCount)
    }

    /** Cheapest first, ties by Swedish name order (the web's default). */
    @Test fun priceSortIsCheapestFirst() {
        val rows = BeerBrandRow.rows(statistics, BeerBrandRow.Sort.Price)
        assertEquals("Falcon Export", rows.first().brand)
        assertEquals("Åbro Original", rows.last().brand)
        assertEquals(listOf("Heineken", "San Miguel"), rows.filter { it.averagePriceKr == 80.5 }.map { it.brand })
    }

    /** Cheapest per centilitre first, brands without a volume last. */
    @Test fun valueSortIsCheapestPerClFirstWithUnknownLast() {
        val rows = BeerBrandRow.rows(statistics, BeerBrandRow.Sort.Value)
        assertEquals(listOf("Falcon Export", "Heineken", "Åbro Original"), rows.take(3).map { it.brand })
        assertTrue(rows.drop(3).all { it.averageKrPerCl == null })
        assertEquals("Budvar", rows.drop(3).first().brand)
    }

    /** Swedish order puts Å after Z. */
    @Test fun nameSortUsesSwedishOrder() {
        val rows = BeerBrandRow.rows(statistics, BeerBrandRow.Sort.Name)
        assertEquals("Budvar", rows.first().brand)
        assertEquals("Åbro Original", rows.last().brand)
        assertTrue(rows.indexOfFirst { it.brand == "Zlatopramen" } < rows.indexOfFirst { it.brand == "Åbro Original" })
    }

    /** The API's order (highest first), names with a capital and Swedish thousands separators. */
    @Test fun spendingPerReviewerLikeTheWeb() {
        val rows = ReviewerSpendingRow.rows(statistics.copy(reviewerSpending = listOf(
            ReviewStatisticsReviewerSpendingInner("östen", 12345), ReviewStatisticsReviewerSpendingInner("theo", 65),
        )))
        assertEquals(listOf("Östen", "Theo"), rows.map { it.name })
        assertEquals(listOf("12\u00A0345\u00A0kr", "65\u00A0kr"), rows.map { it.amount })
        assertEquals(listOf("östen", "theo"), rows.map { it.username })
    }

    /** The captured response has reviewers, so decoding covers the field. */
    @Test fun spendingPerReviewerIsDecoded() {
        val rows = ReviewerSpendingRow.rows(statistics)
        assertTrue(rows.isNotEmpty())
        assertEquals(statistics.reviewerSpending.size, rows.size)
        assertEquals(statistics.totalReviewerSpendKr, statistics.reviewerSpending.sumOf { it.totalSpentKr })
    }
}
