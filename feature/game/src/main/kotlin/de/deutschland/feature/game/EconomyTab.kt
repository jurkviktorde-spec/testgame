package de.deutschland.feature.game

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import de.deutschland.core.common.Provenance
import de.deutschland.core.common.formatEuroCompact
import de.deutschland.core.common.formatInt
import de.deutschland.core.ui.components.InfoRow
import de.deutschland.core.ui.components.LineChart
import de.deutschland.core.ui.components.SectionCard
import de.deutschland.core.ui.theme.DeutschlandColors
import de.deutschland.simulation.world.Indicator

@Composable
internal fun EconomyTab(state: GameUiState) {
    val world = state.world ?: return
    val m = world.playerMunicipality
    val b = m.budget.lastMonth
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            SectionCard("Бюджет города за прошлый месяц") {
                if (b.revenue == 0.0 && b.expenses == 0.0) {
                    Text("Первый бюджетный отчёт будет составлен в конце игрового месяца.", style = MaterialTheme.typography.bodySmall)
                }
                Text("Доходы", style = MaterialTheme.typography.labelLarge)
                InfoRow("Доля подоходного налога (15 %)", b.incomeTaxShare.formatEuroCompact(), Provenance.GAME)
                InfoRow("Gewerbesteuer", b.tradeTax.formatEuroCompact(), Provenance.GAME)
                InfoRow("Grundsteuer B", b.propertyTax.formatEuroCompact(), Provenance.GAME)
                InfoRow("Трансферты земли", b.stateTransfers.formatEuroCompact(), Provenance.GAME)
                HorizontalDivider()
                Text("Расходы", style = MaterialTheme.typography.labelLarge)
                InfoRow("Муниципальные услуги", b.services.formatEuroCompact(), Provenance.GAME)
                InfoRow("Социальные расходы", b.socialCosts.formatEuroCompact(), Provenance.GAME)
                InfoRow("Проценты по долгу", b.interest.formatEuroCompact(), Provenance.GAME)
                HorizontalDivider()
                InfoRow(
                    "Сальдо",
                    b.balance.formatEuroCompact(),
                    valueColor = if (b.balance >= 0) DeutschlandColors.Positive else DeutschlandColors.Negative,
                )
                InfoRow("Касса", if (world.settings.sandbox.infiniteMoney) "∞ (песочница)" else m.budget.cash.formatEuroCompact())
                InfoRow("Долг", m.budget.debt.formatEuroCompact())
            }
        }
        item {
            SectionCard("Динамика") {
                LineChart("Сальдо бюджета", state.series(Indicator.BUDGET_BALANCE), { it.formatEuroCompact() }, showZeroLine = true)
                LineChart("Долг", state.series(Indicator.DEBT), { it.formatEuroCompact() }, color = DeutschlandColors.Negative)
                LineChart("Рабочие места", state.series(Indicator.JOBS), { it.formatInt() }, color = DeutschlandColors.Forest)
                LineChart("Средняя зарплата", state.series(Indicator.WAGE), { it.formatEuroCompact() }, color = DeutschlandColors.Road)
                LineChart("Средняя аренда", state.series(Indicator.RENT), { it.formatEuroCompact() }, color = DeutschlandColors.Water)
            }
        }
        item {
            SectionCard("Структура занятости") {
                InfoRow("Базовые отрасли (экспорт за пределы города)", m.economy.basicJobs.formatInt(), Provenance.GAME)
                InfoRow("Локальные услуги и торговля", m.economy.localJobs.formatInt(), Provenance.GAME)
                Text(
                    "Новые рабочие места в базовых отраслях увеличивают доходы жителей, а значит и спрос на " +
                        "местные услуги и налоговые поступления.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}
