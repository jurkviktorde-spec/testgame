package de.deutschland.simulation.world

import de.deutschland.simulation.engine.Cadence
import de.deutschland.simulation.engine.SimulationSystem
import de.deutschland.simulation.engine.TickContext
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.engine.model.WorldState

/** Indicators recorded each month for charts. All values come from the simulation state. */
enum class Indicator(val key: String, val title: String, val read: (MunicipalityState) -> Double) {
    POPULATION("population", "Население", { it.population.total }),
    UNEMPLOYMENT("unemployment", "Безработица", { it.unemploymentRate }),
    JOBS("jobs", "Рабочие места", { it.economy.jobs }),
    WAGE("wage", "Средняя зарплата", { it.economy.averageWage }),
    BUDGET_BALANCE("budget_balance", "Сальдо бюджета (мес.)", { it.budget.lastMonth.balance }),
    DEBT("debt", "Долг", { it.budget.debt }),
    SATISFACTION("satisfaction", "Удовлетворённость", { it.satisfaction }),
    RENT("rent", "Средняя аренда", { it.housing.averageRent }),
    ;

    fun historyKey(municipalityId: String) = "m:$municipalityId:$key"
}

/** Runs last in the monthly order and appends the month's results to the history. */
class HistorySystem : SimulationSystem {
    override val id = "history"
    override val cadence = Cadence.MONTHLY

    override fun update(world: WorldState, context: TickContext): WorldState {
        val monthIndex = context.now.monthIndex - 1 // the month that just ended
        val m = world.playerMunicipality
        var history = world.history
        for (indicator in Indicator.entries) {
            val key = indicator.historyKey(m.id)
            val series = history[key] ?: de.deutschland.simulation.engine.model.IndicatorHistory(monthIndex, emptyList())
            history = history + (key to series.append(monthIndex, indicator.read(m)))
        }
        return world.copy(history = history)
    }
}
