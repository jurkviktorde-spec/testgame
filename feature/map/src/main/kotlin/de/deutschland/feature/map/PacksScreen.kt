package de.deutschland.feature.map

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.common.formatDecimal
import de.deutschland.core.geography.PackStatus
import de.deutschland.core.ui.components.InfoRow
import de.deutschland.core.ui.components.SectionCard
import java.io.IOException

/** Offline map packs: what is installed, integrity status, installing a pack file, removing packs. */
@Composable
fun PacksScreen(viewModel: PacksViewModel, onBack: () -> Unit) {
    val packs by viewModel.packs.collectAsStateWithLifecycle()
    val busy by viewModel.busy.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    val resolver = LocalContext.current.contentResolver
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) viewModel.import { resolver.openInputStream(uri) ?: throw IOException("Файл недоступен") }
    }

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        TextButton(onClick = onBack) { Text("← Назад") }
        Text("Офлайн-карты", style = MaterialTheme.typography.headlineSmall)
        Text(
            "Карта работает без интернета. Детальные пакеты (улицы, здания) устанавливаются по федеральным землям " +
                "из файла .dpack. Каждый пакет проверяется по контрольной сумме SHA-256.",
            style = MaterialTheme.typography.bodySmall,
        )
        Button(onClick = { picker.launch(arrayOf("*/*")) }, enabled = busy == null, modifier = Modifier.fillMaxWidth()) {
            Text("Установить пакет из файла")
        }
        OutlinedButton(onClick = viewModel::verify, enabled = busy == null && packs.isNotEmpty(), modifier = Modifier.fillMaxWidth()) {
            Text("Проверить целостность")
        }
        busy?.let {
            Text(it)
            LinearProgressIndicator(Modifier.fillMaxWidth())
        }
        message?.let {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(it, Modifier.weight(1f))
                TextButton(onClick = viewModel::consumeMessage) { Text("OK") }
            }
        }
        if (packs.isEmpty()) Text("Пакеты не установлены")
        packs.forEach { item ->
            val m = item.pack.manifest
            SectionCard(m.name + if (item.active) "" else " (не используется)") {
                InfoRow("Тип", if (m.isOverview) "Обзорная карта" else "Детальная карта региона")
                InfoRow("Масштабы", "${m.minZoom}–${m.maxZoom}")
                InfoRow("Размер", (m.sizeBytes / 1_048_576.0).formatDecimal(1) + " МБ")
                InfoRow("Версия", m.version.toString())
                InfoRow("Состояние", statusText(item.pack.status))
                Text("${m.source}. ${m.attribution}", style = MaterialTheme.typography.labelSmall)
                if (item.pack.bundled) {
                    Text("Встроен в приложение", style = MaterialTheme.typography.labelSmall)
                } else {
                    TextButton(onClick = { viewModel.delete(m.id) }, enabled = busy == null) { Text("Удалить") }
                }
            }
        }
    }
}

private fun statusText(s: PackStatus) = when (s) {
    PackStatus.OK -> "в порядке"
    PackStatus.MISSING_FILE -> "файл отсутствует"
    PackStatus.SIZE_MISMATCH -> "повреждён (размер)"
    PackStatus.CHECKSUM_MISMATCH -> "повреждён (контрольная сумма)"
}
