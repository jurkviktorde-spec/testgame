package de.deutschland.simulation.engine

import de.deutschland.core.common.GameTime
import de.deutschland.simulation.engine.model.WorldState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SimulationSchedulerTest {

    private class CountingSystem(override val id: String, override val cadence: Cadence) : SimulationSystem {
        var calls = 0
        override fun update(world: WorldState, context: TickContext): WorldState {
            calls++
            return world
        }
    }

    @Test
    fun systemsRunOnlyAtTheirCadence() {
        val hourly = CountingSystem("h", Cadence.HOURLY)
        val daily = CountingSystem("d", Cadence.DAILY)
        val monthly = CountingSystem("m", Cadence.MONTHLY)
        val yearly = CountingSystem("y", Cadence.YEARLY)
        val scheduler = SimulationScheduler(listOf(hourly, daily, monthly, yearly))

        // Jan 1 2025 00:00 → Jan 1 2026 00:00 = 365 days.
        val hours = 365L * 24
        val result = scheduler.advance(testWorld(), hours)

        assertEquals(GameTime.of(2026, 1, 1), result.world.time)
        assertEquals(hours.toInt(), hourly.calls)
        assertEquals(365, daily.calls)
        assertEquals(12, monthly.calls)
        assertEquals(1, yearly.calls)
    }

    @Test
    fun weeklyCadenceCountsMondays() {
        val weekly = CountingSystem("w", Cadence.WEEKLY)
        SimulationScheduler(listOf(weekly)).advance(testWorld(), 28L * 24)
        // 28 days from Wed Jan 1 2025 cross 4 Monday boundaries (Jan 6, 13, 20, 27).
        assertEquals(4, weekly.calls)
    }

    @Test
    fun zeroHoursIsNoOp() {
        val world = testWorld()
        val result = SimulationScheduler(emptyList()).advance(world, 0)
        assertEquals(world, result.world)
        assertTrue(result.systemsRun.isEmpty())
    }
}
