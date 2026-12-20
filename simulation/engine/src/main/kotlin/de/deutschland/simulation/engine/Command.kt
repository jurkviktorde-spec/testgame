package de.deutschland.simulation.engine

import de.deutschland.simulation.engine.model.Office
import de.deutschland.simulation.engine.model.WorldState

/**
 * A player (or AI) decision. Commands are queued and applied on the simulation thread between
 * steps, so the UI never mutates the world directly and game rules live in one place.
 */
interface Command {
    /** Minimal office needed; null = no restriction (e.g. sandbox switches). */
    val requiredOffice: Office? get() = null

    /** Returns the new world, or throws [CommandRejected] with a player-readable reason. */
    fun apply(world: WorldState): WorldState
}

class CommandRejected(message: String) : Exception(message)
