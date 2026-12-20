package de.deutschland.core.common

import kotlinx.serialization.Serializable

/**
 * Where a value comes from. Every number that is shown to the player as a "fact" about the
 * real world must carry its provenance, so that game-generated values are never presented
 * as real statistics.
 */
@Serializable
enum class Provenance {
    /** Verified value from an official source (e.g. Destatis), imported unchanged. */
    OFFICIAL,

    /** Real-world value from a known source but rounded or not yet verified against the source. */
    APPROXIMATE,

    /** Value produced by the game: a model assumption or a result of the simulation. */
    GAME,
}

@Serializable
data class Sourced<T>(
    val value: T,
    val provenance: Provenance,
    /** Human readable source and reference date, e.g. "Destatis, 31.12.2023". */
    val source: String? = null,
)
