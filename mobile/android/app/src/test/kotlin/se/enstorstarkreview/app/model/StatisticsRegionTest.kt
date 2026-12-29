package se.enstorstarkreview.app.model

import kotlinx.coroutines.test.runTest
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

class StatisticsRegionTest {
    private val server = MockWebServer()
    private val routes = Routes()
    private lateinit var model: StatisticsModel

    @Before fun start() {
        server.dispatcher = routes
        server.start()
        routes.json("GET /statistics", Fixtures.text("statistics"))
        model = StatisticsModel(ApiClient(server.url("/").toString().trimEnd('/')))
    }

    @After fun stop() = server.close()

    /** The `region` of every statistics request, in order. */
    private val requestedRegions get() = routes.sent.map { it.url.queryParameter("region") }

    /** The web's order, labels and texts (src/lib/statistics-regions.ts, /statistik). */
    @Test fun regionsAreTheWebsRegions() {
        assertEquals(listOf("Göteborg", "Sverige", "Världen"), StatisticsRegion.entries.map { it.label })
        assertEquals("Göteborg omfattar Storgöteborg. Bara barer med sparad kartposition ingår.", StatisticsRegion.Goteborg.note)
        assertEquals("Bara barer med sparad kartposition ingår.", StatisticsRegion.Sverige.note)
        assertEquals("Även barer utan kartposition ingår.", StatisticsRegion.Varlden.note)
        assertEquals("Inga publicerade recensioner med kartposition i området än.", StatisticsRegion.Goteborg.emptyMessage)
        assertEquals("Inga publicerade recensioner med kartposition i området än.", StatisticsRegion.Sverige.emptyMessage)
        assertEquals("Statistiken vaknar till liv när den första recensionen har publicerats.", StatisticsRegion.Varlden.emptyMessage)
    }

    @Test fun startsWithGoteborgLikeTheWeb() = runTest {
        model.current.loadIfNeeded()
        assertEquals(StatisticsRegion.Goteborg, model.region)
        assertEquals(listOf("goteborg"), requestedRegions)
        assertNotNull(model.current.value)
    }

    @Test fun aRegionLoadsOnceAndIsKept() = runTest {
        model.current.loadIfNeeded()
        model.region = StatisticsRegion.Sverige
        assertNull(model.current.value)
        model.current.loadIfNeeded()
        model.region = StatisticsRegion.Goteborg
        model.current.loadIfNeeded()
        assertEquals(listOf("goteborg", "sverige"), requestedRegions)
        assertNotNull(model.current.value)
    }

    /** The figures of another area must never stand in for the chosen one. */
    @Test fun aFailedRegionShowsItsErrorAndNoOtherFigures() = runTest {
        model.current.loadIfNeeded()
        routes.clear("GET /statistics")
        routes.problem("GET /statistics", 503, "service_unavailable", "Försök senare.")
        model.region = StatisticsRegion.Varlden
        model.current.loadIfNeeded()
        assertNull(model.current.value)
        assertEquals("Försök senare.", model.current.errorMessage)
        model.region = StatisticsRegion.Goteborg
        assertNull(model.current.errorMessage)
        assertNotNull(model.current.value)
    }

    /**
     * A published, edited or deleted review can change every area: reload the one on screen and
     * drop the others, which load again when they are chosen.
     */
    @Test fun aReloadDropsTheOtherRegions() = runTest {
        model.current.loadIfNeeded()
        model.region = StatisticsRegion.Sverige
        model.current.loadIfNeeded()
        model.reload()
        assertEquals(listOf("goteborg", "sverige", "sverige"), requestedRegions)
        model.region = StatisticsRegion.Goteborg
        assertNull(model.current.value)
        model.current.loadIfNeeded()
        assertEquals("goteborg", requestedRegions.last())
        assertEquals(4, requestedRegions.size)
    }
}
