import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing
@testable import EnStorStarkModel

@MainActor @Suite struct VenueSearchTests {
    let transport = FakeTransport()
    let address = "Karl Johansgatan 90, 414 55 Göteborg"

    /// Records the waits instead of sleeping, at a time the test controls.
    @MainActor final class Clock {
        var now = Date(timeIntervalSince1970: 1_000)
        var waits: [TimeInterval] = []
        var onWait: () -> Void = {}
    }
    let clock = Clock()

    func search(_ transport: (any ClientTransport)? = nil) -> VenueSearchModel {
        let clock = clock
        return VenueSearchModel(api: .fake(transport ?? self.transport), now: { clock.now }, wait: { seconds in
            clock.waits.append(seconds)
            clock.onWait()
        })
    }

    func answer(_ data: Data = Fixture.data("place-suggestions")) {
        transport.respond(to: "searchPlaceSuggestions", with: .json(data))
    }

    var sent: [SentRequest] { transport.sent("searchPlaceSuggestions") }

    @Test func aNameFindsVenues() async throws {
        answer()
        let model = search()
        model.edit("  Majornas \n krog ")
        await model.search()
        #expect(sent.map { $0.json?["query"] as? String } == ["Majornas krog"])
        #expect(clock.waits == [0.6])
        #expect(model.status == .results)
        #expect(model.suggestions.count == 4)
        #expect(model.suggestions.last?.name == "Majornas bryggeri")
        #expect(model.suggestions.last?.address == address)
        #expect(model.statusText == "4 adressförslag")
        #expect(!model.showsStatus)
    }

    /// The server rejects other lengths, so the app does not ask. Emoji count as the server counts them.
    @Test(arguments: ["", "ab", "  ab  ", String(repeating: "a", count: 121)])
    func anUnusableNameSendsNothing(name: String) async {
        answer()
        let model = search()
        model.edit(name)
        await model.search()
        #expect(sent.isEmpty)
        #expect(clock.waits.isEmpty)
        #expect(model.status == .idle)
    }

    @Test(arguments: ["abc", String(repeating: "a", count: 120)])
    func theLimitsAreInclusive(name: String) async {
        answer()
        let model = search()
        model.edit(name)
        await model.search()
        #expect(sent.count == 1)
    }

    /// More typing during the wait replaces the search before it reaches the server.
    @Test func typingOnSendsOnlyTheLastName() async {
        answer()
        let model = search()
        model.edit("Majo")
        clock.onWait = { model.edit("Majornas") }
        await model.search()
        #expect(sent.isEmpty)
        clock.onWait = {}
        await model.search()
        #expect(sent.map { $0.json?["query"] as? String } == ["Majornas"])
    }

    /// A slow answer for an old name must not replace the current state.
    @Test func aStaleAnswerIsIgnored() async {
        let slow = SlowTransport()
        let model = search(slow)
        model.edit("Majornas")
        async let first: Void = model.search()
        await slow.waitForRequests(1)
        #expect(model.status == .loading)
        #expect(model.statusText == "Söker efter adresser …")
        model.edit("Ma")
        slow.release(.json(Fixture.data("place-suggestions")), index: 0)
        await first
        #expect(model.status == .idle)
        #expect(model.suggestions.isEmpty)
    }

    @Test func editingHidesTheOldSuggestions() async {
        answer()
        let model = search()
        model.edit("Majornas")
        await model.search()
        model.edit("Majornas b")
        #expect(model.suggestions.isEmpty)
        #expect(model.status == .idle)
    }

    @Test func noMatchSaysSo() async {
        answer(Fixture.json(["suggestions": [Any]()]))
        let model = search()
        model.edit("Finns inte")
        await model.search()
        #expect(model.status == .empty)
        #expect(model.showsStatus)
        #expect(model.statusText == "Inga adressförslag. Du kan skriva adressen själv.")
    }

    @Test func aFailureSaysThatTheAddressCanBeTyped() async {
        transport.respond(to: "searchPlaceSuggestions", with: .problem(status: .serviceUnavailable, code: "service_unavailable"))
        let model = search()
        model.edit("Majornas")
        await model.search()
        #expect(model.status == .error)
        #expect(model.statusText == "Adressökningen är tillfälligt otillgänglig. Du kan skriva adressen själv.")
    }

    /// 429: the next search waits until the server allows it.
    @Test func aRateLimitDelaysTheNextSearch() async {
        var limited = FakeResponse.problem(status: .tooManyRequests, code: "rate_limited")
        limited.headers[.retryAfter] = "20"
        transport.respond(to: "searchPlaceSuggestions", with: limited)
        let model = search()
        model.edit("Majornas")
        await model.search()
        #expect(model.status == .limited)
        #expect(model.statusText == "Vänta en stund och försök igen, eller skriv adressen själv.")
        #expect(sent.count == 1)

        answer()
        clock.now += 5
        model.edit("Majornas b")
        var statusWhileWaiting: VenueSearchModel.Status?
        clock.onWait = { statusWhileWaiting = model.status }
        await model.search()
        #expect(clock.waits == [0.6, 15])
        #expect(statusWhileWaiting == .limited)
        #expect(model.status == .results)

        clock.now += 60
        model.edit("Majornas br")
        await model.search()
        #expect(clock.waits.last == 0.6)
    }

