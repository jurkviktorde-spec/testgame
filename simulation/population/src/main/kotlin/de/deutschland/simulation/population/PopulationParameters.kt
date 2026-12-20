package de.deutschland.simulation.population

/**
 * Model parameters of the aggregated demographic model.
 *
 * These are GAME assumptions, roughly calibrated to German orders of magnitude
 * (≈ 8–9 births and ≈ 12 deaths per 1000 inhabitants per year). They are not official statistics.
 */
data class PopulationParameters(
    /** Births per working-age person per year. */
    val birthRatePerWorkingAge: Double = 0.0138,
    val deathRateChildren: Double = 0.0002,
    val deathRateWorkingAge: Double = 0.0020,
    val deathRateSeniors: Double = 0.045,
    /** Cohort widths used for ageing flows: 0–17 and 18–64. */
    val childCohortYears: Double = 18.0,
    val workingCohortYears: Double = 47.0,
    /** Base monthly net migration rate for a fully attractive city (fraction of population). */
    val migrationSensitivity: Double = 0.0015,
    val maxMonthlyMigrationRate: Double = 0.004,
    val referenceUnemployment: Double = 0.06,
    val referenceVacancy: Double = 0.03,
    /** Age structure of migrants. */
    val migrantShareChildren: Double = 0.15,
    val migrantShareWorking: Double = 0.75,
)
