@file:OptIn(ExperimentalCoroutinesApi::class)

package se.enstorstarkreview.app.model

import java.nio.file.Files
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.Headers.Companion.headersOf
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import se.enstorstarkreview.api.models.PlaceSuggestion
import se.enstorstarkreview.api.models.Review
import se.enstorstarkreview.api.models.ReviewMetadata

class VenueSearchTest {
    private val server = MockWebServer()
    private val routes = Routes()
    private lateinit var api: ApiClient
    private val route = "POST /place-suggestions"
    private val address = "Karl Johansgatan 90, 414 55 Göteborg"
    private val selection = "601874d4-0e57-4fc0-a93b-afc32b1b54e8"
    private val suggestions = """{"suggestions":[
        {"name":"Majornas Krog","address":"Karl Johansgatan 76, Göteborg"},
        {"name":"Majornas bryggeri","address":"$address","placeSelectionId":"$selection","position":{"latitude":57.69,"longitude":11.91}}]}"""

    @Before fun start() {
        server.dispatcher = routes
        server.start()
        api = ApiClient(server.url("/").toString().trimEnd('/'))
    }

    @After fun stop() = server.close()

    private fun TestScope.model() = VenueSearchModel(api) { currentTime }
    private fun queries() = routes.sent.filter { it.method == "POST" }
        .map { ApiJson.parseToJsonElement(it.body!!.utf8()).jsonObject.getValue("query").jsonPrimitive.content }

    @Test fun aNameFindsVenues() = runTest {
        routes.json(route, suggestions)
        val model = model()
        model.edit("  Majornas \n krog ")
        model.search()
        assertEquals(listOf("Majornas krog"), queries())
        assertEquals(600, currentTime)
        assertEquals(VenueSearchModel.Status.Results, model.status)
        assertEquals(listOf("Majornas Krog", "Majornas bryggeri"), model.suggestions.map { it.name })
        assertEquals("2 adressförslag", model.statusText)
        assertFalse(model.showsStatus)
    }

    /** The server rejects other lengths, so the app does not ask. */
    @Test fun anUnusableNameSendsNothing() = runTest {
        routes.json(route, suggestions)
        val model = model()
        listOf("", "ab", "  ab  ", "a".repeat(121)).forEach {
            model.edit(it)
            model.search()
            assertEquals(VenueSearchModel.Status.Idle, model.status)
        }
        assertEquals(0, currentTime)
        assertTrue(queries().isEmpty())
        listOf("abc", "a".repeat(120)).forEach {
            model.edit(it)
            model.search()
        }
        assertEquals(2, queries().size)
    }

    /** More typing during the wait replaces the search before it reaches the server. */
    @Test fun typingOnSendsOnlyTheLastName() = runTest {
        routes.json(route, suggestions)
        val model = model()
        model.edit("Majo")
        val first = launch { model.search() }
        runCurrent()
        advanceTimeBy(300)
        model.edit("Majornas")
        first.join()
        assertTrue(queries().isEmpty())
        model.search()
        assertEquals(listOf("Majornas"), queries())
    }

