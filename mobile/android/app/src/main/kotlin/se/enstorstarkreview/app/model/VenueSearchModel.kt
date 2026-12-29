package se.enstorstarkreview.app.model

import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay
import se.enstorstarkreview.api.models.PlaceSuggestion

/** Set by the server only for suggestions that differ in nothing but their position. */
val PlaceSuggestion.sourceLabel: String?
    get() = when (source) {
        PlaceSuggestion.Source.publishedReview -> "Tidigare recension"
        PlaceSuggestion.Source.openStreetMap -> "OpenStreetMap"
        null -> null
    }

/**
 * Venue suggestions for the bar step, like the web's name field. Choosing one fills in the address
 * and, when the server has verified it, its position on the map.
 *
 * The screen calls [edit] for each change that the reviewer types, and runs [search] in an effect
 * that restarts with [revision]. [now] is a clock in milliseconds.
 */
class VenueSearchModel(private val api: ApiClient, private val now: () -> Long = SystemClock::elapsedRealtime) {
    enum class Status { Idle, Loading, Results, Empty, Limited, Error }

    var status by mutableStateOf(Status.Idle)
        private set
    var suggestions by mutableStateOf<List<PlaceSuggestion>>(emptyList())
        private set

    /** Goes up with each change. An answer for an older revision is dropped. */
    var revision by mutableIntStateOf(0)
        private set
    private var query: String? = null

    /** After a 429: when the server accepts a search again. */
    private var retryAt = 0L
    private val retryDelay get() = retryAt - now()

    /** The reviewer typed a new name: the old suggestions go away and a new search is due. */
    fun edit(name: String) {
        cancel()
        val query = name.filterNot { it.isISOControl() && !it.isWhitespace() }.trim().replace(Regex("\\s+"), " ")
        if (query.codePointCount(0, query.length) !in QUERY_LENGTH) return
        this.query = query
        if (retryDelay > 0) status = Status.Limited
    }

    /** Drops the search and its suggestions, for example when one is chosen. */
    fun cancel() {
        revision++
        query = null
        suggestions = emptyList()
        status = Status.Idle
    }

    /** Searches for the last typed name after a pause, or when the server allows it. */
    suspend fun search() {
        val query = query ?: return
        val current = revision
        delay(maxOf(PAUSE_MILLIS, retryDelay))
        if (current != revision) return
        status = Status.Loading
        try {
            val found = api.placeSuggestions(query)
            if (current != revision) return
            suggestions = found
            status = if (found.isEmpty()) Status.Empty else Status.Results
        } catch (error: ApiException) {
            if (current != revision) return
            val problem = error.problemOrNull
            problem?.retryAfter?.takeIf { it > 0 }?.let { retryAt = now() + it * 1_000L }
            status = if (problem?.status == 429) Status.Limited else Status.Error
        }
    }

    /** The web's status texts. */
    val statusText: String
        get() = when (status) {
            Status.Idle -> ""
            Status.Loading -> "Söker efter adresser …"
            Status.Results -> "${suggestions.size} adressförslag"
            Status.Empty -> "Inga adressförslag. Du kan skriva adressen själv."
            Status.Limited -> "Vänta en stund och försök igen, eller skriv adressen själv."
            Status.Error -> "Adressökningen är tillfälligt otillgänglig. Du kan skriva adressen själv."
        }

    /** False when the text only repeats what the screen shows; TalkBack still reads it. */
    val showsStatus: Boolean get() = status != Status.Idle && status != Status.Results

    private companion object {
        /** The lengths that the API accepts, in Unicode code points. */
        val QUERY_LENGTH = 3..120

        /** How long the reviewer must stop typing before a search. */
        const val PAUSE_MILLIS = 600L
    }
}
