package de.deutschland.feature.sandbox

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.data.game.GameSessionManager
import de.deutschland.simulation.engine.SandboxSetEconomy
import de.deutschland.simulation.engine.SandboxSetPopulation
import de.deutschland.simulation.engine.UpdateDifficulty
import de.deutschland.simulation.engine.UpdateSandboxSettings
import de.deutschland.simulation.engine.model.DifficultySettings
import de.deutschland.simulation.engine.model.SandboxSettings
import de.deutschland.simulation.engine.model.WorldState
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn

/** All sandbox changes are commands to the engine; nothing is applied in the UI layer. */
@OptIn(ExperimentalCoroutinesApi::class)
class SandboxViewModel(private val sessions: GameSessionManager) : ViewModel() {

    val world: StateFlow<WorldState?> = sessions.session
        .flatMapLatest { it?.engine?.state ?: flowOf(null) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    private val engine get() = sessions.session.value?.engine

    fun updateSandbox(transform: (SandboxSettings) -> SandboxSettings) {
        val current = world.value?.settings?.sandbox ?: return
        engine?.submit(UpdateSandboxSettings(transform(current)))
    }

    fun updateDifficulty(transform: (DifficultySettings) -> DifficultySettings) {
        val current = world.value?.settings?.difficulty ?: return
        engine?.submit(UpdateDifficulty(transform(current)))
    }

    fun setPopulation(children: Double, working: Double, seniors: Double) {
        val id = world.value?.player?.municipalityId ?: return
        engine?.submit(SandboxSetPopulation(id, children, working, seniors))
    }

    fun setEconomy(basicJobs: Double, localJobs: Double, wage: Double) {
        val id = world.value?.player?.municipalityId ?: return
        engine?.submit(SandboxSetEconomy(id, basicJobs, localJobs, wage))
    }
}
