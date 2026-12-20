package de.deutschland.core.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

/** Light, cartographic palette (paper background, muted greens/blues as on classic OSM-style maps). */
object DeutschlandColors {
    val Paper = Color(0xFFF6F4EF)
    val Surface = Color(0xFFFFFFFF)
    val Ink = Color(0xFF1F2328)
    val Muted = Color(0xFF5F6670)
    val Water = Color(0xFF7DA7D9)
    val Forest = Color(0xFF6E9F6A)
    val Road = Color(0xFFE8A24A)
    val Federal = Color(0xFF2B4C7E)
    val Positive = Color(0xFF2E7D32)
    val Negative = Color(0xFFC62828)
    val Game = Color(0xFF8E6BBF)
    val Approximate = Color(0xFFB07D1A)
    val Official = Color(0xFF2E7D32)
}

private val LightColors = lightColorScheme(
    primary = DeutschlandColors.Federal,
    onPrimary = Color.White,
    secondary = DeutschlandColors.Forest,
    tertiary = DeutschlandColors.Road,
    background = DeutschlandColors.Paper,
    onBackground = DeutschlandColors.Ink,
    surface = DeutschlandColors.Surface,
    onSurface = DeutschlandColors.Ink,
    surfaceVariant = Color(0xFFECE9E2),
    onSurfaceVariant = DeutschlandColors.Muted,
    error = DeutschlandColors.Negative,
)

@Composable
fun DeutschlandTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = LightColors, typography = Typography(), content = content)
}
