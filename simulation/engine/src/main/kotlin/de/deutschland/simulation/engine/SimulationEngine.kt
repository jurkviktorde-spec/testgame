package de.deutschland.simulation.engine

import de.deutschland.simulation.engine.model.WorldState
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.selects.onTimeout
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withContext

enum class GameSpeed(val multiplier: Int, val label: String) {
    PAUSED(0, "Пауза"),
    X1(1, "1x"),
    X2(2, "2x"),
    X5(5, "5x"),
    X10(10, "10x"),
}

sealed interface EngineEvent {
    data class MonthEnded(val monthIndex: Int) : EngineEvent
    data class YearEnded(val year: Int) : EngineEvent
    data class CommandFailed(val reason: String) : EngineEvent
}

/**
 * Runs the simulation loop on a dedicated single-threaded [simulationDispatcher].
 *
 * - Game time is decoupled from frames: at 1x one game hour passes every [msPerGameHourAt1x] ms.
 * - Pause suspends the loop without blocking anything; commands are still applied while paused.
 * - The UI observes [state] (immutable snapshots) and never computes game logic itself.
 */
class SimulationEngine(
    initial: WorldState,
    private val scheduler: SimulationScheduler,
    private val simulationDispatcher: CoroutineDispatcher,
    private val msPerGameHourAt1x: Long = DEFAULT_MS_PER_HOUR,
    private val frameMs: Long = 50,
) {
    private val _state = MutableStateFlow(initial)
    val state: StateFlow<WorldState> = _state.asStateFlow()

    private val _speed = MutableStateFlow(GameSpeed.PAUSED)
    val speed: StateFlow<GameSpeed> = _speed.asStateFlow()

    private val _events = MutableSharedFlow<EngineEvent>(extraBufferCapacity = 64)
    val events: SharedFlow<EngineEvent> = _events.asSharedFlow()

    private val commands = Channel<Command>(Channel.UNLIMITED)
    private var loopJob: Job? = null
    private var hourAccumulator = 0.0

    fun setSpeed(speed: GameSpeed) {
        _speed.value = speed
    }

    fun submit(command: Command) {
        commands.trySend(command)
    }

    fun start(scope: CoroutineScope) {
        check(loopJob == null) { "Engine already started" }
        loopJob = scope.launch(simulationDispatcher) { loop() }
    }

    fun stop() {
        loopJob?.cancel()
        loopJob = null
    }

    /** Runs [block] on the simulation thread, i.e. strictly between steps (used for consistent saves). */
    suspend fun <T> withSimulationLock(block: (WorldState) -> T): T =
        withContext(simulationDispatcher) { block(_state.value) }

    private suspend fun loop() {
        while (currentCoroutineContextIsActive()) {
            drainCommands()
            val speed = _speed.value
            if (speed == GameSpeed.PAUSED) {
                // Wait for either an unpause or an incoming command, without busy looping.
                select<Unit> {
                    commands.onReceive { applyCommand(it) }
                    onTimeout(PAUSED_POLL_MS) { }
                }
                if (_speed.value == GameSpeed.PAUSED) continue
            }
            delay(frameMs)
            hourAccumulator += frameMs.toDouble() * _speed.value.multiplier / msPerGameHourAt1x
            val hours = hourAccumulator.toLong()
            if (hours > 0) {
                hourAccumulator -= hours
                step(hours)
            }
        }
    }

    private suspend fun currentCoroutineContextIsActive(): Boolean =
        kotlin.coroutines.coroutineContext.isActive

    /** Advances synchronously; public for tests and for "skip ahead" features. */
    fun step(hours: Long) {
        val before = _state.value
        val result = scheduler.advance(before, hours)
        _state.value = result.world
        if (result.world.time.monthIndex != before.time.monthIndex) {
            _events.tryEmit(EngineEvent.MonthEnded(before.time.monthIndex))
        }
        if (result.world.time.year != before.time.year) {
            _events.tryEmit(EngineEvent.YearEnded(before.time.year))
        }
    }

    private fun drainCommands() {
        while (true) {
            val command = commands.tryReceive().getOrNull() ?: return
            applyCommand(command)
        }
    }

    private fun applyCommand(command: Command) {
        try {
            _state.value = command.apply(_state.value)
        } catch (e: CommandRejected) {
            _events.tryEmit(EngineEvent.CommandFailed(e.message ?: "Команда отклонена"))
        }
    }

    /** Applies all queued commands immediately (tests / before saving). */
    fun flushCommands() = drainCommands()

    companion object {
        /** 1x: one game day ≈ 2.4 s; 10x: one game month ≈ 7 s. */
        const val DEFAULT_MS_PER_HOUR = 100L
        private const val PAUSED_POLL_MS = 250L
    }
}

/** Waits until the engine is no longer paused. */
suspend fun SimulationEngine.awaitRunning() {
    speed.first { it != GameSpeed.PAUSED }
}
