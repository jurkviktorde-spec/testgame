package de.deutschland.simulation.engine.model

import de.deutschland.core.common.GameTime
import kotlinx.serialization.Serializable

/**
 * Complete, immutable snapshot of the simulated world.
 *
 * The engine owns the only "current" instance and replaces it after each step; the UI and the
 * save system only ever see immutable snapshots, which makes concurrent reads safe without locks.
 *
 * Geography (coordinates, outlines, street geometry) is intentionally NOT part of this state:
 * it lives in read-only geographic data packs and is referenced by stable ids (AGS codes, OSM ids).
 */
@Serializable
data class WorldState(
    val schemaVersion: Int = CURRENT_SCHEMA_VERSION,
    val time: GameTime = GameTime.START,
    val player: PlayerState,
    val municipalities: Map<String, MunicipalityState>,
    val settings: RuleSettings = RuleSettings(),
    val history: Map<String, IndicatorHistory> = emptyMap(),
) {
    val playerMunicipality: MunicipalityState
        get() = municipalities.getValue(player.municipalityId)

    fun updateMunicipality(id: String, transform: (MunicipalityState) -> MunicipalityState): WorldState =
        copy(municipalities = municipalities + (id to transform(municipalities.getValue(id))))

    companion object {
        const val CURRENT_SCHEMA_VERSION = 1
    }
}

@Serializable
data class PlayerState(
    val name: String,
    val municipalityId: String,
    val office: Office = Office.MAYOR,
)

/**
 * Offices are not levels: each office maps to a jurisdiction, and commands check the jurisdiction
 * (see [de.deutschland.simulation.engine.Command.requiredOffice]).
 */
@Serializable
enum class Office(val displayName: String) {
    MAYOR("Бургомистр"),
    LORD_MAYOR("Обер-бургомистр"),
    MINISTER_PRESIDENT("Министр-президент земли"),
    CHANCELLOR("Федеральный канцлер"),
}

@Serializable
data class MunicipalityState(
    /** Official municipality key (Amtlicher Gemeindeschlüssel). */
    val id: String,
    val name: String,
    val stateCode: String,
    val population: PopulationState,
    val economy: LocalEconomyState,
    val housing: HousingState,
    val policy: MunicipalPolicy = MunicipalPolicy(),
    val budget: BudgetState,
    /** 0..100, aggregated satisfaction of residents (game model). */
    val satisfaction: Double = 60.0,
) {
    val labourForce: Double get() = population.workingAge * economy.participationRate
    /** Frictional unemployment: even with surplus jobs, a share of the labour force is between jobs. */
    val employed: Double get() = minOf(labourForce * (1.0 - FRICTIONAL_UNEMPLOYMENT), economy.jobs)
    /** Jobs that cannot be filled locally. */
    val vacantJobs: Double get() = (economy.jobs - employed).coerceAtLeast(0.0)
    val unemployed: Double get() = (labourForce - employed).coerceAtLeast(0.0)
    val unemploymentRate: Double get() = if (labourForce <= 0.0) 0.0 else unemployed / labourForce
    val housingVacancyRate: Double
        get() = if (housing.dwellings <= 0.0) 0.0 else
            ((housing.dwellings - population.households) / housing.dwellings).coerceAtLeast(0.0)

    companion object {
        const val FRICTIONAL_UNEMPLOYMENT = 0.025
    }
}

/** Aggregated age cohorts: no per-resident objects are ever created. */
@Serializable
data class PopulationState(
    val children: Double,
    val workingAge: Double,
    val seniors: Double,
    val averageHouseholdSize: Double = 1.95,
    /** Net migration during the last simulated month (people). */
    val lastMonthNetMigration: Double = 0.0,
    val lastMonthBirths: Double = 0.0,
    val lastMonthDeaths: Double = 0.0,
) {
    val total: Double get() = children + workingAge + seniors
    val households: Double get() = total / averageHouseholdSize
}

