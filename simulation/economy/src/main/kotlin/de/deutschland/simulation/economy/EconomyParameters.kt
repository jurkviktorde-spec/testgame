package de.deutschland.simulation.economy

/**
 * Parameters of the municipal economy model. GAME assumptions loosely calibrated so that a
 * German city of ~100k inhabitants has a municipal budget of the right order of magnitude.
 * They are not official statistics; the stage-4 economy will replace them with sector models.
 */
data class EconomyParameters(
    // Labour market
    val baseBasicJobGrowth: Double = 0.0012,
    /** Growth change per Hebesatz point above/below 400. */
    val tradeTaxGrowthSensitivity: Double = 0.000006,
    val referenceTradeTax: Int = 400,
    /** Below this unemployment rate firms cannot find workers and job growth slows down. */
    val labourShortageThreshold: Double = 0.045,
    val labourShortagePenalty: Double = 0.08,
    val localJobAdjustmentSpeed: Double = 0.10,
    val localSpendingShare: Double = 0.35,
    val revenuePerLocalJob: Double = 2_400.0,
    val seniorMonthlyIncome: Double = 1_300.0,
    val netWageShare: Double = 0.65,
    val baseWageGrowth: Double = 0.0015,
    val wageTightnessSensitivity: Double = 0.004,
    val referenceUnemployment: Double = 0.06,
    /** Wage level at which per-capita cost parameters are expressed; costs are indexed to wages. */
    val baseWage: Double = 3_800.0,

    // Municipal revenue (monthly)
    /** Effective income-tax rate on gross wages and the municipal share (Gemeindeanteil, 15 %). */
    val effectiveIncomeTaxRate: Double = 0.13,
    val municipalIncomeTaxShare: Double = 0.15,
    /** Taxable trade income per basic job and month, EUR, and Steuermesszahl 3.5 %. */
    val tradeIncomePerBasicJob: Double = 1_200.0,
    val tradeTaxBaseRate: Double = 0.035,
    /** Grundsteuer-Messbetrag per dwelling and month, EUR (multiplied by Hebesatz/100). */
    val propertyTaxBasePerDwelling: Double = 5.0,
    val stateTransfersPerCapita: Double = 55.0,

    // Municipal expenses (monthly)
    val servicesPerCapita: Double = 130.0,
    val socialCostPerUnemployed: Double = 600.0,
    val annualInterestRate: Double = 0.03,
    val monthlyDebtRepaymentShare: Double = 0.02,
)
