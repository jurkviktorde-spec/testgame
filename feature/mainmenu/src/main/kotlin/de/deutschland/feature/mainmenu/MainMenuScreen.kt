package de.deutschland.feature.mainmenu

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.ui.components.SectionCard

@Composable
fun MainMenuScreen(
    viewModel: MainMenuViewModel,
    onCampaignOpened: () -> Unit,
    onNewCampaign: () -> Unit,
    onSettings: () -> Unit,
    onMaps: () -> Unit,
    onAbout: () -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val openEvent by viewModel.openEvent.collectAsStateWithLifecycle()
    val opening by viewModel.opening.collectAsStateWithLifecycle()
    val onContinue: (String) -> Unit = viewModel::open
    LaunchedEffect(openEvent) {
        if (openEvent is OpenEvent.Opened) {
            viewModel.consumeOpenEvent()
            onCampaignOpened()
        }
    }
    var pendingDelete by remember { mutableStateOf<CampaignItem?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column(Modifier.padding(top = 32.dp, bottom = 8.dp)) {
                Text("DEUTSCHLAND", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
                Text(
                    "Стратегический симулятор Германии",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                state.continueCampaign?.let { c ->
                    Button(onClick = { onContinue(c.id) }, enabled = !opening, modifier = Modifier.fillMaxWidth().height(56.dp)) {
                        Text(if (opening) "Загрузка…" else "Продолжить: ${c.title}")
                    }
                }
                OutlinedButton(onClick = onNewCampaign, modifier = Modifier.fillMaxWidth().height(52.dp)) {
                    Text("Новая кампания")
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = onSettings, modifier = Modifier.weight(1f)) { Text("Настройки") }
                    OutlinedButton(onClick = onMaps, modifier = Modifier.weight(1f)) { Text("Офлайн-карты") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = onAbout, modifier = Modifier.weight(1f)) { Text("Данные и лицензии") }
                }
            }
        }
        if (state.campaigns.isNotEmpty()) {
            item {
                SectionCard("Сохранённые кампании") {
                    state.campaigns.forEachIndexed { index, c ->
                        if (index > 0) HorizontalDivider()
                        Row(
                            Modifier.fillMaxWidth().clickable { onContinue(c.id) }.padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(c.title, style = MaterialTheme.typography.bodyLarge)
                                Text(c.subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            TextButton(onClick = { pendingDelete = c }) { Text("Удалить") }
                        }
                    }
                }
            }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }

    (openEvent as? OpenEvent.Failed)?.let { failed ->
        AlertDialog(
            onDismissRequest = viewModel::consumeOpenEvent,
            title = { Text("Не удалось загрузить кампанию") },
            text = { Text(failed.message) },
            confirmButton = { TextButton(onClick = viewModel::consumeOpenEvent) { Text("OK") } },
        )
    }

    pendingDelete?.let { c ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Удалить кампанию?") },
            text = { Text("${c.title} и все её сохранения будут удалены без возможности восстановления.") },
            confirmButton = {
                TextButton(onClick = { viewModel.delete(c.id); pendingDelete = null }) { Text("Удалить") }
            },
            dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("Отмена") } },
        )
    }
}

