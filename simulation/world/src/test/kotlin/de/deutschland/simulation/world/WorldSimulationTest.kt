package de.deutschland.simulation.world

import de.deutschland.simulation.economy.LabourMarketSystem
import de.deutschland.simulation.economy.MunicipalBudgetSystem
import de.deutschland.simulation.economy.SetMunicipalTaxes
import de.deutschland.simulation.engine.CommandRejected
import de.deutschland.simulation.engine.UpdateSandboxSettings
import de.deutschland.simulation.engine.model.SandboxSettings
import de.deutschland.simulation.engine.model.WorldState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class WorldSimulationTest {

    private val seeds = listOf(
        MunicipalitySeed("A", "Großstadt", "BY", 500_000.0),
        MunicipalitySeed("B", "Kleinstadt", "NI", 20_000.0),
    )

    private fun world(): WorldState = WorldFactory.create("Spieler", "A", seeds)

    private fun runMonths(world: WorldState, months: Int): WorldState {
        var w = world
        val scheduler = StandardSystems.scheduler()
        repeat(months) {
            val start = w.time
            // advance to first hour of next month
            var hours = 0L
            while (start.plusHours(hours).monthIndex == start.monthIndex) hours++
            w = scheduler.advance(w, hours).world
        }
        return w
    }

    @Test
    fun factoryPreservesRealPopulationAndStartsCalibrated() {
        val w = world()
        assertEquals(500_000.0, w.municipalities.getValue("A").population.total, 1e-6)
        val a = w.municipalities.getValue("A")
        assertEquals(0.06, a.unemploymentRate, 1e-9)
        assertTrue(a.housingVacancyRate in 0.02..0.04)
    }

    @Test
    fun twentyYearsStayFiniteAndPlausible() {
        val end = runMonths(world(), 240)
        for (m in end.municipalities.values) {
            val values = listOf(m.population.total, m.economy.jobs, m.economy.averageWage, m.budget.cash, m.budget.debt, m.satisfaction)
            assertTrue("non-finite in ${m.name}: $values", values.all { it.isFinite() })
            assertTrue("population drifted: ${m.population.total}", m.population.total in 0.5 * popOf(m.id)..2.0 * popOf(m.id))
            assertTrue(m.unemploymentRate in 0.0..0.5)
        }
        // History has one point per simulated month.
        assertEquals(240, end.history.getValue(Indicator.POPULATION.historyKey("A")).values.size)
    }

    private fun popOf(id: String) = seeds.first { it.id == id }.population

    @Test
    fun newBasicJobsRaiseLocalJobsAndTaxRevenue() {
        val base = world()
        val boosted = base.updateMunicipality("A") { it.copy(economy = it.economy.copy(basicJobs = it.economy.basicJobs + 20_000)) }
        val a0 = runMonths(base, 12).municipalities.getValue("A")
        val a1 = runMonths(boosted, 12).municipalities.getValue("A")
        assertTrue("local jobs should follow purchasing power", a1.economy.localJobs > a0.economy.localJobs)
        assertTrue("unemployment should fall", a1.unemploymentRate < a0.unemploymentRate)
        assertTrue("income tax share should rise", a1.budget.lastMonth.incomeTaxShare > a0.budget.lastMonth.incomeTaxShare)
        assertTrue("trade tax should rise", a1.budget.lastMonth.tradeTax > a0.budget.lastMonth.tradeTax)
    }

    @Test
    fun higherTradeTaxRaisesRevenueNowButSlowsJobGrowth() {
        val base = world()
        val taxed = SetMunicipalTaxes(600, 500).apply(base)
        val budget = MunicipalBudgetSystem()
        assertTrue(budget.report(taxed.playerMunicipality).tradeTax > budget.report(base.playerMunicipality).tradeTax)
        val labour = LabourMarketSystem()
        assertTrue(
            labour.updateMunicipality(taxed.playerMunicipality).economy.basicJobs <
                labour.updateMunicipality(base.playerMunicipality).economy.basicJobs,
        )
    }

    @Test(expected = CommandRejected::class)
    fun tradeTaxBelowLegalMinimumIsRejected() {
        SetMunicipalTaxes(150, 500).apply(world())
    }

    @Test
    fun infiniteMoneyCoversPlayerDeficitOnly() {
        // Force a deficit with maximum services.
        var w = world().let { de.deutschland.simulation.economy.SetServiceLevel(1.5).apply(it) }
        w = w.updateMunicipality("B") { it.copy(policy = it.policy.copy(serviceLevel = 1.5)) }
        w = UpdateSandboxSettings(SandboxSettings(infiniteMoney = true)).apply(w)
        val before = w
        val after = runMonths(w, 1)
        val a0 = before.municipalities.getValue("A"); val a1 = after.municipalities.getValue("A")
        assertTrue(a1.budget.lastMonth.balance < 0)
        assertTrue("player debt must not grow", a1.budget.debt <= a0.budget.debt + 1e-6)
        assertFalse("player cash must not fall", a1.budget.cash < a0.budget.cash - 1e-6)
        val b0 = before.municipalities.getValue("B"); val b1 = after.municipalities.getValue("B")
        assertTrue(b1.budget.lastMonth.balance < 0)
        assertTrue("AI city pays its own deficit", abs((b0.budget.cash + b0.budget.debt * -1) - (b1.budget.cash - b1.budget.debt)) > 1.0)
    }

    @Test
    fun demographyIsConsistent() {
        val w = runMonths(world(), 1)
        val a = w.municipalities.getValue("A")
        val p = a.population
        val expected = 500_000.0 + p.lastMonthBirths - p.lastMonthDeaths + p.lastMonthNetMigration
        assertEquals(expected, p.total, 1e-3)
    }
}
