package de.deutschland.feature.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.datastore.UserPreferences
import de.deutschland.core.ui.components.SectionCard

@Composable
fun SettingsScreen(viewModel: SettingsViewModel, onBack: () -> Unit) {
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        TextButton(onClick = onBack) { Text("← Назад") }
        Text("Настройки", style = MaterialTheme.typography.headlineSmall)
        val p = prefs ?: return@Column
        SectionCard("Автосохранение") {
            Text("Сохранять каждые (игровых месяцев):", style = MaterialTheme.typography.bodyMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                UserPreferences.AUTOSAVE_OPTIONS.forEach { months ->
                    FilterChip(
                        selected = p.autosaveIntervalMonths == months,
                        onClick = { viewModel.setAutosaveInterval(months) },
                        label = { Text(months.toString()) },
                    )
                }
            }
            Text(
                "Дополнительно игра всегда сохраняется в конце каждого игрового года и при выходе в меню. " +
                    "Хранятся 3 последних автосохранения; повреждённый файл автоматически заменяется предыдущим.",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        SectionCard("Фоновый режим") {
            SwitchRow("Сохранять при сворачивании", p.saveOnBackground, viewModel::setSaveOnBackground)
            SwitchRow("Ставить на паузу при сворачивании", p.pauseOnBackground, viewModel::setPauseOnBackground)
        }
    }
}

@Composable
private fun SwitchRow(title: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
