package de.deutschland.feature.game

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import de.deutschland.core.ui.components.SectionCard
import de.deutschland.simulation.engine.model.MunicipalPolicy
import de.deutschland.simulation.engine.model.WorldState
import kotlin.math.roundToInt

@Composable
internal fun ManagementTab(
    world: WorldState,
    onSetTaxes: (Int, Int) -> Unit,
    onSetServiceLevel: (Double) -> Unit,
    onSave: () -> Unit,
    onOpenSandbox: () -> Unit,
    onExit: () -> Unit,
) {
    val policy = world.playerMunicipality.policy
    // Draft values are local UI state; the engine changes only when the decision is confirmed.
    var trade by remember(policy.tradeTaxMultiplier) { mutableFloatStateOf(policy.tradeTaxMultiplier.toFloat()) }
    var property by remember(policy.propertyTaxMultiplier) { mutableFloatStateOf(policy.propertyTaxMultiplier.toFloat()) }
    var service by remember(policy.serviceLevel) { mutableFloatStateOf(policy.serviceLevel.toFloat()) }

    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SectionCard("Налоги города (Hebesätze)") {
            Text("Gewerbesteuer: ${trade.roundToInt()} %", style = MaterialTheme.typography.bodyMedium)
            Slider(
                value = trade,
                onValueChange = { trade = (it / 5).roundToInt() * 5f },
                valueRange = MunicipalPolicy.MIN_TRADE_TAX.toFloat()..MunicipalPolicy.MAX_TRADE_TAX.toFloat(),
            )
            Text("Grundsteuer B: ${property.roundToInt()} %", style = MaterialTheme.typography.bodyMedium)
            Slider(
                value = property,
                onValueChange = { property = (it / 5).roundToInt() * 5f },
                valueRange = MunicipalPolicy.MIN_PROPERTY_TAX.toFloat()..MunicipalPolicy.MAX_PROPERTY_TAX.toFloat(),
            )
            Text(
                "Выше Gewerbesteuer — больше доходов сейчас, но медленнее рост рабочих мест. " +
                    "Выше Grundsteuer — больше доходов, но ниже удовлетворённость жителей.",
                style = MaterialTheme.typography.bodySmall,
            )
            Button(
                onClick = { onSetTaxes(trade.roundToInt(), property.roundToInt()) },
                enabled = trade.roundToInt() != policy.tradeTaxMultiplier || property.roundToInt() != policy.propertyTaxMultiplier,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Утвердить ставки") }
        }
        SectionCard("Муниципальные услуги") {
            Text("Уровень финансирования: ${(service * 100).roundToInt()} %", style = MaterialTheme.typography.bodyMedium)
            Slider(
                value = service,
                onValueChange = { service = (it * 20).roundToInt() / 20f },
                valueRange = MunicipalPolicy.MIN_SERVICE.toFloat()..MunicipalPolicy.MAX_SERVICE.toFloat(),
            )
            Text(
                "Школы, администрация, культура, содержание инфраструктуры. Влияет на расходы и удовлетворённость.",
                style = MaterialTheme.typography.bodySmall,
            )
            Button(
                onClick = { onSetServiceLevel((service * 100).roundToInt() / 100.0) },
                enabled = (service * 100).roundToInt() != (policy.serviceLevel * 100).roundToInt(),
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Утвердить финансирование") }
        }
        SectionCard("Кампания") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onSave, modifier = Modifier.weight(1f)) { Text("Сохранить") }
                OutlinedButton(onClick = onOpenSandbox, modifier = Modifier.weight(1f)) { Text("Песочница") }
            }
            OutlinedButton(onClick = onExit, modifier = Modifier.fillMaxWidth()) { Text("Сохранить и выйти в меню") }
        }
    }
}
