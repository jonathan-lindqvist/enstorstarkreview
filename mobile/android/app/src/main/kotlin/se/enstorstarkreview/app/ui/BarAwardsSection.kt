package se.enstorstarkreview.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import se.enstorstarkreview.api.models.Review
import se.enstorstarkreview.app.model.BarAward
import se.enstorstarkreview.app.model.BarAwardBadges

/** Utmärkelser at the top of Statistik: the winners as photo cards, then the open categories. */
@Composable
fun BarAwardsSection() {
    val model = LocalApp.current.awards
    val nav = LocalNav.current
    val scope = rememberCoroutineScope()
    val isSignedIn = LocalApp.current.session.isSignedIn
    // The category whose picker is open.
    var picking by rememberSaveable { mutableStateOf<String?>(null) }
    val pick: (BarAward) -> Unit = { award ->
        model.clearError(award.key)
        picking = award.key
    }
    LaunchedEffect(Unit) {
        model.list.loadIfNeeded()
        model.reviews.loadIfNeeded()
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Utmärkelser", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
        Text("Recensenterna lyfter fram barer som sticker ut, från pris till stämning.", style = MaterialTheme.typography.bodyMedium, color = Ess.secondaryText)
        model.list.errorMessage?.let { ErrorCard(it) { scope.launch { model.list.load() } } }
        if (model.assigned.isNotEmpty()) {
            Row(
                Modifier.edgeToEdge(14.dp).horizontalScroll(rememberScrollState()).padding(horizontal = 14.dp).height(IntrinsicSize.Max).testTag("awards.assigned"),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                model.assigned.forEach { award ->
                    val winner = award.winner ?: return@forEach
                    BarAwardCard(
                        award, winner, model.reviewOf(winner), open = { nav.navigate(ReviewRoute(winner.slug)) },
                        change = if (isSignedIn) ({ pick(award) }) else null,
                    )
                }
            }
        }
        if (model.open.isNotEmpty()) OpenCategories(model.open, if (isSignedIn) pick else null)
        if (model.list.value == null && model.list.errorMessage == null) {
            Box(Modifier.fillMaxWidth().padding(vertical = 24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Ess.amber) }
        }
    }
    if (isSignedIn) picking?.let { BarAwardPicker(it) { picking = null } }
}

@Composable
private fun OpenCategories(awards: List<BarAward>, pick: ((BarAward) -> Unit)?) {
    var isExpanded by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Ess.raised)) {
        Row(
            Modifier.fillMaxWidth().clickable(role = Role.Button) { isExpanded = !isExpanded }.testTag("awards.open")
                .semantics { stateDescription = if (isExpanded) "Visas" else "Dold" }.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Öppna kategorier", Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold))
            Icon(Ic.chevronRight, null, Modifier.size(20.dp).rotate(if (isExpanded) 90f else 0f), tint = Ess.amber)
        }
        if (isExpanded) {
            Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                awards.forEach { award -> OpenCategoryRow(award, pick?.let { { it(award) } }) }
            }
        }
    }
}

/** An open category; a signed-in reviewer can tap it to choose a bar. */
@Composable
private fun OpenCategoryRow(award: BarAward, choose: (() -> Unit)?) {
    if (choose == null) return BarAwardHeading(award)
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Välj bar för ${award.label}", onClick = choose),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BarAwardHeading(award, Modifier.weight(1f))
        Box(Modifier.size(40.dp).border(1.5.dp, Ess.amber.copy(alpha = 0.6f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(Ic.add, null, Modifier.size(20.dp), tint = Ess.amber)
        }
    }
}

/** A category's name and what it recognises. */
@Composable
fun BarAwardHeading(award: BarAward, modifier: Modifier = Modifier) {
    Column(modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(award.label, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold))
        award.description?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Ess.secondaryText) }
    }
}

/** A winner: its photo and name, linking to the review, over the category. Without [review] a placeholder shows. */
@Composable
private fun BarAwardCard(award: BarAward, winner: BarAward.Winner, review: Review?, open: () -> Unit, change: (() -> Unit)?) {
    Column(Modifier.width(250.dp).fillMaxHeight().clip(RoundedCornerShape(22.dp)).background(Ess.raised)) {
        Box {
            Box(
                Modifier.fillMaxWidth().height(180.dp).clickable(onClick = open).clearAndSetSemantics {
                    contentDescription = "${award.label}: ${winner.title}"
                    role = Role.Button
                    onClick { open(); true }
                },
            ) {
                if (review != null) ReviewPhoto(review, Modifier.fillMaxSize()) else Box(Modifier.fillMaxSize().background(Ess.raised2)) { PhotoPlaceholder() }
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.5f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.8f))))
                Text(winner.title, Modifier.align(Alignment.BottomStart).padding(14.dp), style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold), maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (change != null) BarAwardMenu(award, change, Modifier.align(Alignment.TopEnd).padding(8.dp))
        }
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BarAwardHeading(award)
            LocalApp.current.awards.errors[award.key]?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Ess.bad) }
        }
    }
}

@Composable
private fun BarAwardMenu(award: BarAward, change: () -> Unit, modifier: Modifier) {
    val model = LocalApp.current.awards
    val scope = rememberCoroutineScope()
    var isOpen by remember { mutableStateOf(false) }
    Box(modifier) {
        IconButton(
            onClick = { isOpen = true }, enabled = model.savingKey == null,
            colors = IconButtonDefaults.iconButtonColors(containerColor = Color.Black.copy(alpha = 0.55f), disabledContainerColor = Color.Black.copy(alpha = 0.55f)),
        ) {
            if (model.savingKey == award.key) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
            else Icon(Ic.more, "Ändra ${award.label}", tint = Color.White)
        }
        DropdownMenu(isOpen, { isOpen = false }, containerColor = Ess.raised2) {
            DropdownMenuItem({ Text("Byt bar") }, { isOpen = false; change() })
            DropdownMenuItem({ Text("Ta bort utmärkelsen", color = Ess.bad) }, { isOpen = false; scope.launch { model.choose(null, award.key) } })
        }
    }
}

/** The award labels in the corner of a feed card. */
@Composable
fun BarAwardLabels(labels: List<String>) {
    val badges = BarAwardBadges(labels)
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        badges.visible.forEach { AwardLabel(it) }
        badges.more?.let { AwardLabel(it, Modifier.clearAndSetSemantics { contentDescription = badges.hidden }) }
    }
}

@Composable
private fun AwardLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text, modifier.background(Ess.foam, CircleShape).padding(horizontal = 10.dp, vertical = 5.dp),
        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold), color = Ess.onAmber, maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
}
