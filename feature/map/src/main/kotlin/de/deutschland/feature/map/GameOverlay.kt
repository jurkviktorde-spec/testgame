package de.deutschland.feature.map

import de.deutschland.core.common.formatEuroCompact
import de.deutschland.core.common.formatInt
import de.deutschland.core.common.formatPercent
import de.deutschland.core.map.OverlayPoint
import de.deutschland.data.reference.MunicipalityReference
import de.deutschland.simulation.engine.model.MunicipalityState
import kotlin.math.sqrt

/** Game layers: colour and size of municipalities come from the simulation state. */
enum class GameOverlayMode(val title: String) {
    NONE("Без игрового слоя"),
    POPULATION("Население"),
    UNEMPLOYMENT("Безработица"),
    SATISFACTION("Удовлетворённость"),
    BUDGET("Бюджет (сальдо на жителя)"),
}

internal object GameOverlay {
    private val GOOD = intArrayOf(0x2E, 0x7D, 0x32)
    private val MID = intArrayOf(0xF9, 0xA8, 0x25)
    private val BAD = intArrayOf(0xC6, 0x28, 0x28)

    fun points(
        mode: GameOverlayMode,
        municipalities: Collection<MunicipalityState>,
        reference: Map<String, MunicipalityReference>,
        playerId: String,
    ): List<OverlayPoint> {
        if (mode == GameOverlayMode.NONE) {
            // Still mark the player's city so it can be found and tapped.
            return municipalities.filter { it.id == playerId }.mapNotNull { m ->
                reference[m.id]?.let { OverlayPoint(m.id, m.name, it.latitude, it.longitude, "#2B4C7E", 8f, m.name) }
            }
        }
        return municipalities.mapNotNull { m ->
            val ref = reference[m.id] ?: return@mapNotNull null
            val (score, label) = when (mode) {
                GameOverlayMode.POPULATION -> 0.5 to m.population.total.formatInt()
                // 3 % (frictional) → good, 12 % → bad
                GameOverlayMode.UNEMPLOYMENT -> (1 - (m.unemploymentRate - 0.03) / 0.09) to m.unemploymentRate.formatPercent()
                GameOverlayMode.SATISFACTION -> ((m.satisfaction - 30) / 50) to "${m.satisfaction.toInt()}"
                GameOverlayMode.BUDGET -> {
                    val perCapita = m.budget.lastMonth.balance / m.population.total.coerceAtLeast(1.0)
                    (0.5 + perCapita / 40) to (m.budget.lastMonth.balance.formatEuroCompact() + "/мес.")
                }
                GameOverlayMode.NONE -> 0.5 to ""
            }
            val color = if (mode == GameOverlayMode.POPULATION) "#2B4C7E" else colorFor(score.coerceIn(0.0, 1.0))
            val radius = (4 + sqrt(m.population.total) / 60).toFloat().coerceIn(5f, 28f)
            OverlayPoint(m.id, m.name, ref.latitude, ref.longitude, color, radius, "${m.name}\n$label")
        }
    }

    /** 0 = bad (red), 0.5 = neutral (amber), 1 = good (green). */
    fun colorFor(score: Double): String {
        val (a, b, t) = if (score < 0.5) Triple(BAD, MID, score / 0.5) else Triple(MID, GOOD, (score - 0.5) / 0.5)
        val c = IntArray(3) { (a[it] + (b[it] - a[it]) * t).toInt().coerceIn(0, 255) }
        return "#%02X%02X%02X".format(c[0], c[1], c[2])
    }
}
