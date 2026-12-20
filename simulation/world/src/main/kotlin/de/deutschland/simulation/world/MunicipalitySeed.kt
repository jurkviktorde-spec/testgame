package de.deutschland.simulation.world

/** Minimal real-world input needed to initialise a municipality in the simulation. */
data class MunicipalitySeed(
    val id: String,
    val name: String,
    val stateCode: String,
    val population: Double,
)
