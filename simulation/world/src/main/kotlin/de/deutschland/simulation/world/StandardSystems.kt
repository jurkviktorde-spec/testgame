package de.deutschland.simulation.world

import de.deutschland.simulation.economy.LabourMarketSystem
import de.deutschland.simulation.economy.MunicipalBudgetSystem
import de.deutschland.simulation.economy.SatisfactionSystem
import de.deutschland.simulation.engine.SimulationScheduler
import de.deutschland.simulation.engine.SimulationSystem
import de.deutschland.simulation.population.DemographySystem
import de.deutschland.simulation.population.HousingMarketSystem

/**
 * Composition root of the simulation: the ordered list of systems.
 * Order matters within one cadence: labour market → budget (uses new employment) →
 * satisfaction → demography (reacts to all of the above) → housing → history.
 */
object StandardSystems {
    fun create(): List<SimulationSystem> = listOf(
        LabourMarketSystem(),
        MunicipalBudgetSystem(),
        SatisfactionSystem(),
        DemographySystem(),
        HousingMarketSystem(),
        HistorySystem(),
    )

    fun scheduler(): SimulationScheduler = SimulationScheduler(create())
}
