package de.deutschland.feature.mainmenu

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.core.common.GameTime
import de.deutschland.core.database.CampaignEntity
import de.deutschland.core.datastore.UserPreferencesRepository
import de.deutschland.core.common.Outcome
import de.deutschland.data.game.CampaignRepository
import de.deutschland.data.game.GameSessionManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class CampaignItem(
    val id: String,
    val title: String,
    val subtitle: String,
)

/** Result of trying to open a campaign; consumed by the screen once handled. */
sealed interface OpenEvent {
    data class Opened(val campaignId: String) : OpenEvent
    data class Failed(val message: String) : OpenEvent
}

data class MainMenuState(
    val loading: Boolean = true,
    val continueCampaign: CampaignItem? = null,
    val campaigns: List<CampaignItem> = emptyList(),
)

class MainMenuViewModel(
    private val campaigns: CampaignRepository,
    preferences: UserPreferencesRepository,
    private val sessions: GameSessionManager,
) : ViewModel() {

    private val _openEvent = MutableStateFlow<OpenEvent?>(null)
    val openEvent = _openEvent.asStateFlow()

    private val _opening = MutableStateFlow(false)
    val opening = _opening.asStateFlow()

    fun open(id: String) {
        if (_opening.value) return
        _opening.value = true
        viewModelScope.launch {
            _openEvent.value = when (val result = sessions.open(id)) {
                is Outcome.Success -> OpenEvent.Opened(id)
                is Outcome.Failure -> OpenEvent.Failed(result.error.message)
            }
            _opening.value = false
        }
    }

    fun consumeOpenEvent() {
        _openEvent.value = null
    }

    val state: StateFlow<MainMenuState> = combine(campaigns.observeCampaigns(), preferences.preferences) { list, prefs ->
        val items = list.map { it.toItem() }
        MainMenuState(
            loading = false,
            continueCampaign = items.firstOrNull { it.id == prefs.lastCampaignId } ?: items.firstOrNull(),
            campaigns = items,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), MainMenuState())

    fun delete(id: String) {
        viewModelScope.launch { campaigns.delete(id) }
    }

    private fun CampaignEntity.toItem() = CampaignItem(
        id = id,
        title = "$municipalityName · $stateCode",
        subtitle = "Игровая дата: ${GameTime(gameTimeHours).formatDate()}",
    )
}
