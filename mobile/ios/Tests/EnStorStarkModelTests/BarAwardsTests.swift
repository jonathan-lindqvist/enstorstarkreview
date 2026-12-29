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

    // MARK: Choosing winners

    /// The write sends the version that the reviewer saw, then reads the new one.
    @Test func choosingSendsTheReviewAndTheVersion() async throws {
        let model = await model()
        transport.respond(to: "setBarAwardWinner", with: FakeResponse(status: .noContent))
        #expect(await model.choose(Self.majornas, for: "bast-lage"))
        let sent = try #require(transport.sent("setBarAwardWinner").first)
        #expect(sent.request.method == .put)
        #expect(sent.request.path == "/bar-awards/bast-lage")
        #expect(sent.request.headerFields[.contentType] == "application/json")
        #expect(sent.json?["reviewId"] as? String == Self.majornas)
        #expect(sent.json?["version"] as? Int == 0)
        #expect(sent.json?.count == 2)
        #expect(transport.sent("listBarAwards").count == 2)
        #expect(model.errors.isEmpty)
        #expect(model.savingKey == nil)
    }

    /// The contract requires `reviewId`; an omitted field would be rejected instead of clearing.
    @Test func removingSendsAnExplicitNull() async throws {
        let model = await model()
        transport.respond(to: "setBarAwardWinner", with: FakeResponse(status: .noContent))
        #expect(await model.choose(nil, for: "bast-sunkhak"))
        let sent = try #require(transport.sent("setBarAwardWinner").first?.json)
        #expect(sent["reviewId"] is NSNull)
        #expect(sent["version"] as? Int == 1)
    }

    /// 409: someone else was first. Nothing is overwritten, and the next try uses the new version.
    @Test func aConflictRefreshesTheCategory() async throws {
        let model = await model()
        transport.respond(to: "setBarAwardWinner", with: .problem(status: .conflict, code: "concurrent_update"))
        var list = Fixture.object("bar-awards")
        var categories = try #require(list["categories"] as? [[String: Any]])
        categories[2]["version"] = 7
        list["categories"] = categories
        transport.respond(to: "listBarAwards", with: .json(Fixture.json(list)))
        #expect(await model.choose(Self.majornas, for: "bast-lage") == false)
        #expect(transport.sent("setBarAwardWinner").count == 1)
        #expect(model.errors == ["bast-lage": "Utmärkelsen ändrades medan du valde. Kontrollera valet och försök igen."])
        transport.respond(to: "setBarAwardWinner", with: FakeResponse(status: .noContent))
        #expect(await model.choose(Self.majornas, for: "bast-lage"))
        #expect(transport.sent("setBarAwardWinner").last?.json?["version"] as? Int == 7)
        #expect(model.errors.isEmpty)
    }

    /// The review was deleted or is private: the server's message shows on that category only.
    @Test func anotherFailureShowsTheServersMessage() async {
        let model = await model()
        transport.respond(to: "setBarAwardWinner", with: .problem(status: .notFound, code: "not_found", detail: "Den publicerade recensionen finns inte längre."))
        #expect(await model.choose(Self.majornas, for: "bast-lage") == false)
        #expect(model.errors == ["bast-lage": "Den publicerade recensionen finns inte längre."])
        #expect(model.savingKey == nil)
    }

    /// The write carries the token, and a 401 ends the session like everywhere else.
    @Test func anExpiredSessionIsCleared() async {
        let api = APIClient.fake(transport)
        api.token = "tok"
        transport.respond(to: "listBarAwards", with: .json(Fixture.data("bar-awards")))
        let model = BarAwardsModel(api: api)
        await model.list.load()
        transport.respond(to: "setBarAwardWinner", with: .problem(status: .unauthorized, code: "unauthorized", detail: "Du behöver logga in."))
        #expect(await model.choose(nil, for: "bast-sunkhak") == false)
        #expect(transport.sent("setBarAwardWinner").first?.request.headerFields[.authorization] == "Bearer tok")
        #expect(api.token == nil)
        #expect(model.errors["bast-sunkhak"] == "Du behöver logga in.")
    }

    @Test func anUnknownCategoryIsNotSent() async {
        let model = await model()
        #expect(await model.choose(Self.majornas, for: "finns-inte") == false)
        #expect(transport.sent("setBarAwardWinner").isEmpty)
    }

    /// Like the web's picker: name or address, any case, literal text, newest first.
    @Test func candidatesMatchNameOrAddress() async {
        transport.respond(to: "listReviews", with: .json(Fixture.json(["reviews": [
            review(id: "a", slug: "a", title: "Ölhallen", location: "Vasagatan 1, Göteborg"),
            review(id: "b", slug: "b", title: "Hagas Krog", location: "Haga Nygata 2, Göteborg"),
            review(id: "c", slug: "c", status: "draft", title: "Hemlig ölhall", location: "Vasagatan 3")
        ]])))
        let model = await model()
        await model.reviews.load()
        #expect(model.candidates("").map(\.id) == ["a", "b"])
        #expect(model.candidates("  ölhall ").map(\.id) == ["a"])
        #expect(model.candidates("haga  nygata").map(\.id) == ["b"])
        #expect(model.candidates("GÖTEBORG").map(\.id) == ["a", "b"])
        #expect(model.candidates("hemlig").isEmpty)
        #expect(model.candidates("a.*").isEmpty)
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
