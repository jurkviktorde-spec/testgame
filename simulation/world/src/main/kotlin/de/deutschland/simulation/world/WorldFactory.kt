package de.deutschland.simulation.world

import de.deutschland.simulation.economy.EconomyParameters
import de.deutschland.simulation.economy.LabourMarketSystem
import de.deutschland.simulation.engine.model.BudgetState
import de.deutschland.simulation.engine.model.HousingState
import de.deutschland.simulation.engine.model.LocalEconomyState
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.PlayerState
import de.deutschland.simulation.engine.model.PopulationState
import de.deutschland.simulation.engine.model.WorldState

/**
 * Builds the initial world from real reference data (population per municipality).
 *
 * Only the total population is real input. Everything else (age split, jobs, wages, housing stock,
 * cash, debt) is initialised from GAME assumptions documented below and is shown in the UI as
 * game values. When detailed official statistics are imported (data-import, stage 3+), they
 * replace these defaults per municipality.
 */
object WorldFactory {
    // Age structure close to the German average (≈ 17 % under 18, ≈ 61 % 18–64, ≈ 22 % 65+): game default.
    private const val SHARE_CHILDREN = 0.17
    private const val SHARE_SENIORS = 0.22
    private const val INITIAL_UNEMPLOYMENT = 0.06
    private const val INITIAL_RENT = 900.0
    private const val INITIAL_VACANCY = 0.03
    private const val HOUSEHOLD_SIZE = 1.95
    private const val CASH_PER_CAPITA = 200.0
    private const val DEBT_PER_CAPITA = 1_500.0

    fun create(
        playerName: String,
        playerMunicipalityId: String,
        seeds: List<MunicipalitySeed>,
        params: EconomyParameters = EconomyParameters(),
    ): WorldState {
        require(seeds.any { it.id == playerMunicipalityId }) { "Unknown start municipality $playerMunicipalityId" }
        val municipalities = seeds.associate { it.id to createMunicipality(it, params) }
        return WorldState(
            player = PlayerState(name = playerName, municipalityId = playerMunicipalityId),
            municipalities = municipalities,
        )
    }

    fun createMunicipality(seed: MunicipalitySeed, params: EconomyParameters = EconomyParameters()): MunicipalityState {
        val total = seed.population
        val children = total * SHARE_CHILDREN
        val seniors = total * SHARE_SENIORS
        val working = total - children - seniors
        val population = PopulationState(children, working, seniors, averageHouseholdSize = HOUSEHOLD_SIZE)

        val participation = 0.78
        val employed = working * participation * (1 - INITIAL_UNEMPLOYMENT)
        val localJobs = LabourMarketSystem.localJobsTarget(employed, seniors, params.baseWage, INITIAL_RENT, params)
            .coerceAtMost(employed * 0.8)
        val basicJobs = employed - localJobs

        return MunicipalityState(
            id = seed.id,
            name = seed.name,
            stateCode = seed.stateCode,
            population = population,
            economy = LocalEconomyState(basicJobs, localJobs, participation, params.baseWage),
            housing = HousingState(dwellings = population.households / (1 - INITIAL_VACANCY), averageRent = INITIAL_RENT),
            budget = BudgetState(cash = total * CASH_PER_CAPITA, debt = total * DEBT_PER_CAPITA),
        )
    }
}