@Serializable
data class LocalEconomyState(
    /** Jobs in sectors that sell outside the city (industry, logistics, ...). */
    val basicJobs: Double,
    /** Jobs that serve local demand (retail, services); follow local purchasing power. */
    val localJobs: Double,
    val participationRate: Double = 0.78,
    /** Average gross monthly wage, EUR. */
    val averageWage: Double,
) {
    val jobs: Double get() = basicJobs + localJobs
}

@Serializable
data class HousingState(
    val dwellings: Double,
    /** Average monthly rent per dwelling, EUR (game model). */
    val averageRent: Double,
)

/** Levers that a mayor controls. Hebesätze follow the German municipal tax system. */
@Serializable
data class MunicipalPolicy(
    /** Gewerbesteuer-Hebesatz in percent (German municipalities: legally at least 200). */
    val tradeTaxMultiplier: Int = 400,
    /** Grundsteuer-B-Hebesatz in percent. */
    val propertyTaxMultiplier: Int = 500,
    /** Spending on municipal services relative to the standard level (0.5..1.5). */
    val serviceLevel: Double = 1.0,
) {
    companion object {
        const val MIN_TRADE_TAX = 200
        const val MAX_TRADE_TAX = 900
        const val MIN_PROPERTY_TAX = 0
        const val MAX_PROPERTY_TAX = 1200
        const val MIN_SERVICE = 0.5
        const val MAX_SERVICE = 1.5
    }
}

@Serializable
data class BudgetState(
    val cash: Double,
    val debt: Double,
    val lastMonth: BudgetReport = BudgetReport(),
)

@Serializable
data class BudgetReport(
    val incomeTaxShare: Double = 0.0,
    val tradeTax: Double = 0.0,
    val propertyTax: Double = 0.0,
    val stateTransfers: Double = 0.0,
    val services: Double = 0.0,
    val socialCosts: Double = 0.0,
    val interest: Double = 0.0,
) {
    val revenue: Double get() = incomeTaxShare + tradeTax + propertyTax + stateTransfers
    val expenses: Double get() = services + socialCosts + interest
    val balance: Double get() = revenue - expenses
}

/** Sandbox switches and difficulty: applied by the simulation systems themselves, not by the UI. */
@Serializable
data class RuleSettings(
    val sandbox: SandboxSettings = SandboxSettings(),
    val difficulty: DifficultySettings = DifficultySettings(),
)

@Serializable
data class SandboxSettings(
    /** Deficits are covered without cash loss or new debt. */
    val infiniteMoney: Boolean = false,
    /** Allows direct editing of population cohorts. */
    val manualPopulation: Boolean = false,
    /** Allows direct editing of jobs and wages. */
    val manualEconomy: Boolean = false,
)

@Serializable
enum class Difficulty(val displayName: String, val costMultiplier: Double, val growthMultiplier: Double) {
    EASY("Лёгкая", 0.85, 1.25),
    NORMAL("Обычная", 1.0, 1.0),
    HARD("Сложная", 1.15, 0.8),
}

/** Each subsystem has its own difficulty; subsystems read only their own field. */
@Serializable
data class DifficultySettings(
    val economy: Difficulty = Difficulty.NORMAL,
    val politics: Difficulty = Difficulty.NORMAL,
    val diplomacy: Difficulty = Difficulty.NORMAL,
    val military: Difficulty = Difficulty.NORMAL,
    val ai: Difficulty = Difficulty.NORMAL,
    val construction: Difficulty = Difficulty.NORMAL,
)

/** Monthly time series used by charts; capped to keep saves small. */
@Serializable
data class IndicatorHistory(
    val startMonthIndex: Int,
    val values: List<Double>,
) {
    fun append(monthIndex: Int, value: Double, cap: Int = MAX_POINTS): IndicatorHistory {
        val appended = if (values.isEmpty()) IndicatorHistory(monthIndex, listOf(value))
        else copy(values = values + value)
        return if (appended.values.size > cap) {
            val drop = appended.values.size - cap
            IndicatorHistory(appended.startMonthIndex + drop, appended.values.drop(drop))
        } else appended
    }

    companion object {
        const val MAX_POINTS = 240
    }
}
