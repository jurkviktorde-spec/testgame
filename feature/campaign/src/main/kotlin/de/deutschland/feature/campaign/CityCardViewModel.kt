package de.deutschland.feature.campaign

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.core.common.Outcome
import de.deutschland.data.game.CampaignRepository
import de.deutschland.data.game.GameSessionManager
import de.deutschland.data.reference.MunicipalityReference
import de.deutschland.data.reference.ReferenceDataRepository
import de.deutschland.simulation.economy.MunicipalBudgetSystem
import de.deutschland.simulation.engine.model.BudgetReport
import de.deutschland.simulation.engine.model.MunicipalityState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CityCardState(
    val loading: Boolean = true,
    val reference: MunicipalityReference? = null,
    /** Initial simulation state of the city: game values computed by the engine's factory. */
    val initial: MunicipalityState? = null,
    val initialBudget: BudgetReport? = null,
    val playerName: String = "",
    val starting: Boolean = false,
    val error: String? = null,
    val startedCampaignId: String? = null,
)

class CityCardViewModel(
    private val ags: String,
    private val reference: ReferenceDataRepository,
    private val campaigns: CampaignRepository,
    private val sessions: GameSessionManager,
) : ViewModel() {
    private val _state = MutableStateFlow(CityCardState())
    val state: StateFlow<CityCardState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            val ref = runCatching { reference.load().municipality(ags) }.getOrNull()
            val initial = campaigns.previewMunicipality(ags)
            _state.update {
                it.copy(
                    loading = false,
                    reference = ref,
                    initial = initial,
                    initialBudget = initial?.let { m -> MunicipalBudgetSystem().report(m) },
                    error = if (ref == null) "Город не найден в справочнике" else null,
                )
            }
        }
    }

    fun setPlayerName(name: String) = _state.update { it.copy(playerName = name.take(40)) }

    fun start() {
        if (_state.value.starting) return
        _state.update { it.copy(starting = true, error = null) }
        viewModelScope.launch {
            val created = campaigns.createCampaign(_state.value.playerName, ags)
            val id = (created as? Outcome.Success)?.value
            val opened = id?.let { sessions.open(it) }
            _state.update {
                when {
                    created is Outcome.Failure -> it.copy(starting = false, error = created.error.message)
                    opened is Outcome.Failure -> it.copy(starting = false, error = opened.error.message)
                    else -> it.copy(starting = false, startedCampaignId = id)
                }
            }
        }
    }
}
