package de.deutschland.feature.map

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.common.Provenance
import de.deutschland.core.common.formatEuroCompact
import de.deutschland.core.common.formatInt
import de.deutschland.core.common.formatPercent
import de.deutschland.core.map.BaseLayerGroup
import de.deutschland.core.map.DeutschlandMap
import de.deutschland.core.map.MapSelection
import de.deutschland.core.ui.components.InfoRow
import de.deutschland.core.ui.components.ProvenanceBadge
import de.deutschland.simulation.engine.model.MunicipalityState

/** The central workspace: offline map with game layers and a contextual panel for the selected object. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MapTab(viewModel: MapViewModel, onOpenPacks: () -> Unit) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var layersOpen by remember { mutableStateOf(false) }
    val style = state.style
    val camera = state.initialCamera
    if (style == null || camera == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        return
    }
    Box(Modifier.fillMaxSize()) {
        DeutschlandMap(
            style = style,
            enabledGroups = state.enabledGroups,
            overlay = state.overlay,
            selection = state.selection,
            initialCamera = camera,
            cameraRequest = state.cameraRequest,
            onCameraRequestHandled = viewModel::cameraRequestHandled,
            onSelect = viewModel::select,
            modifier = Modifier.fillMaxSize(),
        )
        Column(
            Modifier.align(Alignment.TopEnd).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            horizontalAlignment = Alignment.End,
        ) {
            SmallFloatingActionButton(onClick = { layersOpen = true }) { Text("Слои", Modifier.padding(horizontal = 12.dp)) }
            SmallFloatingActionButton(onClick = viewModel::flyToPlayerCity) { Text("Мой город", Modifier.padding(horizontal = 12.dp)) }
        }
        state.missingDetailFor?.let { land ->
            Card(
                Modifier.align(Alignment.TopStart).padding(12.dp).fillMaxWidth(0.62f).clickable(onClick = onOpenPacks),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Text(
                    "Для улиц и зданий нужен офлайн-пакет «$land». Нажмите, чтобы открыть менеджер карт.",
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(10.dp),
                )
            }
        }
        val selection = state.selection
        if (selection != null) {
            SelectionPanel(
                selection = selection,
                municipality = state.selectedMunicipality,
                onClose = { viewModel.select(null) },
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }
    if (layersOpen) {
        ModalBottomSheet(onDismissRequest = { layersOpen = false }) {
            LayersSheet(state, viewModel::setOverlayMode, viewModel::toggleGroup, onOpenPacks = { layersOpen = false; onOpenPacks() })
        }
    }
}

@Composable
private fun LayersSheet(
    state: MapUiState,
    onMode: (GameOverlayMode) -> Unit,
    onToggle: (BaseLayerGroup) -> Unit,
    onOpenPacks: () -> Unit,
) {
    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).navigationBarsPadding(),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Игровой слой", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            ProvenanceBadge(Provenance.GAME)
        }
        GameOverlayMode.entries.forEach { mode ->
            Row(Modifier.fillMaxWidth().clickable { onMode(mode) }, verticalAlignment = Alignment.CenterVertically) {
                RadioButton(selected = state.overlayMode == mode, onClick = { onMode(mode) })
                Text(mode.title)
            }
        }
        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        Text("Географические слои (OpenStreetMap)", style = MaterialTheme.typography.titleMedium)
        BaseLayerGroup.entries.forEach { group ->
            Row(Modifier.fillMaxWidth().clickable { onToggle(group) }, verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = group in state.enabledGroups, onCheckedChange = { onToggle(group) })
                Text(group.title)
            }
        }
        Text(
            "Слои строительства и военных объектов появятся вместе с соответствующими подсистемами.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        TextButton(onClick = onOpenPacks) { Text("Офлайн-карты: установлено пакетов ${state.packCount}") }
    }
}

@Composable
private fun SelectionPanel(
    selection: MapSelection,
    municipality: MunicipalityState?,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier.fillMaxWidth().padding(12.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 4.dp),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            when (selection) {
                is MapSelection.GameObject -> MunicipalityDetails(municipality)
                is MapSelection.GeoFeature -> GeoFeatureDetails(selection)
            }
            TextButton(onClick = onClose, modifier = Modifier.align(Alignment.End)) { Text("Закрыть") }
        }
    }
}

@Composable
private fun MunicipalityDetails(m: MunicipalityState?) {
    if (m == null) {
        Text("Объект не найден")
        return
    }
    Text(m.name, style = MaterialTheme.typography.titleLarge)
    InfoRow("Население", m.population.total.formatInt(), Provenance.GAME)
    InfoRow("Безработица", m.unemploymentRate.formatPercent(), Provenance.GAME)
    InfoRow("Рабочие места", m.economy.jobs.formatInt(), Provenance.GAME)
    InfoRow("Сальдо бюджета (мес.)", m.budget.lastMonth.balance.formatEuroCompact(), Provenance.GAME)
    InfoRow("Удовлетворённость", "${m.satisfaction.toInt()} / 100", Provenance.GAME)
}

private val KIND_TITLES = mapOf(
    "building" to "Здание", "road" to "Дорога", "rail" to "Железная дорога", "poi" to "Объект инфраструктуры",
    "landuse" to "Промышленная территория",
)

private val PROPERTY_TITLES = linkedMapOf(
    "name" to "Название", "class" to "Тип", "subtype" to "Категория", "ref" to "Номер", "height" to "Высота, м",
    "levels" to "Этажей", "osm_id" to "OSM-идентификатор",
)

@Composable
private fun GeoFeatureDetails(f: MapSelection.GeoFeature) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            f.properties["name"]?.takeIf { it.isNotBlank() } ?: KIND_TITLES[f.layer] ?: f.layer,
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.weight(1f),
        )
        ProvenanceBadge(Provenance.OFFICIAL)
    }
    Text(KIND_TITLES[f.layer] ?: f.layer, color = MaterialTheme.colorScheme.onSurfaceVariant)
    PROPERTY_TITLES.forEach { (key, title) ->
        val value = f.properties[key]?.takeIf { it.isNotBlank() && it != "0" && it != "0.0" } ?: return@forEach
        if (key != "name") InfoRow(title, value)
    }
    InfoRow("Координаты", "%.5f, %.5f".format(f.latitude, f.longitude))
    Text(
        "Геометрия и атрибуты: © участники OpenStreetMap. Игровое состояние объектов (мощность, загрузка, " +
            "работники) появится с системой строительства и экономики.",
        style = MaterialTheme.typography.labelSmall,
    )
}
