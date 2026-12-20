package de.deutschland.simulation.economy

import de.deutschland.simulation.engine.Cadence
import de.deutschland.simulation.engine.SimulationSystem
import de.deutschland.simulation.engine.TickContext
import de.deutschland.simulation.engine.model.BudgetReport
import de.deutschland.simulation.engine.model.Difficulty
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.WorldState

/**
 * Monthly municipal budget (Kommunalhaushalt): revenue from the municipal income-tax share,
 * Gewerbesteuer, Grundsteuer B and state transfers; spending on services, social costs and interest.
 * Deficits are financed with debt (Kassenkredite); surpluses repay debt.
 */
class MunicipalBudgetSystem(
    private val params: EconomyParameters = EconomyParameters(),
) : SimulationSystem {
    override val id = "economy.budget"
    override val cadence = Cadence.MONTHLY

    override fun update(world: WorldState, context: TickContext): WorldState {
        val difficulty = world.settings.difficulty.economy
        val infiniteMoney = world.settings.sandbox.infiniteMoney
        return world.copy(
            municipalities = world.municipalities.mapValues { (id, m) ->
                // Infinite money is a player privilege: AI municipalities keep normal rules.
                updateMunicipality(m, difficulty, infiniteMoney && id == world.player.municipalityId)
            },
        )
    }

    fun report(m: MunicipalityState, difficulty: Difficulty = Difficulty.NORMAL): BudgetReport {
        val pop = m.population.total
        // Personnel and service costs rise with the local wage level.
        val cost = difficulty.costMultiplier * (m.economy.averageWage / params.baseWage)
        return BudgetReport(
            incomeTaxShare = m.employed * m.economy.averageWage * params.effectiveIncomeTaxRate * params.municipalIncomeTaxShare,
            tradeTax = m.economy.basicJobs * params.tradeIncomePerBasicJob * params.tradeTaxBaseRate *
                m.policy.tradeTaxMultiplier / 100.0,
            propertyTax = m.housing.dwellings * params.propertyTaxBasePerDwelling * m.policy.propertyTaxMultiplier / 100.0,
            // Finanzausgleich transfers follow the general price/wage level.
            stateTransfers = pop * params.stateTransfersPerCapita * (m.economy.averageWage / params.baseWage),
            services = pop * params.servicesPerCapita * m.policy.serviceLevel * cost,
            socialCosts = m.unemployed * params.socialCostPerUnemployed * cost,
            interest = m.budget.debt * params.annualInterestRate / 12.0,
        )
    }

    fun updateMunicipality(m: MunicipalityState, difficulty: Difficulty = Difficulty.NORMAL, infiniteMoney: Boolean = false): MunicipalityState {
        val report = report(m, difficulty)
        var cash = m.budget.cash
        var debt = m.budget.debt
        val balance = report.balance
        if (balance >= 0 || !infiniteMoney) cash += balance
        if (cash < 0) {
            debt += -cash
            cash = 0.0
        } else if (debt > 0 && balance > 0) {
            val repayment = minOf(cash, debt * params.monthlyDebtRepaymentShare, balance)
            debt -= repayment
            cash -= repayment
        }
        return m.copy(budget = m.budget.copy(cash = cash, debt = debt, lastMonth = report))
    }
}
