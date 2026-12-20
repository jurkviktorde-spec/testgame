package de.deutschland.simulation.economy

import de.deutschland.simulation.engine.Cadence
import de.deutschland.simulation.engine.SimulationSystem
import de.deutschland.simulation.engine.TickContext
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.WorldState

/**
 * Residents' satisfaction (0..100) responds to services, jobs, taxes and housing costs, and moves
 * gradually towards its target. It feeds back into migration (population module) and, from stage 6,
 * into elections.
 */
class SatisfactionSystem : SimulationSystem {
    override val id = "society.satisfaction"
    override val cadence = Cadence.MONTHLY

    override fun update(world: WorldState, context: TickContext): WorldState =
        world.copy(municipalities = world.municipalities.mapValues { (_, m) -> updateMunicipality(m) })

    fun target(m: MunicipalityState): Double {
        val rentBurden = m.housing.averageRent / (m.economy.averageWage * 0.65).coerceAtLeast(1.0)
        return (
            60.0 +
                (m.policy.serviceLevel - 1.0) * 35.0 -
                (m.unemploymentRate - 0.06) * 250.0 -
                (m.policy.propertyTaxMultiplier - 500) / 25.0 -
                (rentBurden - 0.35) * 80.0
            ).coerceIn(0.0, 100.0)
    }

    fun updateMunicipality(m: MunicipalityState): MunicipalityState =
        m.copy(satisfaction = m.satisfaction + (target(m) - m.satisfaction) * ADJUSTMENT_SPEED)

    companion object {
        const val ADJUSTMENT_SPEED = 0.15
    }
}
