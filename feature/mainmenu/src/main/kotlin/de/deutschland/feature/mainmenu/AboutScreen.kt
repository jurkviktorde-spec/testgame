package de.deutschland.feature.mainmenu

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import de.deutschland.core.ui.components.ProvenanceLegend
import de.deutschland.core.ui.components.SectionCard

/** Data sources, licences and the meaning of provenance badges. */
@Composable
fun AboutScreen(onBack: () -> Unit) {
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        TextButton(onClick = onBack) { Text("← Назад") }
        Text("Данные и лицензии", style = MaterialTheme.typography.headlineSmall)
        SectionCard("Как читать значения") {
            ProvenanceLegend()
            Text(
                "Реальные сведения (население, площадь, коды AGS) помечены и снабжены источником. " +
                    "Всё, что рассчитывает симуляция (бюджеты, рабочие места, зарплаты, удовлетворённость), " +
                    "помечено как игровые значения и не выдаётся за статистику.",
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        SectionCard("Статистика") {
            Text(
                "Численность населения и площадь: Statistisches Bundesamt (Destatis), Gemeindeverzeichnis. " +
                    "Datenlizenz Deutschland – Namensnennung – Version 2.0. В этой версии значения округлены и " +
                    "будут заменены точным импортом.",
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        SectionCard("Картография") {
            Text(
                "Картографические данные: © участники OpenStreetMap, лицензия ODbL (Open Database License). " +
                    "Пакеты собраны из выпуска Overture Maps Foundation, в них оставлены только объекты из OpenStreetMap. " +
                    "Карта отображается движком MapLibre Native (BSD-2-Clause) полностью офлайн; публичные тайловые " +
                    "серверы OSM не используются. Шрифты подписей: Noto Sans (SIL Open Font License).",
                style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}
