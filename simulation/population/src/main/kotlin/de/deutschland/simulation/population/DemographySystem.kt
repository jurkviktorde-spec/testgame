package de.deutschland.simulation.population

import de.deutschland.simulation.engine.Cadence
import de.deutschland.simulation.engine.SimulationSystem
import de.deutschland.simulation.engine.TickContext
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.WorldState

/**
 * Monthly cohort model: births, deaths, ageing and migration for every municipality.
 *
 * Migration reacts to other systems' outputs (unemployment from the economy, satisfaction,
 * housing vacancy), which is how the population "responds" to policy without per-person agents.
 */
class DemographySystem(
    private val params: PopulationParameters = PopulationParameters(),
) : SimulationSystem {
    override val id = "population.demography"
    override val cadence = Cadence.MONTHLY

    override fun update(world: WorldState, context: TickContext): WorldState =
        world.copy(municipalities = world.municipalities.mapValues { (_, m) -> updateMunicipality(m) })

    fun updateMunicipality(m: MunicipalityState): MunicipalityState {
        val p = m.population
        val month = 1.0 / 12.0

        val births = p.workingAge * params.birthRatePerWorkingAge * month
        val deathsChildren = p.children * params.deathRateChildren * month
        val deathsWorking = p.workingAge * params.deathRateWorkingAge * month
        val deathsSeniors = p.seniors * params.deathRateSeniors * month
        val childrenToWorking = p.children / params.childCohortYears * month
        val workingToSeniors = p.workingAge / params.workingCohortYears * month

        val netMigration = netMigration(m)
        val migChildren = netMigration * params.migrantShareChildren
        val migWorking = netMigration * params.migrantShareWorking
        val migSeniors = netMigration - migChildren - migWorking

        val newPopulation = p.copy(
            children = (p.children + births - deathsChildren - childrenToWorking + migChildren).coerceAtLeast(0.0),
            workingAge = (p.workingAge + childrenToWorking - deathsWorking - workingToSeniors + migWorking).coerceAtLeast(0.0),
            seniors = (p.seniors + workingToSeniors - deathsSeniors + migSeniors).coerceAtLeast(0.0),
            lastMonthBirths = births,
            lastMonthDeaths = deathsChildren + deathsWorking + deathsSeniors,
            lastMonthNetMigration = netMigration,
        )
        return m.copy(population = newPopulation)
    }

    /** Positive = inflow. Inflow is limited by vacant housing; outflow is not. */
    fun netMigration(m: MunicipalityState): Double {
        val attractiveness =
            (params.referenceUnemployment - m.unemploymentRate) * 4.0 +
                (m.vacantJobs / m.economy.jobs.coerceAtLeast(1.0)) * 4.0 +
                (m.satisfaction - 60.0) / 100.0 +
                (m.housingVacancyRate - params.referenceVacancy) * 3.0
        val rate = (params.migrationSensitivity * attractiveness)
            .coerceIn(-params.maxMonthlyMigrationRate, params.maxMonthlyMigrationRate)
        val raw = m.population.total * rate
        if (raw <= 0) return raw
        val vacantDwellings = (m.housing.dwellings - m.population.households).coerceAtLeast(0.0)
        val housingCapacity = vacantDwellings * m.population.averageHouseholdSize
        return minOf(raw, housingCapacity)
    }
}
