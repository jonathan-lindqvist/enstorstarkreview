@file:OptIn(ExperimentalMaterial3Api::class)

package se.enstorstarkreview.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import se.enstorstarkreview.api.models.Review
import se.enstorstarkreview.app.model.ReviewListModel

/** Chooses the winner of the category [key] among the published reviews. */
@Composable
fun BarAwardPicker(key: String, close: () -> Unit) {
    val model = LocalApp.current.awards
    val scope = rememberCoroutineScope()
    var search by rememberSaveable { mutableStateOf("") }
    val isSaving = model.savingKey != null
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = { model.savingKey == null })
    // The category as it is now: a conflict reads it again.
    val award = model.list.value?.firstOrNull { it.key == key }
    LaunchedEffect(Unit) { model.reviews.load() }

    ModalBottomSheet(onDismissRequest = { if (!isSaving) close() }, sheetState = state, containerColor = Ess.raised) {
        Column(Modifier.fillMaxHeight(0.9f).padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(award?.label.orEmpty(), Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall)
            award?.description?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Ess.secondaryText) }
            EssTextField(
                search, { search = it.take(ReviewListModel.MAX_SEARCH_LENGTH) }, "Sök bland publicerade recensioner", Modifier.testTag("awards.search"),
                icon = Ic.search, supportingText = "Barnamn eller adress",
            )
            model.errors[key]?.let {
                Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = MaterialTheme.typography.bodyMedium, color = Ess.bad)
            }
            val reviews = model.candidates(search)
            when {
                model.reviews.value == null && model.reviews.errorMessage != null ->
                    ErrorCard("Kunde inte hämta recensionerna.") { scope.launch { model.reviews.load() } }
                model.reviews.value == null -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    CircularProgressIndicator(Modifier.size(20.dp), color = Ess.amber, strokeWidth = 2.dp)
                    Text("Hämtar recensioner…", style = MaterialTheme.typography.bodyMedium, color = Ess.secondaryText)
                }
                reviews.isEmpty() -> Text("Inga publicerade recensioner matchar sökningen.", style = MaterialTheme.typography.bodyMedium, color = Ess.secondaryText)
                else -> LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    items(reviews, key = { it.id }) { review ->
                        CandidateRow(review, isWinner = review.id == award?.winner?.id, enabled = !isSaving) {
                            scope.launch { if (model.choose(review.id, key)) close() }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CandidateRow(review: Review, isWinner: Boolean, enabled: Boolean, choose: () -> Unit) {
    val canChoose = enabled && !isWinner
    val label = "${if (isWinner) "Vald bar:" else "Välj"} ${review.title}, ${review.location}"
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable(enabled = canChoose, onClick = choose).clearAndSetSemantics {
            contentDescription = label
            role = Role.Button
            if (canChoose) onClick { choose(); true } else disabled()
        }.padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        ReviewPhoto(review, Modifier.size(60.dp).clip(RoundedCornerShape(14.dp)))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(review.title, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(review.location, style = MaterialTheme.typography.bodySmall, color = Ess.secondaryText, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(
            if (isWinner) "Vald bar" else "Välj",
            Modifier.background(if (isWinner) Ess.scheme.primaryContainer else Ess.amber, CircleShape).padding(horizontal = 12.dp, vertical = 6.dp),
            style = MaterialTheme.typography.labelLarge, color = if (isWinner) Ess.amber else Ess.onAmber,
        )
    }
}
