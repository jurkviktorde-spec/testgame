package de.deutschland.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.core.datastore.UserPreferences
import de.deutschland.core.datastore.UserPreferencesRepository
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class SettingsViewModel(private val repository: UserPreferencesRepository) : ViewModel() {
    val preferences: StateFlow<UserPreferences?> =
        repository.preferences.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun setAutosaveInterval(months: Int) = viewModelScope.launch { repository.setAutosaveInterval(months) }
    fun setSaveOnBackground(enabled: Boolean) = viewModelScope.launch { repository.setSaveOnBackground(enabled) }
    fun setPauseOnBackground(enabled: Boolean) = viewModelScope.launch { repository.setPauseOnBackground(enabled) }
}
