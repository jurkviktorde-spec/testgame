package de.deutschland.feature.game

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import de.deutschland.core.common.Provenance
import de.deutschland.core.common.formatEuroCompact
import de.deutschland.core.common.formatInt
import de.deutschland.core.common.formatPercent
import de.deutschland.core.ui.components.InfoRow
import de.deutschland.core.ui.components.LineChart
import de.deutschland.core.ui.components.SectionCard
import de.deutschland.core.ui.theme.DeutschlandColors
import de.deutschland.simulation.world.Indicator

@Composable
internal fun OverviewTab(state: GameUiState) {
    val world = state.world ?: return
    val m = world.playerMunicipality
    val p = m.population
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (state.recoveredFromCorruption) {
            item {
                SectionCard("Восстановление") {
                    Text(
                        "Последнее сохранение было повреждено; загружено предыдущее корректное.",
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            }
        }
        item {
            SectionCard("Население") {
                InfoRow("Всего", p.total.formatInt(), Provenance.GAME)
                InfoRow("Дети (0–17)", p.children.formatInt(), Provenance.GAME)
                InfoRow("Трудоспособные (18–64)", p.workingAge.formatInt(), Provenance.GAME)
                InfoRow("Пенсионеры (65+)", p.seniors.formatInt(), Provenance.GAME)
                InfoRow("Рождения / смерти за месяц", "${p.lastMonthBirths.formatInt()} / ${p.lastMonthDeaths.formatInt()}", Provenance.GAME)
                InfoRow(
                    "Миграционное сальдо за месяц",
                    (if (p.lastMonthNetMigration >= 0) "+" else "") + p.lastMonthNetMigration.formatInt(),
                    Provenance.GAME,
                    valueColor = if (p.lastMonthNetMigration >= 0) DeutschlandColors.Positive else DeutschlandColors.Negative,
                )
                LineChart("Население", state.series(Indicator.POPULATION), { it.formatInt() })
            }
        }
        item {
            SectionCard("Рынок труда") {
                InfoRow("Рабочая сила", m.labourForce.formatInt(), Provenance.GAME)
                InfoRow("Занятые", m.employed.formatInt(), Provenance.GAME)
                InfoRow("Безработные", m.unemployed.formatInt(), Provenance.GAME)
                InfoRow("Незанятые вакансии", m.vacantJobs.formatInt(), Provenance.GAME)
                LineChart("Безработица", state.series(Indicator.UNEMPLOYMENT), { it.formatPercent() }, color = DeutschlandColors.Negative)
            }
        }
        item {
            SectionCard("Жильё и общество") {
                InfoRow("Жилые единицы", m.housing.dwellings.formatInt(), Provenance.GAME)
                InfoRow("Доля свободного жилья", m.housingVacancyRate.formatPercent(), Provenance.GAME)
                InfoRow("Средняя аренда", m.housing.averageRent.formatEuroCompact(), Provenance.GAME)
                InfoRow("Удовлетворённость", m.satisfaction.toInt().toString() + " / 100", Provenance.GAME)
                LineChart("Удовлетворённость", state.series(Indicator.SATISFACTION), { it.toInt().toString() }, color = DeutschlandColors.Forest)
            }
        }
    }
}
