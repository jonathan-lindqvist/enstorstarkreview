import EnStorStarkAPI
import Foundation
import Testing
@testable import EnStorStarkModel

@MainActor @Suite struct BarAwardsTests {
    let transport = FakeTransport()
    static let majornas = "6b34321ba026a3b1b19e5fa6"

    func model() async -> BarAwardsModel {
        transport.respond(to: "listBarAwards", with: .json(Fixture.data("bar-awards")))
        let model = BarAwardsModel(api: .fake(transport))
        await model.list.load()
        return model
    }

    func review(id: String, slug: String = "bar", status: String = "published", title: String = "Bar", location: String = "Gatan 1") -> [String: Any] {
        var review = Fixture.object("review")
        review["id"] = id
        review["slug"] = slug
        review["publicationStatus"] = status
        review["title"] = title
        review["location"] = location
        return review
    }

    func decoded(_ review: [String: Any]) throws -> Review {
        try JSONDecoder.api.decode(Review.self, from: Fixture.json(review))
    }

    /// The generated client drops `winner` (a `oneOf` with null) and then rejects the response.
    @Test func awardsAreDecodedWithAndWithoutAWinner() async throws {
        let model = await model()
        let awards = try #require(model.list.value)
        #expect(model.list.errorMessage == nil)
        #expect(awards.count == 11)
        let dive = try #require(awards.first)
        #expect(dive.key == "bast-sunkhak")
        #expect(dive.label == "Bäst sunkhak")
        #expect(dive.version == 1)
        #expect(dive.winner == BarAward.Winner(id: Self.majornas, title: "Majornas Krog", slug: "majornas-krog"))
        #expect(awards.first { $0.key == "bast-lage" }?.winner == nil)
        #expect(transport.sent("listBarAwards").first?.request.path == "/bar-awards")
    }

    /// Like the web's Utdelade utmärkelser and Öppna kategorier, both in the catalog's order.
    @Test func assignedAndOpenKeepTheCatalogOrder() async {
        let model = await model()
        #expect(model.assigned.map(\.label) == ["Bäst sunkhak", "Bäst pris", "Bäst vibe", "Bästa fatölen"])
        #expect(model.open.map(\.label) == ["Bäst läge", "Bästa uteservering", "Bästa kvarterskrog", "Bästa pubquiz",
                                            "Bäst för en barrunda", "Bäst ölutbud", "Bästa personal"])
    }

    /// The API has no descriptions, so the app carries the web's (src/lib/bar-awards.ts).
    @Test func everyCategoryHasADescription() async {
        for key in Components.Schemas.BarAwardKey.allCases {
            #expect(BarAward(key: key.rawValue, label: "", version: 0, winner: nil).description != nil, "\(key.rawValue)")
        }
        let model = await model()
        #expect(model.assigned.first?.description == "Sliten inredning, enkel öl och gott om karaktär.")
        #expect(model.open.last?.description == "Personal som får en att känna sig välkommen, även när det är fullt.")
    }

    /// A category that the web adds later must not hide the others in an older app.
    @Test func anUnknownCategoryStillShows() async throws {
        var list = Fixture.object("bar-awards")
        var categories = try #require(list["categories"] as? [[String: Any]])
        categories.append(["key": "basta-toalett", "label": "Bästa toalett", "version": 0, "winner": NSNull()])
        list["categories"] = categories
        transport.respond(to: "listBarAwards", with: .json(Fixture.json(list)))
        let model = BarAwardsModel(api: .fake(transport))
        await model.list.load()
        #expect(model.open.last?.label == "Bästa toalett")
        #expect(model.open.last?.description == nil)
    }

    /// Only published cards carry labels, in the catalog's order.
    @Test func labelsFollowTheCatalogAndSkipDrafts() async throws {
        let model = await model()
        #expect(model.labels(for: try decoded(review(id: Self.majornas))) == ["Bäst sunkhak", "Bäst vibe", "Bästa fatölen"])
        #expect(model.labels(for: try decoded(review(id: Self.majornas, status: "draft"))) == [])
        #expect(model.labels(for: try decoded(review(id: "6b34321ba026a3b1b19e5fff"))) == [])
    }

    /// The feed works without awards: a failed read only leaves the labels out.
    @Test func aFailedReadLeavesTheLabelsOut() async throws {
        transport.respond(to: "listBarAwards", with: .problem(status: .internalServerError, code: "internal_error"))
        let model = BarAwardsModel(api: .fake(transport))
        await model.list.load()
        #expect(model.list.errorMessage != nil)
        #expect(model.labels(for: try decoded(review(id: Self.majornas))) == [])
    }

    /// Two labels, then "+N"; the count speaks the names it hides.
    @Test func badgesShowTwoLabelsThenACount() {
        let one = BarAwardBadges(labels: ["A"])
        #expect(one.visible == ["A"])
        #expect(one.more == nil)
        let two = BarAwardBadges(labels: ["A", "B"])
        #expect(two.visible == ["A", "B"])
        #expect(two.more == nil)
        let four = BarAwardBadges(labels: ["A", "B", "C", "D"])
        #expect(four.visible == ["A", "B"])
        #expect(four.more == "+2")
        #expect(four.hidden == "C, D")
    }

    /// The API gives no winner photo, so it comes from the review. Drafts never enter this list.
    @Test func theWinnersPhotoComesFromItsReview() async throws {
        transport.respond(to: "listReviews", with: .json(Fixture.json(["reviews": [
            review(id: Self.majornas, slug: "majornas-krog"), review(id: "6b34321ba026a3b1b19e5fff", slug: "utkast", status: "draft")
        ]])))
        let model = await model()
        await model.reviews.load()
        #expect(model.reviews.value?.map(\.slug) == ["majornas-krog"])
        let winner = try #require(model.assigned.first?.winner)
        #expect(model.review(of: winner)?.slug == "majornas-krog")
        #expect(model.review(of: try #require(model.assigned[1].winner)) == nil)
    }

    /// A renamed or deleted review changes the awards; the reviews only reload when they were used.
    @Test func aReloadRefreshesWhatWasLoaded() async {
        transport.respond(to: "listReviews", with: .json(Fixture.json(["reviews": [review(id: Self.majornas)]])))
        let model = await model()
        await model.reload()
        #expect(transport.sent("listBarAwards").count == 2)
        #expect(transport.sent("listReviews").isEmpty)
        await model.reviews.load()
        await model.reload()
        #expect(transport.sent("listBarAwards").count == 3)
        #expect(transport.sent("listReviews").count == 2)
    }
}

extension JSONDecoder {
    /// Dates as the generated client reads them.
    static var api: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let value = try decoder.singleValueContainer().decode(String.self)
            return try Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(value)
        }
        return decoder
    }
}
