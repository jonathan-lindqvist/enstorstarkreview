package se.enstorstarkreview.app.model

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import se.enstorstarkreview.api.models.BarAwardKey
import se.enstorstarkreview.api.models.PublicationStatus
import se.enstorstarkreview.api.models.Review

class BarAwardsTest {
    private val server = MockWebServer()
    private val routes = Routes()
    private lateinit var model: BarAwardsModel
    private val majornas = "6b34321ba026a3b1b19e5fa6"
    private val review = ApiJson.decodeFromString<Review>(Fixtures.text("review"))

    @Before fun start() {
        server.dispatcher = routes
        server.start()
        routes.json("GET /bar-awards", Fixtures.text("bar-awards"))
        model = BarAwardsModel(ApiClient(server.url("/").toString().trimEnd('/')))
    }

    @After fun stop() = server.close()

    private fun reviewsJson(vararg reviews: Pair<String, String>) = JsonObject(mapOf("reviews" to JsonArray(reviews.map { (id, status) ->
        JsonObject(Fixtures.json("review") + mapOf("id" to JsonPrimitive(id), "slug" to JsonPrimitive("slug-$id"), "publicationStatus" to JsonPrimitive(status)))
    }))).toString()

    @Test fun awardsAreDecodedWithAndWithoutAWinner() = runTest {
        model.list.load()
        val awards = model.list.value!!
        assertNull(model.list.errorMessage)
        assertEquals(11, awards.size)
        assertEquals(BarAward("bast-sunkhak", "Bäst sunkhak", 1, BarAward.Winner(majornas, "Majornas Krog", "majornas-krog")), awards.first())
        assertNull(awards.first { it.key == "bast-lage" }.winner)
    }

    /** Like the web's Utdelade utmärkelser and Öppna kategorier, both in the catalog's order. */
    @Test fun assignedAndOpenKeepTheCatalogOrder() = runTest {
        model.list.load()
        assertEquals(listOf("Bäst sunkhak", "Bäst pris", "Bäst vibe", "Bästa fatölen"), model.assigned.map { it.label })
        assertEquals(
            listOf("Bäst läge", "Bästa uteservering", "Bästa kvarterskrog", "Bästa pubquiz", "Bäst för en barrunda", "Bäst ölutbud", "Bästa personal"),
            model.open.map { it.label },
        )
    }

    /** The API has no descriptions, so the app carries the web's (src/lib/bar-awards.ts). */
    @Test fun everyCategoryHasADescription() = runTest {
        BarAwardKey.entries.forEach { assertNotNull(it.value, BarAward(it.value, "", 0).description) }
        model.list.load()
        assertEquals("Sliten inredning, enkel öl och gott om karaktär.", model.assigned.first().description)
        assertEquals("Personal som får en att känna sig välkommen, även när det är fullt.", model.open.last().description)
    }

    /** A category that the web adds later must not hide the others in an older app. */
    @Test fun anUnknownCategoryStillShows() = runTest {
        val added = JsonObject(mapOf("key" to JsonPrimitive("basta-toalett"), "label" to JsonPrimitive("Bästa toalett"), "version" to JsonPrimitive(0), "winner" to JsonNull))
        routes.clear("GET /bar-awards")
        routes.json("GET /bar-awards", JsonObject(mapOf("categories" to JsonArray(Fixtures.json("bar-awards").getValue("categories").jsonArray + added))).toString())
        model.list.load()
        assertEquals("Bästa toalett", model.open.last().label)
        assertNull(model.open.last().description)
    }

    /** Only published cards carry labels, in the catalog's order. */
    @Test fun labelsFollowTheCatalogAndSkipDrafts() = runTest {
        model.list.load()
        assertEquals(listOf("Bäst sunkhak", "Bäst vibe", "Bästa fatölen"), model.labels(review.copy(id = majornas)))
        assertEquals(emptyList<String>(), model.labels(review.copy(id = majornas, publicationStatus = PublicationStatus.draft)))
        assertEquals(emptyList<String>(), model.labels(review.copy(id = "6b34321ba026a3b1b19e5fff")))
    }

