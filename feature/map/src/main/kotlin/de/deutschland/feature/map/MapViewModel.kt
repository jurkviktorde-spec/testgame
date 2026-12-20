package de.deutschland.feature.map

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.core.geography.PackSelection
import de.deutschland.core.map.BaseLayerGroup
import de.deutschland.core.map.CameraTarget
import de.deutschland.core.map.MapSelection
import de.deutschland.core.map.MapStyleFactory
import de.deutschland.core.map.OverlayPoint
import de.deutschland.data.game.GameSessionManager
import de.deutschland.data.geography.GeoPackRepository
import de.deutschland.data.reference.ReferenceDataRepository
import de.deutschland.simulation.engine.model.MunicipalityState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.sample
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update

data class MapUiState(
    val style: MapStyleFactory.Style? = null,
    val overlay: List<OverlayPoint> = emptyList(),
    val enabledGroups: Set<BaseLayerGroup> = MapViewModel.DEFAULT_GROUPS,
    val overlayMode: GameOverlayMode = GameOverlayMode.UNEMPLOYMENT,
    val selection: MapSelection? = null,
    val selectedMunicipality: MunicipalityState? = null,
    val initialCamera: CameraTarget? = null,
    val cameraRequest: CameraTarget? = null,
    /** Name of the player's region when only overview data is installed for it. */
    val missingDetailFor: String? = null,
    val packCount: Int = 0,
)

@OptIn(ExperimentalCoroutinesApi::class, FlowPreview::class)
class MapViewModel(
    sessions: GameSessionManager,
    private val packs: GeoPackRepository,
    reference: ReferenceDataRepository,
) : ViewModel() {

    private val ui = MutableStateFlow(UiControls())

    private data class UiControls(
        val groups: Set<BaseLayerGroup> = DEFAULT_GROUPS,
        val mode: GameOverlayMode = GameOverlayMode.UNEMPLOYMENT,
        val selection: MapSelection? = null,
        val cameraRequest: CameraTarget? = null,
    )

    private val referenceMap = flow { emit(reference.load().municipalities.associateBy { it.ags }) }

    // Style is rebuilt only when the set of usable packs changes (off the main thread).
    private val style = packs.packs
        .map { PackSelection.activePacks(it) }
        .distinctUntilChanged()
        .map { active -> active to MapStyleFactory.build(active) }
        .flowOn(Dispatchers.Default)

    // The map overlay does not need 5 Hz: one refresh per second keeps the GL thread idle.
    private val world = sessions.session.flatMapLatest { it?.engine?.state?.sample(1_000) ?: flowOf(null) }

    val state: StateFlow<MapUiState> = combine(style, world, referenceMap, ui) { (active, s), w, ref, c ->
        val player = w?.playerMunicipality
        val playerRef = player?.let { ref[it.id] }
        val selected = (c.selection as? MapSelection.GameObject)?.let { w?.municipalities?.get(it.id) }
        MapUiState(
            style = s,
            overlay = if (w == null) emptyList() else GameOverlay.points(c.mode, w.municipalities.values, ref, w.player.municipalityId),
            enabledGroups = c.groups,
            overlayMode = c.mode,
            selection = c.selection,
            selectedMunicipality = selected,
            initialCamera = playerRef?.let { CameraTarget(it.latitude, it.longitude, 11.0) } ?: GERMANY,
            cameraRequest = c.cameraRequest,
            missingDetailFor = playerRef?.takeIf { PackSelection.detailPackAt(active, it.latitude, it.longitude) == null }?.state?.name,
            packCount = active.size,
        )
    }.flowOn(Dispatchers.Default)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), MapUiState())

    fun toggleGroup(group: BaseLayerGroup) = ui.update {
        it.copy(groups = if (group in it.groups) it.groups - group else it.groups + group)
    }

    fun setOverlayMode(mode: GameOverlayMode) = ui.update { it.copy(mode = mode) }

    fun select(selection: MapSelection?) = ui.update { it.copy(selection = selection) }

    fun flyToPlayerCity() {
        val target = state.value.initialCamera ?: return
        ui.update { it.copy(cameraRequest = target) }
    }

    fun cameraRequestHandled() = ui.update { it.copy(cameraRequest = null) }

    companion object {
        val DEFAULT_GROUPS = setOf(
            BaseLayerGroup.BOUNDARIES, BaseLayerGroup.TRANSPORT, BaseLayerGroup.LANDUSE,
            BaseLayerGroup.BUILDINGS, BaseLayerGroup.LABELS,
        )
        private val GERMANY = CameraTarget(51.1, 10.4, 5.5)

    }
}
