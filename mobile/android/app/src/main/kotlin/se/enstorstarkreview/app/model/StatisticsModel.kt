package se.enstorstarkreview.app.model

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

private const val NO_POSITIONED_REVIEWS = "Inga publicerade recensioner med kartposition i området än."

/**
 * An area of the statistics. Each one includes the one before it. The web's labels and texts
 * (src/lib/statistics-regions.ts and /statistik).
 */
enum class StatisticsRegion(
    /** The API's `region`. */
    val value: String,
    val label: String,
    /** Which bars the area counts. */
    val note: String,
    val emptyMessage: String,
) {
    Goteborg("goteborg", "Göteborg", "Göteborg omfattar Storgöteborg. Bara barer med sparad kartposition ingår.", NO_POSITIONED_REVIEWS),
    Sverige("sverige", "Sverige", "Bara barer med sparad kartposition ingår.", NO_POSITIONED_REVIEWS),
    Varlden("varlden", "Världen", "Även barer utan kartposition ingår.", "Statistiken vaknar till liv när den första recensionen har publicerats."),
}

/**
 * The statistics per area. Every area keeps its own figures and error, so a failed load never
 * shows the figures of another area.
 */
class StatisticsModel(api: ApiClient) {
    /** The chosen area. Göteborg first, like the web. */
    var region by mutableStateOf(StatisticsRegion.Goteborg)

    private val loaders = StatisticsRegion.entries.associateWith { region -> Loader { api.statistics(region) } }

    /** The chosen area's figures. */
    val current get() = loaders.getValue(region)

    /**
     * After a published review changed: loads the chosen area again. The others load when they
     * are chosen.
     */
    suspend fun reload() {
        val current = current
        loaders.values.filter { it !== current }.forEach { it.clear() }
        current.load()
    }
}
