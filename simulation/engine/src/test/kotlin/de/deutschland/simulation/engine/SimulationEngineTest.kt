package de.deutschland.simulation.engine

import de.deutschland.simulation.engine.model.SandboxSettings
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SimulationEngineTest {

    @Test
    fun pausedEngineDoesNotAdvanceButAppliesCommands() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val engine = SimulationEngine(testWorld(), SimulationScheduler(emptyList()), dispatcher)
        engine.start(this)
        engine.submit(UpdateSandboxSettings(SandboxSettings(infiniteMoney = true)))
        advanceTimeBy(5_000)
        runCurrent()
        assertEquals(0L, engine.state.value.time.hoursSinceEpoch)
        assertTrue(engine.state.value.settings.sandbox.infiniteMoney)
        engine.stop()
    }

    @Test
    fun speedScalesGameTime() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val engine = SimulationEngine(testWorld(), SimulationScheduler(emptyList()), dispatcher, msPerGameHourAt1x = 100, frameMs = 50)
        engine.start(this)
        engine.setSpeed(GameSpeed.X10)
        advanceTimeBy(1_000)
        runCurrent()
        // 1 s at 10x with 100 ms per hour = 100 game hours (±1 frame).
        val hours = engine.state.value.time.hoursSinceEpoch
        assertTrue("hours=$hours", hours in 95..100)
        engine.setSpeed(GameSpeed.PAUSED)
        advanceTimeBy(500)
        runCurrent()
        val pausedAt = engine.state.value.time.hoursSinceEpoch
        advanceTimeBy(2_000)
        runCurrent()
        assertEquals(pausedAt, engine.state.value.time.hoursSinceEpoch)
        engine.stop()
    }

    @Test
    fun rejectedCommandEmitsEventAndKeepsState() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val engine = SimulationEngine(testWorld(), SimulationScheduler(emptyList()), dispatcher)
        val before = engine.state.value
        val event = async { engine.events.first() }
        runCurrent()
        engine.submit(SandboxSetPopulation(before.player.municipalityId, 1.0, 1.0, 1.0))
        engine.flushCommands()
        assertTrue(event.await() is EngineEvent.CommandFailed)
        assertEquals(before, engine.state.value)
    }

    @Test
    fun monthEndEventEmitted() = runTest {
        val engine = SimulationEngine(testWorld(), SimulationScheduler(emptyList()), StandardTestDispatcher(testScheduler))
        val event = async { engine.events.first() }
        runCurrent()
        engine.step(31L * 24)
        assertEquals(EngineEvent.MonthEnded(0), event.await())
    }

}
