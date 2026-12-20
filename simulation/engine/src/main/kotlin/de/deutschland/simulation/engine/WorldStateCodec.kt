package de.deutschland.simulation.engine

import de.deutschland.core.common.GameError
import de.deutschland.core.common.Outcome
import de.deutschland.simulation.engine.model.WorldState
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Serializes [WorldState] for the save system. The byte format (compression, checksum) is core:save's job. */
object WorldStateCodec {
    private val json = Json {
        ignoreUnknownKeys = true // forward compatibility: older builds can read newer saves' known fields
        encodeDefaults = true
        allowSpecialFloatingPointValues = true
    }

    fun encode(world: WorldState): ByteArray = json.encodeToString(WorldState.serializer(), world).encodeToByteArray()

    fun decode(bytes: ByteArray): Outcome<WorldState> = try {
        val world = json.decodeFromString(WorldState.serializer(), bytes.decodeToString())
        if (world.schemaVersion > WorldState.CURRENT_SCHEMA_VERSION) {
            Outcome.Failure(GameError.Incompatible("Сохранение создано более новой версией игры"))
        } else {
            Outcome.Success(world)
        }
    } catch (e: SerializationException) {
        Outcome.Failure(GameError.Corrupted("Не удалось прочитать состояние мира: ${e.message}"))
    } catch (e: IllegalArgumentException) {
        Outcome.Failure(GameError.Corrupted("Некорректное состояние мира: ${e.message}"))
    }
}
