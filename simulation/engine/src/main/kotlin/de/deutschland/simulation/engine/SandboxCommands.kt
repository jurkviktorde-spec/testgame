package de.deutschland.simulation.engine

import de.deutschland.simulation.engine.model.DifficultySettings
import de.deutschland.simulation.engine.model.SandboxSettings
import de.deutschland.simulation.engine.model.WorldState

/** Sandbox switches are part of the world state, so they are saved and applied by the systems. */
data class UpdateSandboxSettings(val sandbox: SandboxSettings) : Command {
    override fun apply(world: WorldState) = world.copy(settings = world.settings.copy(sandbox = sandbox))
}

data class UpdateDifficulty(val difficulty: DifficultySettings) : Command {
    override fun apply(world: WorldState) = world.copy(settings = world.settings.copy(difficulty = difficulty))
}

/** Manual population override; only allowed when the corresponding sandbox switch is on. */
data class SandboxSetPopulation(
    val municipalityId: String,
    val children: Double,
    val workingAge: Double,
    val seniors: Double,
) : Command {
    override fun apply(world: WorldState): WorldState {
        if (!world.settings.sandbox.manualPopulation) throw CommandRejected("Включите «Ручная настройка населения» в песочнице")
        if (children < 0 || workingAge < 0 || seniors < 0) throw CommandRejected("Численность не может быть отрицательной")
        return world.updateMunicipality(municipalityId) {
            it.copy(population = it.population.copy(children = children, workingAge = workingAge, seniors = seniors))
        }
    }
}

/** Manual economy override (jobs, wage); only allowed when the sandbox switch is on. */
data class SandboxSetEconomy(
    val municipalityId: String,
    val basicJobs: Double,
    val localJobs: Double,
    val averageWage: Double,
) : Command {
    override fun apply(world: WorldState): WorldState {
        if (!world.settings.sandbox.manualEconomy) throw CommandRejected("Включите «Ручная настройка экономики» в песочнице")
        if (basicJobs < 0 || localJobs < 0 || averageWage <= 0) throw CommandRejected("Недопустимые значения")
        return world.updateMunicipality(municipalityId) {
            it.copy(economy = it.economy.copy(basicJobs = basicJobs, localJobs = localJobs, averageWage = averageWage))
        }
    }
}
