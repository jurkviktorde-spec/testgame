package de.deutschland.simulation.engine

import de.deutschland.core.common.Outcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WorldStateCodecTest {
    @Test
    fun roundTrip() {
        val world = testWorld()
        val decoded = WorldStateCodec.decode(WorldStateCodec.encode(world))
        assertEquals(Outcome.Success(world), decoded)
    }

    @Test
    fun garbageIsReportedAsCorrupted() {
        val decoded = WorldStateCodec.decode("{not json".encodeToByteArray())
        assertTrue(decoded is Outcome.Failure)
    }

    @Test
    fun newerSchemaIsRejected() {
        val bytes = WorldStateCodec.encode(testWorld().copy(schemaVersion = 999))
        assertTrue(WorldStateCodec.decode(bytes) is Outcome.Failure)
    }
}
