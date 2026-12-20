package de.deutschland.data.game

import de.deutschland.core.common.GameError
import de.deutschland.core.common.Outcome
import de.deutschland.core.datastore.UserPreferencesRepository
import de.deutschland.core.save.SaveInfo
import de.deutschland.core.save.SaveKind
import de.deutschland.core.save.SaveMetadata
import de.deutschland.core.save.SaveStore
import de.deutschland.simulation.engine.EngineEvent
import de.deutschland.simulation.engine.GameSpeed
import de.deutschland.simulation.engine.SimulationEngine
import de.deutschland.simulation.engine.WorldStateCodec
import de.deutschland.simulation.world.StandardSystems
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** A running campaign: the engine plus its own coroutine scope. */
class ActiveSession internal constructor(
    val campaignId: String,
    val engine: SimulationEngine,
    internal val scope: CoroutineScope,
    val recoveredFromCorruption: Boolean,
)

sealed interface SessionNotice {
    data class Saved(val kind: SaveKind) : SessionNotice
    data class SaveFailed(val message: String) : SessionNotice
    data class CommandFailed(val message: String) : SessionNotice
}

/**
 * Owns the lifecycle of the active campaign: loading (with fallback to older saves), the simulation
 * loop, periodic autosave, saving on app background and on exit. Lives in the application scope so
 * configuration changes never interrupt the simulation.
 */
class GameSessionManager(
    private val appScope: CoroutineScope,
    private val campaigns: CampaignRepository,
    private val saveStore: SaveStore,
    private val preferences: UserPreferencesRepository,
    private val ioDispatcher: CoroutineDispatcher,
    private val simulationDispatcher: CoroutineDispatcher,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val _session = MutableStateFlow<ActiveSession?>(null)
    val session: StateFlow<ActiveSession?> = _session.asStateFlow()

    private val _notices = MutableSharedFlow<SessionNotice>(extraBufferCapacity = 16)
    val notices: SharedFlow<SessionNotice> = _notices.asSharedFlow()

    private val lifecycleMutex = Mutex()
    private val saveMutex = Mutex()

    suspend fun open(campaignId: String): Outcome<ActiveSession> = lifecycleMutex.withLock {
        _session.value?.let { current ->
            if (current.campaignId == campaignId) return@withLock Outcome.Success(current)
            closeLocked(save = true)
        }
        val loaded = withContext(ioDispatcher) { saveStore.loadLatestValid(campaignId) }
        val save = when (loaded) {
            is Outcome.Success -> loaded.value
            is Outcome.Failure -> return@withLock loaded
        }
        val world = when (val decoded = withContext(ioDispatcher) { WorldStateCodec.decode(save.payload) }) {
            is Outcome.Success -> decoded.value
            is Outcome.Failure -> return@withLock decoded
        }
        val scope = CoroutineScope(appScope.coroutineContext + SupervisorJob(appScope.coroutineContext[Job]))
        val engine = SimulationEngine(world, StandardSystems.scheduler(), simulationDispatcher)
        engine.start(scope)
        val session = ActiveSession(campaignId, engine, scope, recoveredFromCorruption = save.skippedCorrupted.isNotEmpty())
        scope.launch { observeEngine(session) }
        preferences.setLastCampaign(campaignId)
        campaigns.updateProgress(campaignId, world.time.hoursSinceEpoch)
        _session.value = session
        Outcome.Success(session)
    }

    private suspend fun observeEngine(session: ActiveSession) {
        var monthsSinceSave = 0
        session.engine.events.collect { event ->
            when (event) {
                is EngineEvent.MonthEnded -> {
                    monthsSinceSave++
                    if (monthsSinceSave >= preferences.current().autosaveIntervalMonths) {
                        monthsSinceSave = 0
                        save(session, SaveKind.AUTO)
                    }
                }
                // A year boundary is an "important event": always persist it.
                is EngineEvent.YearEnded -> {
                    monthsSinceSave = 0
                    save(session, SaveKind.AUTO)
                }
                is EngineEvent.CommandFailed -> _notices.tryEmit(SessionNotice.CommandFailed(event.reason))
            }
        }
    }

    suspend fun saveNow(kind: SaveKind = SaveKind.MANUAL): Outcome<SaveInfo> {
        val session = _session.value ?: return Outcome.Failure(GameError.NotFound("Нет активной кампании"))
        return save(session, kind)
    }

    private suspend fun save(session: ActiveSession, kind: SaveKind): Outcome<SaveInfo> = saveMutex.withLock {
        // Snapshot on the simulation thread so the state is consistent between steps.
        val world = session.engine.withSimulationLock { it }
        val result = withContext(ioDispatcher) {
            saveStore.write(
                SaveMetadata(
                    campaignId = session.campaignId,
                    kind = kind,
                    gameTimeHours = world.time.hoursSinceEpoch,
                    label = world.playerMunicipality.name,
                    savedAtEpochMillis = clock(),
                ),
                WorldStateCodec.encode(world),
            )
        }
        when (result) {
            is Outcome.Success -> {
                campaigns.updateProgress(session.campaignId, world.time.hoursSinceEpoch)
                if (kind != SaveKind.AUTO) _notices.tryEmit(SessionNotice.Saved(kind))
            }
            is Outcome.Failure -> _notices.tryEmit(SessionNotice.SaveFailed(result.error.message))
        }
        result
    }

    /** Called when the whole app goes to background: pause (optional) and persist immediately. */
    fun onAppBackground() {
        val session = _session.value ?: return
        appScope.launch {
            val prefs = preferences.current()
            if (prefs.pauseOnBackground) session.engine.setSpeed(GameSpeed.PAUSED)
            if (prefs.saveOnBackground) save(session, SaveKind.BACKGROUND)
        }
    }

    suspend fun close(save: Boolean = true) = lifecycleMutex.withLock { closeLocked(save) }

    private suspend fun closeLocked(save: Boolean) {
        val session = _session.value ?: return
        session.engine.setSpeed(GameSpeed.PAUSED)
        if (save) save(session, SaveKind.AUTO)
        session.engine.stop()
        session.scope.cancel()
        _session.value = null
    }
}
