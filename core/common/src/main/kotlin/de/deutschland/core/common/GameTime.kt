package de.deutschland.core.common

import kotlinx.serialization.Serializable
import java.time.LocalDateTime
import java.time.temporal.ChronoUnit

/**
 * In-game time, counted in whole game hours since [EPOCH].
 *
 * Game time is fully independent from wall-clock time: the simulation engine advances it,
 * and it is persisted as a single number inside save files.
 */
@JvmInline
@Serializable
value class GameTime(val hoursSinceEpoch: Long) : Comparable<GameTime> {

    val dateTime: LocalDateTime get() = EPOCH.plusHours(hoursSinceEpoch)
    val year: Int get() = dateTime.year
    val month: Int get() = dateTime.monthValue
    val dayOfMonth: Int get() = dateTime.dayOfMonth
    val hourOfDay: Int get() = dateTime.hour

    /** Months elapsed since [EPOCH]; changes exactly when a calendar month boundary is crossed. */
    val monthIndex: Int get() = (year - EPOCH.year) * 12 + (month - 1)
    val dayIndex: Long get() = hoursSinceEpoch / 24
    val weekIndex: Long get() = ChronoUnit.WEEKS.between(EPOCH_MONDAY, dateTime)

    fun plusHours(hours: Long): GameTime = GameTime(hoursSinceEpoch + hours)

    override fun compareTo(other: GameTime): Int = hoursSinceEpoch.compareTo(other.hoursSinceEpoch)

    fun formatDate(): String = "%02d.%02d.%04d".format(dayOfMonth, month, year)

    companion object {
        /** Campaign start: 1 January 2025, 00:00. */
        val EPOCH: LocalDateTime = LocalDateTime.of(2025, 1, 1, 0, 0)
        private val EPOCH_MONDAY: LocalDateTime = LocalDateTime.of(2024, 12, 30, 0, 0)
        val START = GameTime(0)

        fun of(year: Int, month: Int, day: Int, hour: Int = 0): GameTime =
            GameTime(ChronoUnit.HOURS.between(EPOCH, LocalDateTime.of(year, month, day, hour, 0)))
    }
}
