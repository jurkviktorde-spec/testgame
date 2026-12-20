package de.deutschland.core.datastore

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import java.io.IOException

/** App-level preferences (not per campaign: campaign rules live in the world state and its saves). */
data class UserPreferences(
    /** Autosave every N game months. */
    val autosaveIntervalMonths: Int = 1,
    /** Save when the app goes to background (protects against the OS killing the process). */
    val saveOnBackground: Boolean = true,
    /** Pause the simulation when the app goes to background. */
    val pauseOnBackground: Boolean = true,
    val lastCampaignId: String? = null,
) {
    companion object {
        val AUTOSAVE_OPTIONS = listOf(1, 3, 6, 12)
    }
}

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "user_preferences")

class UserPreferencesRepository(private val dataStore: DataStore<Preferences>) {

    constructor(context: Context) : this(context.applicationContext.dataStore)

    private object Keys {
        val AUTOSAVE = intPreferencesKey("autosave_interval_months")
        val SAVE_ON_BACKGROUND = booleanPreferencesKey("save_on_background")
        val PAUSE_ON_BACKGROUND = booleanPreferencesKey("pause_on_background")
        val LAST_CAMPAIGN = stringPreferencesKey("last_campaign_id")
    }

    val preferences: Flow<UserPreferences> = dataStore.data
        .catch { e -> if (e is IOException) emit(emptyPreferences()) else throw e }
        .map { p ->
            UserPreferences(
                autosaveIntervalMonths = p[Keys.AUTOSAVE]?.takeIf { it in UserPreferences.AUTOSAVE_OPTIONS } ?: 1,
                saveOnBackground = p[Keys.SAVE_ON_BACKGROUND] ?: true,
                pauseOnBackground = p[Keys.PAUSE_ON_BACKGROUND] ?: true,
                lastCampaignId = p[Keys.LAST_CAMPAIGN],
            )
        }

    suspend fun current(): UserPreferences = preferences.first()

    suspend fun setAutosaveInterval(months: Int) {
        require(months in UserPreferences.AUTOSAVE_OPTIONS)
        dataStore.edit { it[Keys.AUTOSAVE] = months }
    }

    suspend fun setSaveOnBackground(enabled: Boolean) = dataStore.edit { it[Keys.SAVE_ON_BACKGROUND] = enabled }.let { }

    suspend fun setPauseOnBackground(enabled: Boolean) = dataStore.edit { it[Keys.PAUSE_ON_BACKGROUND] = enabled }.let { }

    suspend fun setLastCampaign(id: String?) {
        dataStore.edit { if (id == null) it.remove(Keys.LAST_CAMPAIGN) else it[Keys.LAST_CAMPAIGN] = id }
    }
}