    /** The feed works without awards: a failed read only leaves the labels out. */
    @Test fun aFailedReadLeavesTheLabelsOut() = runTest {
        routes.clear("GET /bar-awards")
        routes.problem("GET /bar-awards", 500, "internal_error")
        model.list.load()
        assertNotNull(model.list.errorMessage)
        assertEquals(emptyList<String>(), model.labels(review.copy(id = majornas)))
    }

    /** Two labels, then "+N"; the count speaks the names it hides. */
    @Test fun badgesShowTwoLabelsThenACount() {
        val one = BarAwardBadges(listOf("A"))
        assertEquals(listOf("A"), one.visible)
        assertNull(one.more)
        val two = BarAwardBadges(listOf("A", "B"))
        assertEquals(listOf("A", "B"), two.visible)
        assertNull(two.more)
        val four = BarAwardBadges(listOf("A", "B", "C", "D"))
        assertEquals(listOf("A", "B"), four.visible)
        assertEquals("+2", four.more)
        assertEquals("C, D", four.hidden)
    }

    /** The API gives no winner photo, so it comes from the review. Drafts never enter this list. */
    @Test fun theWinnersPhotoComesFromItsReview() = runTest {
        routes.json("GET /reviews", reviewsJson(majornas to "published", "6b34321ba026a3b1b19e5fff" to "draft"))
        model.list.load()
        model.reviews.load()
        assertEquals(listOf(majornas), model.reviews.value!!.map { it.id })
        assertEquals("slug-$majornas", model.reviewOf(model.assigned.first().winner!!)?.slug)
        assertNull(model.reviewOf(model.assigned[1].winner!!))
    }

    /** A renamed or deleted review changes the awards; the reviews only reload when they were used. */
    @Test fun aReloadRefreshesWhatWasLoaded() = runTest {
        routes.json("GET /reviews", reviewsJson(majornas to "published"))
        model.list.load()
        model.reload()
        assertEquals(2, routes.count("GET /bar-awards"))
        assertEquals(0, routes.count("GET /reviews"))
        model.reviews.load()
        model.reload()
        assertEquals(3, routes.count("GET /bar-awards"))
        assertEquals(2, routes.count("GET /reviews"))
    }

    // Choosing winners

    private fun sentAssignments() = routes.sent.filter { it.method == "PUT" }.map { ApiJson.parseToJsonElement(it.body!!.utf8()).jsonObject }
    private fun noContent(route: String) = routes.on(route, MockResponse.Builder().code(204).build())

    /** The write sends the version that the reviewer saw, then reads the new one. */
    @Test fun choosingSendsTheReviewAndTheVersion() = runTest {
        noContent("PUT /bar-awards/bast-lage")
        model.list.load()
        assertTrue(model.choose(majornas, "bast-lage"))
        assertEquals(listOf(JsonObject(mapOf("reviewId" to JsonPrimitive(majornas), "version" to JsonPrimitive(0)))), sentAssignments())
        assertEquals(2, routes.count("GET /bar-awards"))
        assertTrue(model.errors.isEmpty())
        assertNull(model.savingKey)
    }

    /** The contract requires `reviewId`; an omitted field would be rejected instead of clearing. */
    @Test fun removingSendsAnExplicitNull() = runTest {
        noContent("PUT /bar-awards/bast-sunkhak")
        model.list.load()
        assertTrue(model.choose(null, "bast-sunkhak"))
        assertEquals(listOf(JsonObject(mapOf("reviewId" to JsonNull, "version" to JsonPrimitive(1)))), sentAssignments())
    }

