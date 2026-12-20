package de.deutschland.simulation.economy

import de.deutschland.simulation.engine.Command
import de.deutschland.simulation.engine.CommandRejected
import de.deutschland.simulation.engine.model.MunicipalPolicy
import de.deutschland.simulation.engine.model.Office
import de.deutschland.simulation.engine.model.WorldState

/** Sets the municipal tax multipliers (Hebesätze) of the player's municipality. */
data class SetMunicipalTaxes(
    val tradeTaxMultiplier: Int,
    val propertyTaxMultiplier: Int,
) : Command {
    override val requiredOffice = Office.MAYOR

    override fun apply(world: WorldState): WorldState {
        if (tradeTaxMultiplier !in MunicipalPolicy.MIN_TRADE_TAX..MunicipalPolicy.MAX_TRADE_TAX) {
            throw CommandRejected("Hebesatz Gewerbesteuer должен быть от ${MunicipalPolicy.MIN_TRADE_TAX} до ${MunicipalPolicy.MAX_TRADE_TAX} %")
        }
        if (propertyTaxMultiplier !in MunicipalPolicy.MIN_PROPERTY_TAX..MunicipalPolicy.MAX_PROPERTY_TAX) {
            throw CommandRejected("Hebesatz Grundsteuer B должен быть от ${MunicipalPolicy.MIN_PROPERTY_TAX} до ${MunicipalPolicy.MAX_PROPERTY_TAX} %")
        }
        return world.updateMunicipality(world.player.municipalityId) {
            it.copy(policy = it.policy.copy(tradeTaxMultiplier = tradeTaxMultiplier, propertyTaxMultiplier = propertyTaxMultiplier))
        }
    }
}

/** Sets the level of municipal service spending (schools, administration, culture, maintenance). */
data class SetServiceLevel(val level: Double) : Command {
    override val requiredOffice = Office.MAYOR

    override fun apply(world: WorldState): WorldState {
        if (level < MunicipalPolicy.MIN_SERVICE || level > MunicipalPolicy.MAX_SERVICE) {
            throw CommandRejected("Уровень услуг должен быть от 50 до 150 %")
        }
        return world.updateMunicipality(world.player.municipalityId) { it.copy(policy = it.policy.copy(serviceLevel = level)) }
    }
}