    /** A slow answer for an old name must not replace the current state. */
    @Test fun aStaleAnswerIsIgnored() = runTest {
        val arrived = CountDownLatch(1)
        val release = CountDownLatch(1)
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                arrived.countDown()
                release.await(5, TimeUnit.SECONDS)
                return MockResponse.Builder().code(200).headers(headersOf("Content-Type", "application/json")).body(suggestions).build()
            }
        }
        val model = model()
        model.edit("Majornas")
        val first = async { model.search() }
        runCurrent()
        advanceTimeBy(601)
        assertTrue(arrived.await(5, TimeUnit.SECONDS))
        assertEquals(VenueSearchModel.Status.Loading, model.status)
        assertEquals("Söker efter adresser …", model.statusText)
        model.edit("Ma")
        release.countDown()
        first.await()
        assertEquals(VenueSearchModel.Status.Idle, model.status)
        assertTrue(model.suggestions.isEmpty())
    }

    @Test fun editingHidesTheOldSuggestions() = runTest {
        routes.json(route, suggestions)
        val model = model()
        model.edit("Majornas")
        model.search()
        assertFalse(model.suggestions.isEmpty())
        model.edit("Majornas b")
        assertTrue(model.suggestions.isEmpty())
        assertEquals(VenueSearchModel.Status.Idle, model.status)
    }

    @Test fun noMatchSaysSo() = runTest {
        routes.json(route, """{"suggestions":[]}""")
        val model = model()
        model.edit("Finns inte")
        model.search()
        assertEquals(VenueSearchModel.Status.Empty, model.status)
        assertTrue(model.showsStatus)
        assertEquals("Inga adressförslag. Du kan skriva adressen själv.", model.statusText)
    }

    @Test fun aFailureSaysThatTheAddressCanBeTyped() = runTest {
        routes.problem(route, 503, "service_unavailable")
        val model = model()
        model.edit("Majornas")
        model.search()
        assertEquals(VenueSearchModel.Status.Error, model.status)
        assertEquals("Adressökningen är tillfälligt otillgänglig. Du kan skriva adressen själv.", model.statusText)
    }

    /** 429: the next search waits until the server allows it. */
    @Test fun aRateLimitDelaysTheNextSearch() = runTest {
        routes.on(route, MockResponse.Builder().code(429).headers(headersOf("Content-Type", "application/problem+json", "Retry-After", "20"))
            .body("""{"type":"about:blank","title":"Fel","status":429,"code":"rate_limited","detail":"Fel"}""").build())
        routes.json(route, suggestions)
        val model = model()
        model.edit("Majornas")
        model.search()
        assertEquals(VenueSearchModel.Status.Limited, model.status)
        assertEquals("Vänta en stund och försök igen, eller skriv adressen själv.", model.statusText)
        assertEquals(1, queries().size)

        advanceTimeBy(5_000)
        model.edit("Majornas b")
        val next = launch { model.search() }
        runCurrent()
        assertEquals(VenueSearchModel.Status.Limited, model.status)
        advanceTimeBy(14_900)
        assertEquals(1, queries().size)
        next.join()
        assertEquals(2, queries().size)
        assertEquals(20_600, currentTime)
        assertEquals(VenueSearchModel.Status.Results, model.status)
    }

    /** The source shows only when the server needs it to tell two suggestions apart. */
    @Test fun theSourceTellsTwoPositionsApart() = runTest {
        val venue = """"name":"Bar","address":"Gatan 1""""
        routes.json(route, """{"suggestions":[{$venue,"source":"publishedReview"},{$venue,"source":"openStreetMap"},{$venue}]}""")
        val model = model()
        model.edit("Bar 1")
        model.search()
        assertEquals(listOf("Tidigare recension", "OpenStreetMap", null), model.suggestions.map { it.sourceLabel })
    }

    // The form

    private val metadata = ApiJson.decodeFromString<ReviewMetadata>(Fixtures.text("review-metadata"))
    private val review = ApiJson.decodeFromString<Review>(Fixtures.text("review"))
    private fun form(editing: Boolean = false, store: UnsavedReviewStore? = null) =
        ReviewFormModel(api, metadata, "test", if (editing) Tagged(review, "\"v2-abc\"") else null, store)
    private fun suggested(): List<PlaceSuggestion> =
        ApiJson.decodeFromString<se.enstorstarkreview.api.models.PlaceSuggestions>(suggestions).suggestions
    private fun sentReview(): JsonObject = ApiJson.parseToJsonElement(routes.sent.last { it.method == "PUT" }.body!!.utf8()).jsonObject

    @Test fun choosingFillsInTheFormAndSendsThePosition() = runTest {
        routes.json("PUT /reviews/${review.slug}", Fixtures.text("review"), 200, "ETag", "\"v3\"")
        val form = form(editing = true)
        form.choose(suggested().last())
        assertEquals("Majornas bryggeri", form.draft.title)
        assertEquals(address, form.draft.location)
        // The same name and address with a new position is still a change to save.
        assertTrue(form.hasChanges)
        assertNotNull(form.submit())
        assertEquals(selection, sentReview().getValue("placeSelectionId").jsonPrimitive.content)
    }

    /** The position belongs to the address: another address must not be saved with it. */
    @Test fun editingTheAddressDropsThePosition() = runTest {
        routes.json("PUT /reviews/${review.slug}", Fixtures.text("review"), 200, "ETag", "\"v3\"")
        val form = form(editing = true)
        form.choose(suggested().last())
        assertEquals(selection, form.draft.placeSelectionId)
        form.draft = form.draft.copy(location = address + "x")
        assertNull(form.draft.placeSelectionId)
        assertNotNull(form.submit())
        assertFalse("placeSelectionId" in sentReview())
    }

    @Test fun aSuggestionWithoutAPositionReplacesTheOldOne() {
        val form = form()
        form.choose(suggested().last())
        assertNotNull(form.draft.placeSelectionId)
        form.choose(suggested().first())
        assertEquals("Karl Johansgatan 76, Göteborg", form.draft.location)
        assertNull(form.draft.placeSelectionId)
    }

    @Test fun choosingClearsTheErrorsOfBothFields() {
        val form = form()
        form.validate(ReviewWizardStep.Bar)
        assertTrue(form.hasErrors(ReviewWizardStep.Bar))
        form.choose(suggested().last())
        assertFalse(form.hasErrors(ReviewWizardStep.Bar))
    }

    @Test fun theLocalCopyKeepsThePosition() {
        val store = UnsavedReviewStore(Files.createTempDirectory("unsaved").toFile())
        val form = form(store = store)
        form.choose(suggested().last())
        form.saveLocalCopy(ReviewWizardStep.Bar)
        assertEquals(selection, form(store = store).draft.placeSelectionId)
    }

    /** Unsaved work from an earlier version has no position and must still open. */
    @Test fun anOlderLocalCopyStillOpens() {
        val draft = ReviewDraft(title = "Halvklar")
        val json = JsonObject(ApiJson.encodeToJsonElement(ReviewDraft.serializer(), draft).jsonObject - "place")
        assertEquals(draft, ApiJson.decodeFromJsonElement(ReviewDraft.serializer(), json))
    }

    /** The nearby comparison uses the chosen position, and asks again when it changes. */
    @Test fun nearbyReviewsUseThePosition() = runTest {
        routes.json("GET /nearby-reviews", Fixtures.text("nearby-reviews"))
        val nearby = NearbyReviewsModel(api, null)
        nearby.load(address, selection)
        nearby.load(address, selection)
        nearby.load(address, null)
        assertEquals(listOf(selection, null), routes.sent.map { it.url.queryParameter("placeSelectionId") })
    }
}
