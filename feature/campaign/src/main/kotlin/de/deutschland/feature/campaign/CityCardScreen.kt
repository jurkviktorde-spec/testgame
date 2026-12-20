package de.deutschland.feature.campaign

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.common.Provenance
import de.deutschland.core.common.formatDecimal
import de.deutschland.core.common.formatEuroCompact
import de.deutschland.core.common.formatInt
import de.deutschland.core.common.formatPercent
import de.deutschland.core.ui.components.InfoRow
import de.deutschland.core.ui.components.ProvenanceLegend
import de.deutschland.core.ui.components.SectionCard

@Composable
fun CityCardScreen(
    viewModel: CityCardViewModel,
    onBack: () -> Unit,
    onStarted: (String) -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(state.startedCampaignId) { state.startedCampaignId?.let(onStarted) }

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        TextButton(onClick = onBack) { Text("← К списку городов") }
        if (state.loading) {
            CircularProgressIndicator(Modifier.align(Alignment.CenterHorizontally))
            return@Column
        }
        val ref = state.reference
        val m = state.initial
        if (ref == null || m == null) {
            Text(state.error ?: "Нет данных", color = MaterialTheme.colorScheme.error)
            return@Column
        }
        Text(ref.name, style = MaterialTheme.typography.headlineMedium)
        Text("${ref.state.name} · ${ref.sizeClass}", color = MaterialTheme.colorScheme.onSurfaceVariant)
        ProvenanceLegend()

        SectionCard("Территория и население") {
            InfoRow("Федеральная земля", ref.state.name)
            InfoRow("Население", ref.population.value.formatInt(), ref.population.provenance)
            InfoRow("Площадь", ref.areaKm2.value.formatDecimal(1) + " км²", ref.areaKm2.provenance)
            InfoRow("Плотность", ref.densityPerKm2.formatInt() + " чел./км²", Provenance.APPROXIMATE)
            InfoRow("Код AGS", ref.ags)
            ref.population.source?.let { Text("Источник: $it", style = MaterialTheme.typography.labelSmall) }
        }
        SectionCard("Экономика") {
            Text(ref.industries.value.joinToString(", ").ifEmpty { "—" }, style = MaterialTheme.typography.bodyMedium)
            InfoRow("Основные отрасли", "", ref.industries.provenance)
            InfoRow("Рабочие места", m.economy.jobs.formatInt(), Provenance.GAME)
            InfoRow("Безработица (старт)", m.unemploymentRate.formatPercent(), Provenance.GAME)
            InfoRow("Средняя зарплата (брутто/мес.)", m.economy.averageWage.formatEuroCompact(), Provenance.GAME)
        }
        state.initialBudget?.let { b ->
            SectionCard("Муниципальный бюджет (в месяц)") {
                InfoRow("Доходы", b.revenue.formatEuroCompact(), Provenance.GAME)
                InfoRow("Расходы", b.expenses.formatEuroCompact(), Provenance.GAME)
                InfoRow("Касса", m.budget.cash.formatEuroCompact(), Provenance.GAME)
                InfoRow("Долг", m.budget.debt.formatEuroCompact(), Provenance.GAME)
                Text(
                    "Стартовый бюджет — модельная оценка игры по численности населения, а не данные городской казны.",
                    style = MaterialTheme.typography.labelSmall,
                )
            }
        }
        SectionCard("Жилищная ситуация") {
            InfoRow("Жилые единицы", m.housing.dwellings.formatInt(), Provenance.GAME)
            InfoRow("Свободное жильё", m.housingVacancyRate.formatPercent(), Provenance.GAME)
            InfoRow("Средняя аренда", m.housing.averageRent.formatEuroCompact(), Provenance.GAME)
        }
        SectionCard("Ещё не подключено") {
            Text(
                "Инфраструктура (из данных OSM) и политическая обстановка появятся в карточке вместе с " +
                    "картографическим движком (этап 2) и политической системой (этап 6).",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        OutlinedTextField(
            value = state.playerName,
            onValueChange = viewModel::setPlayerName,
            label = { Text("Имя политика") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Button(
            onClick = viewModel::start,
            enabled = !state.starting,
            modifier = Modifier.fillMaxWidth().height(56.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (state.starting) CircularProgressIndicator(Modifier.padding(end = 8.dp).height(20.dp))
                Text(if (state.starting) "Создание мира…" else "Начать кампанию бургомистром")
            }
        }
    }
}
