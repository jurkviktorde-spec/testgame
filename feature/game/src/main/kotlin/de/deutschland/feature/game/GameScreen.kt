package de.deutschland.feature.game

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.common.formatEuroCompact
import de.deutschland.core.common.formatInt
import de.deutschland.core.common.formatPercent
import de.deutschland.core.ui.components.StatTile
import de.deutschland.core.ui.theme.DeutschlandColors
import de.deutschland.simulation.engine.GameSpeed
import de.deutschland.simulation.engine.model.WorldState

enum class GameTab(val label: String, val glyph: String) {
    MAP("Карта", "◎"),
    OVERVIEW("Обзор", "⌂"),
    ECONOMY("Экономика", "€"),
    MANAGEMENT("Управление", "⚙"),
}

@Composable
fun GameScreen(
    viewModel: GameViewModel,
    /** The map tab is provided by feature:map; the game shell does not depend on the map engine. */
    mapContent: @Composable () -> Unit,
    onOpenSandbox: () -> Unit,
    onExitToMenu: () -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    var tab by rememberSaveable { mutableStateOf(GameTab.MAP) }

    LaunchedEffect(message) {
        message?.let {
            snackbar.showSnackbar(it)
            viewModel.consumeMessage()
        }
    }

    val world = state.world
    if (world == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            if (state.missingSession) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Кампания не загружена")
                    Button(onClick = onExitToMenu) { Text("В главное меню") }
                }
            } else {
                CircularProgressIndicator()
            }
        }
        return
    }

    Scaffold(
        topBar = { GameTopBar(world, state.speed, viewModel::setSpeed) },
        bottomBar = {
            NavigationBar {
                GameTab.entries.forEach { t ->
                    NavigationBarItem(
                        selected = tab == t,
                        onClick = { tab = t },
                        icon = { Text(t.glyph, style = MaterialTheme.typography.titleLarge) },
                        label = { Text(t.label) },
                    )
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Box(Modifier.padding(padding)) {
            when (tab) {
                GameTab.MAP -> mapContent()
                GameTab.OVERVIEW -> OverviewTab(state)
                GameTab.ECONOMY -> EconomyTab(state)
                GameTab.MANAGEMENT -> ManagementTab(
                    world = world,
                    onSetTaxes = viewModel::setTaxes,
                    onSetServiceLevel = viewModel::setServiceLevel,
                    onSave = viewModel::saveNow,
                    onOpenSandbox = onOpenSandbox,
                    onExit = { viewModel.exitToMenu(onExitToMenu) },
                )
            }
        }
    }
}

@Composable
private fun GameTopBar(world: WorldState, speed: GameSpeed, onSpeed: (GameSpeed) -> Unit) {
    val m = world.playerMunicipality
    Surface(tonalElevation = 2.dp, shadowElevation = 2.dp) {
        Column(Modifier.fillMaxWidth().padding(WindowInsetsPaddingTop).padding(horizontal = 12.dp, vertical = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(m.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                    Text(
                        "${world.player.office.displayName} · ${world.player.name}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Text(world.time.formatDate(), style = MaterialTheme.typography.titleMedium)
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                StatTile("Население", m.population.total.formatInt(), Modifier.weight(1f))
                StatTile("Безработица", m.unemploymentRate.formatPercent(), Modifier.weight(1f))
                StatTile(
                    "Касса",
                    if (world.settings.sandbox.infiniteMoney) "∞" else m.budget.cash.formatEuroCompact(),
                    Modifier.weight(1f),
                )
                StatTile(
                    "Довольство",
                    m.satisfaction.toInt().toString(),
                    Modifier.weight(0.8f),
                    valueColor = if (m.satisfaction >= 50) DeutschlandColors.Positive else DeutschlandColors.Negative,
                )
            }
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                GameSpeed.entries.forEach { s ->
                    FilterChip(
                        selected = speed == s,
                        onClick = { onSpeed(s) },
                        label = { Text(if (s == GameSpeed.PAUSED) "❚❚" else s.label) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}
