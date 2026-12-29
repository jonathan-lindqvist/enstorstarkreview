import Foundation
import Testing
@testable import EnStorStarkModel

@Suite struct StatisticsTests {
    static let statistics = try! JSONDecoder().decode(ReviewStatistics.self, from: Fixture.data("statistics"))

    /// Like the web's brand table: prices for every brand, kr/cl where a volume was given.
    @Test func brandRowsJoinPricesAndValues() throws {
        let rows = BeerBrandRow.rows(Self.statistics, sort: .price)
        #expect(rows.count == Self.statistics.beerBrandPrices.count)
        let falcon = try #require(rows.first { $0.brand == "Falcon Export" })
        #expect(falcon.averagePriceKr == 43.5)
        #expect(falcon.priceCount == 2)
        #expect(falcon.averageKrPerCl == 0.91)
        #expect(falcon.valueCount == 2)
        let unknown = try #require(rows.first { $0.brand == "Budvar" })
        #expect(unknown.averageKrPerCl == nil)
        #expect(unknown.valueCount == 0)
    }

    /// Cheapest first, ties by Swedish name order (the web's default).
    @Test func priceSortIsCheapestFirst() {
        let rows = BeerBrandRow.rows(Self.statistics, sort: .price)
        #expect(rows.first?.brand == "Falcon Export")
        #expect(rows.last?.brand == "Åbro Original")
        let tie = rows.filter { $0.averagePriceKr == 80.5 }.map(\.brand)
        #expect(tie == ["Heineken", "San Miguel"])
    }

    /// Cheapest per centilitre first, brands without a volume last.
    @Test func valueSortIsCheapestPerClFirstWithUnknownLast() {
        let rows = BeerBrandRow.rows(Self.statistics, sort: .value)
        #expect(rows.prefix(3).map(\.brand) == ["Falcon Export", "Heineken", "Åbro Original"])
        #expect(rows.dropFirst(3).allSatisfy { $0.averageKrPerCl == nil })
        #expect(rows.dropFirst(3).first?.brand == "Budvar")
    }

    /// Swedish order puts Å after Z.
    @Test func nameSortUsesSwedishOrder() {
        let rows = BeerBrandRow.rows(Self.statistics, sort: .name)
        #expect(rows.first?.brand == "Budvar")
        #expect(rows.last?.brand == "Åbro Original")
        #expect(rows.firstIndex { $0.brand == "Zlatopramen" }! < rows.firstIndex { $0.brand == "Åbro Original" }!)
    }

    @Test func krPerClValuesUseTwoDecimals() {
        #expect(Formatting.krPerCl(65.0 / 50.0) == "1,30 kr/cl")
        #expect(Formatting.krPerCl(2.605) == "2,61 kr/cl")
        #expect(Formatting.krPerCl(1.1) == "1,10 kr/cl")
    }

    /// A non-breaking space, so the amount never wraps.
    @Test func spendingUsesSwedishThousandsSeparators() {
        #expect(Formatting.wholeNumber(6953) == "6\u{00A0}953")
    }

    /// The API's order (highest first), names with a capital and Swedish thousands separators.
    @Test func spendingPerReviewerLikeTheWeb() {
        var statistics = Self.statistics
        statistics.reviewerSpending = [.init(username: "östen", totalSpentKr: 12345), .init(username: "theo", totalSpentKr: 65)]
        let rows = ReviewerSpendingRow.rows(statistics)
        #expect(rows.map(\.name) == ["Östen", "Theo"])
        #expect(rows.map(\.amount) == ["12\u{00A0}345\u{00A0}kr", "65\u{00A0}kr"])
        #expect(Set(rows.map(\.id)) == ["östen", "theo"])
    }

    /// The captured response has reviewers, so decoding covers the field.
    @Test func spendingPerReviewerIsDecoded() {
        let rows = ReviewerSpendingRow.rows(Self.statistics)
        #expect(!rows.isEmpty)
        #expect(rows.count == Self.statistics.reviewerSpending.count)
        #expect(Self.statistics.reviewerSpending.reduce(0) { $0 + $1.totalSpentKr } == Self.statistics.totalReviewerSpendKr)
    }
}
