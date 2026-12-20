package de.deutschland.feature.sandbox

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.ui.components.SectionCard
import de.deutschland.simulation.engine.model.Difficulty
import kotlin.math.roundToLong

@Composable
fun SandboxScreen(viewModel: SandboxViewModel, onBack: () -> Unit) {
    val world by viewModel.world.collectAsStateWithLifecycle()
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        TextButton(onClick = onBack) { Text("← К игре") }
        Text("Песочница", style = MaterialTheme.typography.headlineSmall)
        val w = world
        if (w == null) {
            Text("Нет активной кампании")
            return@Column
        }
        val sandbox = w.settings.sandbox
        val m = w.playerMunicipality
        Text(
            "Каждый переключатель работает независимо и применяется движком симуляции. " +
                "Здесь показаны опции подсистем, которые уже реализованы; остальные появятся вместе со своими подсистемами.",
            style = MaterialTheme.typography.bodySmall,
        )
        SectionCard("Ресурсы") {
            ToggleRow("Бесконечные деньги", "Дефицит бюджета города покрывается без долга", sandbox.infiniteMoney) { on ->
                viewModel.updateSandbox { it.copy(infiniteMoney = on) }
            }
        }
        SectionCard("Ручная настройка") {
            ToggleRow("Ручная настройка населения", null, sandbox.manualPopulation) { on ->
                viewModel.updateSandbox { it.copy(manualPopulation = on) }
            }
            if (sandbox.manualPopulation) {
                TripleEditor(
                    labels = listOf("Дети", "Трудоспособные", "Пенсионеры"),
                    initial = listOf(m.population.children, m.population.workingAge, m.population.seniors),
                    key = m.population,
                    onApply = { viewModel.setPopulation(it[0], it[1], it[2]) },
                )
            }
            ToggleRow("Ручная настройка экономики", null, sandbox.manualEconomy) { on ->
                viewModel.updateSandbox { it.copy(manualEconomy = on) }
            }
            if (sandbox.manualEconomy) {
                TripleEditor(
                    labels = listOf("Базовые раб. места", "Локальные раб. места", "Зарплата, €"),
                    initial = listOf(m.economy.basicJobs, m.economy.localJobs, m.economy.averageWage),
                    key = m.economy,
                    onApply = { viewModel.setEconomy(it[0], it[1], it[2]) },
                )
            }
        }
        SectionCard("Сложность по подсистемам") {
            DifficultyRow("Экономика", w.settings.difficulty.economy) { d -> viewModel.updateDifficulty { it.copy(economy = d) } }
            DifficultyRow("Строительство и жильё", w.settings.difficulty.construction) { d ->
                viewModel.updateDifficulty { it.copy(construction = d) }
            }
        }
    }
}

@Composable
private fun ToggleRow(title: String, subtitle: String?, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun DifficultyRow(title: String, current: Difficulty, onSelect: (Difficulty) -> Unit) {
    Text(title, style = MaterialTheme.typography.bodyMedium)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Difficulty.entries.forEach { d ->
            FilterChip(selected = current == d, onClick = { onSelect(d) }, label = { Text(d.displayName) })
        }
    }
}

@Composable
private fun TripleEditor(labels: List<String>, initial: List<Double>, key: Any, onApply: (List<Double>) -> Unit) {
    var texts by remember(key) { mutableStateOf(initial.map { it.roundToLong().toString() }) }
    val parsed = texts.map { it.toDoubleOrNull() }
    labels.forEachIndexed { i, label ->
        OutlinedTextField(
            value = texts[i],
            onValueChange = { v -> texts = texts.toMutableList().also { it[i] = v.filter(Char::isDigit).take(9) } },
            label = { Text(label) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
    }
    Button(
        onClick = { onApply(parsed.map { it ?: 0.0 }) },
        enabled = parsed.all { it != null },
        modifier = Modifier.fillMaxWidth(),
    ) { Text("Применить") }
}
