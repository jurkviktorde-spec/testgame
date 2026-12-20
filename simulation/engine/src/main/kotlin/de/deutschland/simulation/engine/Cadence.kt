package de.deutschland.simulation.engine

import de.deutschland.core.common.GameTime

/**
 * How often a subsystem runs. Systems are evaluated only when their period boundary is crossed,
 * so expensive models (demography, long-term economy) never run every frame.
 */
enum class Cadence {
    HOURLY,
    DAILY,
    WEEKLY,
    MONTHLY,
    YEARLY;

    /** True when moving from [previous] to [current] crosses at least one boundary of this cadence. */
    fun isDue(previous: GameTime, current: GameTime): Boolean = when (this) {
        HOURLY -> current.hoursSinceEpoch != previous.hoursSinceEpoch
        DAILY -> current.dayIndex != previous.dayIndex
        WEEKLY -> current.weekIndex != previous.weekIndex
        MONTHLY -> current.monthIndex != previous.monthIndex
        YEARLY -> current.year != previous.year
    }
}
