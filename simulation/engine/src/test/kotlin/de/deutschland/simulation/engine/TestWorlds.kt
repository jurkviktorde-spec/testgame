package de.deutschland.simulation.engine

import de.deutschland.simulation.engine.model.BudgetState
import de.deutschland.simulation.engine.model.HousingState
import de.deutschland.simulation.engine.model.LocalEconomyState
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.PlayerState
import de.deutschland.simulation.engine.model.PopulationState
import de.deutschland.simulation.engine.model.WorldState

internal fun testWorld(): WorldState {
    val m = MunicipalityState(
        id = "01001000",
        name = "Testdorf",
        stateCode = "SH",
        population = PopulationState(1700.0, 6100.0, 2200.0),
        economy = LocalEconomyState(basicJobs = 3000.0, localJobs = 1400.0, averageWage = 3800.0),
        housing = HousingState(dwellings = 5300.0, averageRent = 900.0),
        budget = BudgetState(cash = 1_000_000.0, debt = 0.0),
    )
    return WorldState(player = PlayerState("Test", m.id), municipalities = mapOf(m.id to m))
}
