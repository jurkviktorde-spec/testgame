package de.deutschland.simulation.economy

import de.deutschland.simulation.engine.Cadence
import de.deutschland.simulation.engine.SimulationSystem
import de.deutschland.simulation.engine.TickContext
import de.deutschland.simulation.engine.model.Difficulty
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.WorldState

/**
 * Jobs and wages.
 *
 * Economic-base model: "basic" jobs (industry, logistics, exporting services) grow with the business
 * climate (trade tax, labour availability); "local" jobs follow residents' purchasing power, so a new
 * factory creates basic jobs → employment → wages → consumption → more local jobs.
 */
class LabourMarketSystem(
    private val params: EconomyParameters = EconomyParameters(),
) : SimulationSystem {
    override val id = "economy.labour"
    override val cadence = Cadence.MONTHLY

    override fun update(world: WorldState, context: TickContext): WorldState {
        val difficulty = world.settings.difficulty.economy
        return world.copy(municipalities = world.municipalities.mapValues { (_, m) -> updateMunicipality(m, difficulty) })
    }

    fun updateMunicipality(m: MunicipalityState, difficulty: Difficulty = Difficulty.NORMAL): MunicipalityState {
        val e = m.economy
        val unemployment = m.unemploymentRate

        var growth = params.baseBasicJobGrowth +
            (params.referenceTradeTax - m.policy.tradeTaxMultiplier) * params.tradeTaxGrowthSensitivity
        if (growth > 0) growth *= difficulty.growthMultiplier
        if (unemployment < params.labourShortageThreshold) {
            growth -= (params.labourShortageThreshold - unemployment) * params.labourShortagePenalty
        }
        val basicJobs = (e.basicJobs * (1.0 + growth)).coerceAtLeast(0.0)

        val target = localJobsTarget(m)
        val localJobs = e.localJobs + (target - e.localJobs) * params.localJobAdjustmentSpeed

        val wageGrowth = params.baseWageGrowth + (params.referenceUnemployment - unemployment) * params.wageTightnessSensitivity
        val wage = e.averageWage * (1.0 + wageGrowth)

        return m.copy(economy = e.copy(basicJobs = basicJobs, localJobs = localJobs.coerceAtLeast(0.0), averageWage = wage))
    }

    /** Local jobs supported by local spending of employed residents and pensioners. */
    fun localJobsTarget(m: MunicipalityState): Double =
        localJobsTarget(m.employed, m.population.seniors, m.economy.averageWage, m.housing.averageRent, params)

    companion object {
        fun localJobsTarget(
            employed: Double,
            seniors: Double,
            wage: Double,
            rent: Double,
            params: EconomyParameters,
        ): Double {
            val disposable = (wage * params.netWageShare - rent).coerceAtLeast(0.0)
            val spending = employed * disposable * params.localSpendingShare +
                seniors * params.seniorMonthlyIncome * params.localSpendingShare
            return spending / params.revenuePerLocalJob
        }
    }
}
