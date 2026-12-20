package de.deutschland.simulation.engine

import de.deutschland.core.common.GameTime
import de.deutschland.simulation.engine.model.WorldState

/**
 * A simulation subsystem (economy, population, transport, ...).
 *
 * Systems are pure functions of the world snapshot: they must not keep hidden mutable state and must
 * not touch Android, I/O or the UI. That keeps them deterministic, testable and save-compatible.
 */
interface SimulationSystem {
    val id: String
    val cadence: Cadence

    /** Called once per elapsed period. [context] tells which period ended. */
    fun update(world: WorldState, context: TickContext): WorldState
}

data class TickContext(
    /** Time at the start of the period that just ended. */
    val periodStart: GameTime,
    /** Current time (the boundary that was crossed). */
    val now: GameTime,
)
