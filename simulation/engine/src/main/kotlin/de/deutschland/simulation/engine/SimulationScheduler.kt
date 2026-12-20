package de.deutschland.simulation.engine

import de.deutschland.simulation.engine.model.WorldState

/**
 * Advances game time hour by hour and runs each registered system when its cadence boundary is crossed.
 * Systems run in registration order, which defines data dependencies (e.g. population before economy).
 */
class SimulationScheduler(private val systems: List<SimulationSystem>) {

    init {
        require(systems.map { it.id }.toSet().size == systems.size) { "Duplicate system ids" }
    }

    /** Advance by [hours] game hours. Returns the new world and the list of systems that ran. */
    fun advance(world: WorldState, hours: Long): StepResult {
        require(hours >= 0)
        var state = world
        val ran = mutableListOf<String>()
        repeat(hours.toInt()) {
            val previous = state.time
            val next = previous.plusHours(1)
            state = state.copy(time = next)
            for (system in systems) {
                if (system.cadence.isDue(previous, next)) {
                    state = system.update(state, TickContext(previous, next))
                    ran += system.id
                }
            }
        }
        return StepResult(state, ran)
    }

    data class StepResult(val world: WorldState, val systemsRun: List<String>)
}