    /** 409: someone else was first. Nothing is overwritten, and the next try uses the new version. */
    @Test fun aConflictRefreshesTheCategory() = runTest {
        routes.problem("PUT /bar-awards/bast-lage", 409, "concurrent_update")
        model.list.load()
        val categories = Fixtures.json("bar-awards").getValue("categories").jsonArray.toMutableList()
        categories[2] = JsonObject(categories[2].jsonObject + ("version" to JsonPrimitive(7)))
        routes.clear("GET /bar-awards")
        routes.json("GET /bar-awards", JsonObject(mapOf("categories" to JsonArray(categories))).toString())
        assertFalse(model.choose(majornas, "bast-lage"))
        assertEquals(1, sentAssignments().size)
        assertEquals(mapOf("bast-lage" to "Utmärkelsen ändrades medan du valde. Kontrollera valet och försök igen."), model.errors)
        routes.clear("PUT /bar-awards/bast-lage")
        noContent("PUT /bar-awards/bast-lage")
        assertTrue(model.choose(majornas, "bast-lage"))
        assertEquals(JsonPrimitive(7), sentAssignments().last()["version"])
        assertTrue(model.errors.isEmpty())
    }

    /** The review was deleted or is private: the server's message shows on that category only. */
    @Test fun anotherFailureShowsTheServersMessage() = runTest {
        routes.problem("PUT /bar-awards/bast-lage", 404, "not_found", "Den publicerade recensionen finns inte längre.")
        model.list.load()
        assertFalse(model.choose(majornas, "bast-lage"))
        assertEquals(mapOf("bast-lage" to "Den publicerade recensionen finns inte längre."), model.errors)
        assertNull(model.savingKey)
    }

    /** The write carries the token, and a 401 ends the session like everywhere else. */
    @Test fun anExpiredSessionIsCleared() = runTest {
        val api = ApiClient(server.url("/").toString().trimEnd('/')).apply { token = "tok" }
        val model = BarAwardsModel(api)
        routes.problem("PUT /bar-awards/bast-sunkhak", 401, "unauthorized", "Du behöver logga in.")
        model.list.load()
        assertFalse(model.choose(null, "bast-sunkhak"))
        assertEquals("Bearer tok", routes.sent.last { it.method == "PUT" }.headers["Authorization"])
        assertNull(api.token)
        assertEquals("Du behöver logga in.", model.errors["bast-sunkhak"])
    }

    @Test fun anUnknownCategoryIsNotSent() = runTest {
        model.list.load()
        assertFalse(model.choose(majornas, "finns-inte"))
        assertTrue(sentAssignments().isEmpty())
    }

    /** Like the web's picker: name or address, any case, literal text, newest first. */
    @Test fun candidatesMatchNameOrAddress() = runTest {
        fun entry(id: String, title: String, location: String, status: String = "published") = JsonObject(Fixtures.json("review") + mapOf(
            "id" to JsonPrimitive(id), "slug" to JsonPrimitive(id), "title" to JsonPrimitive(title),
            "location" to JsonPrimitive(location), "publicationStatus" to JsonPrimitive(status),
        ))
        routes.json("GET /reviews", JsonObject(mapOf("reviews" to JsonArray(listOf(
            entry("a", "Ölhallen", "Vasagatan 1, Göteborg"), entry("b", "Hagas Krog", "Haga Nygata 2, Göteborg"),
            entry("c", "Hemlig ölhall", "Vasagatan 3", "draft"),
        )))).toString())
        model.reviews.load()
        fun ids(search: String) = model.candidates(search).map { it.id }
        assertEquals(listOf("a", "b"), ids(""))
        assertEquals(listOf("a"), ids("  ölhall "))
        assertEquals(listOf("b"), ids("haga  nygata"))
        assertEquals(listOf("a", "b"), ids("GÖTEBORG"))
        assertEquals(emptyList<String>(), ids("hemlig"))
        assertEquals(emptyList<String>(), ids("a.*"))
    }
}
