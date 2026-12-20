package de.deutschland.feature.game

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.core.common.Outcome
import de.deutschland.core.save.SaveKind
import de.deutschland.data.game.ActiveSession
import de.deutschland.data.game.GameSessionManager
import de.deutschland.data.game.SessionNotice
import de.deutschland.simulation.economy.SetMunicipalTaxes
import de.deutschland.simulation.economy.SetServiceLevel
import de.deutschland.simulation.engine.GameSpeed
import de.deutschland.simulation.engine.model.WorldState
import de.deutschland.simulation.world.Indicator
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.sample
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** Snapshot for the UI; all numbers come from the engine, the UI only formats them. */
data class GameUiState(
    val loading: Boolean = true,
    val missingSession: Boolean = false,
    val world: WorldState? = null,
    val speed: GameSpeed = GameSpeed.PAUSED,
    val recoveredFromCorruption: Boolean = false,
) {
    fun series(indicator: Indicator): List<Double> {
        val w = world ?: return emptyList()
        return w.history[indicator.historyKey(w.player.municipalityId)]?.values.orEmpty()
    }
}

@OptIn(ExperimentalCoroutinesApi::class, FlowPreview::class)
class GameViewModel(
    private val sessions: GameSessionManager,
) : ViewModel() {

    private val _message = MutableStateFlow<String?>(null)
    val message: StateFlow<String?> = _message.asStateFlow()

    val state: StateFlow<GameUiState> = sessions.session.flatMapLatest { session ->
        if (session == null) flowOf(GameUiState(loading = false, missingSession = true))
        else sessionState(session)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), GameUiState())

    init {
        viewModelScope.launch {
            sessions.notices.collect { notice ->
                _message.value = when (notice) {
                    is SessionNotice.Saved -> "Игра сохранена"
                    is SessionNotice.SaveFailed -> "Ошибка сохранения: ${notice.message}"
                    is SessionNotice.CommandFailed -> notice.message
                }
            }
        }
    }

    // UI refresh is sampled (≈ 5 Hz): the simulation may step faster, but recomposition stays cheap.
    private fun sessionState(session: ActiveSession): Flow<GameUiState> =
        combine(session.engine.state.sample(UI_SAMPLE_MS), session.engine.speed) { world, speed ->
            GameUiState(loading = false, world = world, speed = speed, recoveredFromCorruption = session.recoveredFromCorruption)
        }

    private val engine get() = sessions.session.value?.engine

    fun setSpeed(speed: GameSpeed) {
        engine?.setSpeed(speed)
    }

    fun setTaxes(tradeTax: Int, propertyTax: Int) {
        engine?.submit(SetMunicipalTaxes(tradeTax, propertyTax))
        _message.value = "Решение принято: вступит в силу с расчётом следующего месяца"
    }

    fun setServiceLevel(level: Double) {
        engine?.submit(SetServiceLevel(level))
        _message.value = "Уровень услуг изменён"
    }

    fun saveNow() {
        viewModelScope.launch {
            val result = sessions.saveNow(SaveKind.MANUAL)
            if (result is Outcome.Failure) _message.value = "Ошибка сохранения: ${result.error.message}"
        }
    }

    fun exitToMenu(onClosed: () -> Unit) {
        viewModelScope.launch {
            sessions.close(save = true)
            onClosed()
        }
    }

    fun consumeMessage() {
        _message.value = null
    }

    companion object {
        private const val UI_SAMPLE_MS = 200L
    }
}