    /// The source shows only when the server needs it to tell two suggestions apart.
    @Test func theSourceTellsTwoPositionsApart() async {
        let venue = ["name": "Bar", "address": "Gatan 1"]
        answer(Fixture.json(["suggestions": [
            venue.merging(["source": "publishedReview"]) { $1 }, venue.merging(["source": "openStreetMap"]) { $1 }, venue
        ]]))
        let model = search()
        model.edit("Bar 1")
        await model.search()
        #expect(model.suggestions.map(\.sourceLabel) == ["Tidigare recension", "OpenStreetMap", nil])
    }

    // MARK: The form

    func form(editing: Bool = false, store: UnsavedReviewStore? = nil) async throws -> ReviewFormModel {
        transport.respond(to: "getReviewMetadata", with: .json(Fixture.data("review-metadata")))
        transport.respond(to: "getReview", with: .json(Fixture.data("review"), eTag: "\"v2-abc\""))
        transport.respond(to: "updateReview", with: .json(Fixture.data("review"), eTag: "\"v2-def\""))
        let api = APIClient.fake(transport)
        return ReviewFormModel(api: api, metadata: try await api.reviewMetadata(), currentUser: "test",
                               editing: editing ? try await api.review(slug: "majornas-bryggeri") : nil, localStore: store)
    }

    func suggestions() async -> [PlaceSuggestion] {
        answer()
        let model = search()
        model.edit("Majornas")
        await model.search()
        return model.suggestions
    }

    @Test func choosingFillsInTheFormAndSendsThePosition() async throws {
        let venue = try #require(await suggestions().last)
        let form = try await form(editing: true)
        form.choose(venue)
        #expect(form.draft.title == "Majornas bryggeri")
        #expect(form.draft.location == address)
        // The same name and address with a new position is still a change to save.
        #expect(form.hasChanges)
        _ = await form.submit()
        let json = try #require(transport.sent("updateReview").first?.json)
        #expect((json["placeSelectionId"] as? String)?.lowercased() == venue.placeSelectionId?.lowercased())
        #expect(venue.placeSelectionId != nil)
    }

    /// The position belongs to the address: another address must not be saved with it.
    @Test func editingTheAddressDropsThePosition() async throws {
        let venue = try #require(await suggestions().last)
        let form = try await form(editing: true)
        form.choose(venue)
        form.draft.location += "x"
        #expect(form.draft.placeSelectionID == nil)
        _ = await form.submit()
        #expect(transport.sent("updateReview").first?.json?.keys.contains("placeSelectionId") == false)
    }

    @Test func aSuggestionWithoutAPositionReplacesTheOldOne() async throws {
        let all = await suggestions()
        let form = try await form()
        form.choose(try #require(all.last))
        #expect(form.draft.placeSelectionID != nil)
        form.choose(try #require(all.first))
        #expect(form.draft.location == "Karl Johansgatan 76, Göteborg")
        #expect(form.draft.placeSelectionID == nil)
    }

    @Test func choosingClearsTheErrorsOfBothFields() async throws {
        let venue = try #require(await suggestions().last)
        let form = try await form()
        form.validate(.bar)
        #expect(form.hasErrors(in: .bar))
        form.choose(venue)
        #expect(!form.hasErrors(in: .bar))
    }

    @Test func theLocalCopyKeepsThePosition() async throws {
        let store = UnsavedReviewStore(directory: FileManager.default.temporaryDirectory.appending(path: UUID().uuidString))
        defer { store.clear() }
        let venue = try #require(await suggestions().last)
        let form = try await form(store: store)
        form.choose(venue)
        form.saveLocalCopy(step: .bar)
        #expect(try await self.form(store: store).draft.placeSelectionID == venue.placeSelectionId)
    }

    /// Unsaved work from an earlier version has no position and must still open.
    @Test func anOlderLocalCopyStillOpens() throws {
        var draft = ReviewDraft()
        draft.title = "Halvklar"
        var json = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(draft)) as? [String: Any])
        json["place"] = nil
        #expect(try JSONDecoder().decode(ReviewDraft.self, from: Fixture.json(json)) == draft)
    }

    /// The nearby comparison uses the chosen position, and asks again when it changes.
    @Test func nearbyReviewsUseThePosition() async throws {
        transport.respond(to: "getNearbyReviews", with: .json(Fixture.data("nearby-reviews")))
        let nearby = NearbyReviewsModel(api: .fake(transport), excluding: nil)
        await nearby.load(address: address, placeSelectionID: "601874d4-0e57-4fc0-a93b-afc32b1b54e8")
        await nearby.load(address: address, placeSelectionID: "601874d4-0e57-4fc0-a93b-afc32b1b54e8")
        await nearby.load(address: address, placeSelectionID: nil)
        let paths = transport.sent("getNearbyReviews").map { $0.request.path ?? "" }
        #expect(paths.count == 2)
        #expect(paths.first?.contains("placeSelectionId=601874d4-0e57-4fc0-a93b-afc32b1b54e8") == true)
        #expect(paths.last?.contains("placeSelectionId") == false)
    }
}
