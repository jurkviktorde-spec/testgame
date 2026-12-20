package de.deutschland.simulation.population

import de.deutschland.simulation.engine.Cadence
import de.deutschland.simulation.engine.SimulationSystem
import de.deutschland.simulation.engine.TickContext
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.WorldState

/**
 * Aggregated housing market (until the construction system of stage 3 takes over new buildings):
 * rents react to vacancy, and private developers add dwellings when the market is tight and rents
 * are high relative to wages. Game model, not real market data.
 */
class HousingMarketSystem : SimulationSystem {
    override val id = "population.housing"
    override val cadence = Cadence.MONTHLY

    override fun update(world: WorldState, context: TickContext): WorldState {
        val growth = world.settings.difficulty.construction.growthMultiplier
        return world.copy(municipalities = world.municipalities.mapValues { (_, m) -> updateMunicipality(m, growth) })
    }

    fun updateMunicipality(m: MunicipalityState, growthMultiplier: Double = 1.0): MunicipalityState {
        val vacancy = m.housingVacancyRate
        val rent = m.housing.averageRent * (1.0 + (TARGET_VACANCY - vacancy) * RENT_SENSITIVITY)
        val rentToWage = rent / m.economy.averageWage.coerceAtLeast(1.0)
        val developerIncentive = ((TARGET_VACANCY - vacancy) * 0.05 + (rentToWage - 0.25) * 0.004)
            .coerceIn(0.0, MAX_MONTHLY_GROWTH)
        val dwellings = m.housing.dwellings * (1.0 + developerIncentive * growthMultiplier)
        return m.copy(housing = m.housing.copy(dwellings = dwellings, averageRent = rent.coerceAtLeast(200.0)))
    }

    companion object {
        const val TARGET_VACANCY = 0.03
        const val RENT_SENSITIVITY = 0.02
        const val MAX_MONTHLY_GROWTH = 0.002
    }
}
