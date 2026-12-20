package de.deutschland.core.save

import kotlinx.serialization.Serializable
import java.io.File

@Serializable
enum class SaveKind { AUTO, MANUAL, BACKGROUND }

/** Small header stored in front of the payload, readable without decoding the world. */
@Serializable
data class SaveMetadata(
    val campaignId: String,
    /** Monotonic per campaign: the highest valid sequence is the most recent save. */
    val sequence: Long = 0,
    val kind: SaveKind,
    val gameTimeHours: Long,
    val label: String,
    val savedAtEpochMillis: Long,
    val payloadFormat: Int = 1,
)

data class SaveInfo(
    val file: File,
    val metadata: SaveMetadata,
)

data class LoadedSave(
    val info: SaveInfo,
    val payload: ByteArray,
    /** Newer save files that failed verification and were skipped. */
    val skippedCorrupted: List<File>,
)
