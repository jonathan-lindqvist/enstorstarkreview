package se.enstorstarkreview.app.model

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.serialization.Serializable
import se.enstorstarkreview.api.models.Review

/**
 * An award category with its current winner, from `GET /bar-awards`. Written by hand, with a
 * string [key], so a category that the web adds later still shows. [version] goes back with a new
 * choice, so it never overwrites someone else's.
 */
@Serializable
data class BarAward(val key: String, val label: String, val version: Int, val winner: Winner? = null) {
    /** [id] is the ID of the published review. */
    @Serializable
    data class Winner(val id: String, val title: String, val slug: String)

    /**
     * What the award recognises. The API has no descriptions, so these copy the web's
     * `src/lib/bar-awards.ts`. Null for a category that this version does not know.
     */
    val description: String? get() = descriptions[key]

    private companion object {
        val descriptions = mapOf(
            "bast-sunkhak" to "Sliten inredning, enkel öl och gott om karaktär.",
            "bast-pris" to "En stor stark som är ovanligt billig.",
            "bast-lage" to "Ett läge som gör det lätt att träffas eller svänga förbi.",
            "bast-vibe" to "Stämningen som får oss att vilja stanna en öl till.",
            "basta-uteservering" to "Sköna platser utomhus där man gärna sitter kvar.",
            "basta-kvarterskrog" to "En naturlig mötesplats för folk i kvarteret.",
            "basta-pubquiz" to "Bra frågor och en quizledare som får med hela rummet.",
            "bast-for-en-barrunda" to "Ett bra stopp med flera krogar inom gångavstånd.",
            "bast-olutbud" to "Ett varierat ölutbud där det finns något nytt att prova.",
            "basta-fatolen" to "En riktigt god fatöl, välskänkt och serverad vid rätt temperatur.",
            "basta-personal" to "Personal som får en att känna sig välkommen, även när det är fullt.",
        )
    }
}

@Serializable
data class BarAwardList(val categories: List<BarAward>)

/**
 * The award labels on a feed card: two of them, then "+N", like the web. [hidden] holds the names
 * behind [more], for TalkBack.
 */
class BarAwardBadges(labels: List<String>) {
    val visible = labels.take(MAX_VISIBLE)
    val more = labels.drop(MAX_VISIBLE).takeIf { it.isNotEmpty() }?.let { "+${it.size}" }
    val hidden = labels.drop(MAX_VISIBLE).joinToString()

    private companion object {
        const val MAX_VISIBLE = 2
    }
}

/** Utmärkelser: the award categories, their winners, and the labels on feed cards. */
class BarAwardsModel(private val api: ApiClient) {
    val list = Loader { api.barAwards() }

    /**
     * All published reviews, newest first: the winners' photos come from here. Drafts are left out
     * when it loads, so it never holds one.
     */
    val reviews = Loader { api.reviews().filterNot { it.isDraft } }

    /** Categories with a winner, in the catalog's order. */
    val assigned: List<BarAward> get() = list.value.orEmpty().filter { it.winner != null }

    /** Categories without a winner, in the catalog's order. */
    val open: List<BarAward> get() = list.value.orEmpty().filter { it.winner == null }

    /** The awards of a published review. Empty until the awards have loaded. */
    fun labels(review: Review): List<String> =
        if (review.isDraft) emptyList() else assigned.filter { it.winner?.id == review.id }.map { it.label }

    /** The winning review, for its photo. Null until the reviews have loaded. */
    fun reviewOf(winner: BarAward.Winner): Review? = reviews.value?.firstOrNull { it.id == winner.id }

    /** After a published review changed: a winner may have a new name or be gone. */
    suspend fun reload() {
        list.load()
        if (reviews.value != null) reviews.load()
    }

    // Choosing winners (signed-in reviewers)

    /** The last failed choice per category key. */
    var errors by mutableStateOf<Map<String, String>>(emptyMap())
        private set

    /** The category that is being saved. */
    var savingKey by mutableStateOf<String?>(null)
        private set

    /**
     * Gives the award to a published review, or removes it with null. True when it was saved.
     * After a conflict the category is read again, so the reviewer can check it first.
     */
    suspend fun choose(reviewId: String?, key: String): Boolean {
        val award = list.value?.firstOrNull { it.key == key } ?: return false
        if (savingKey != null) return false
        savingKey = key
        errors = errors - key
        try {
            api.setBarAwardWinner(key, reviewId, award.version)
        } catch (error: ApiException) {
            val isConflict = error.problemOrNull?.code == "concurrent_update"
            if (isConflict) list.load()
            errors = errors + (key to if (isConflict) CONFLICT_MESSAGE else error.message.orEmpty())
            return false
        } finally {
            savingKey = null
        }
        list.load()
        return true
    }

    /** Forgets a failed choice, for example when the picker opens again. */
    fun clearError(key: String) {
        errors = errors - key
    }

    /** The published reviews whose name or address contains [search], newest first. */
    fun candidates(search: String): List<Review> {
        val query = search.trim().replace(Regex("\\s+"), " ")
        return reviews.value.orEmpty().filter { it.title.contains(query, ignoreCase = true) || it.location.contains(query, ignoreCase = true) }
    }

    private companion object {
        const val CONFLICT_MESSAGE = "Utmärkelsen ändrades medan du valde. Kontrollera valet och försök igen."
    }
}
