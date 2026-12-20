package de.deutschland.core.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp

/**
 * Lightweight line chart drawn on a Canvas (no chart library: keeps APK small and frame time low).
 * The path is rebuilt only when [values] change.
 */
@Composable
fun LineChart(
    title: String,
    values: List<Double>,
    formatValue: (Double) -> String,
    modifier: Modifier = Modifier,
    color: Color = MaterialTheme.colorScheme.primary,
    showZeroLine: Boolean = false,
) {
    Column(modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth()) {
            Text(title, style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
            Text(
                values.lastOrNull()?.let(formatValue) ?: "—",
                style = MaterialTheme.typography.labelLarge,
                color = color,
            )
        }
        if (values.size < 2) {
            Text(
                "Данные появятся после первого игрового месяца",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return
        }
        val bounds = remember(values) {
            val min = values.min()
            val max = values.max()
            if (max - min < 1e-9) (min - 1.0) to (max + 1.0) else min to max
        }
        Canvas(Modifier.fillMaxWidth().height(96.dp)) {
            val (min, max) = bounds
            fun y(v: Double) = (size.height * (1 - (v - min) / (max - min))).toFloat()
            val stepX = size.width / (values.size - 1)
            if (showZeroLine && min < 0 && max > 0) {
                drawLine(
                    Color.Gray.copy(alpha = 0.5f),
                    Offset(0f, y(0.0)),
                    Offset(size.width, y(0.0)),
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f)),
                )
            }
            val path = Path()
            values.forEachIndexed { i, v ->
                val p = Offset(i * stepX, y(v))
                if (i == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y)
            }
            drawPath(path, color, style = Stroke(width = 2.dp.toPx()))
        }
        Row(Modifier.fillMaxWidth()) {
            Text(formatValue(bounds.first), style = MaterialTheme.typography.labelSmall, modifier = Modifier.weight(1f))
            Text(formatValue(bounds.second), style = MaterialTheme.typography.labelSmall)
        }
    }
}
