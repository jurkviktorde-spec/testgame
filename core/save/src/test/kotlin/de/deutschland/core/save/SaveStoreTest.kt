package de.deutschland.core.save

import de.deutschland.core.common.Outcome
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class SaveStoreTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private fun meta(kind: SaveKind = SaveKind.AUTO, hours: Long = 0) =
        SaveMetadata(campaignId = "c1", kind = kind, gameTimeHours = hours, label = "Köln", savedAtEpochMillis = 1L)

    @Test
    fun roundTripPreservesPayloadAndMetadata() {
        val store = SaveStore(tmp.root)
        val payload = "Welt".repeat(1000).encodeToByteArray()
        store.write(meta(hours = 42), payload)
        val loaded = (store.loadLatestValid("c1") as Outcome.Success).value
        assertArrayEquals(payload, loaded.payload)
        assertEquals(42, loaded.info.metadata.gameTimeHours)
        assertEquals("Köln", loaded.info.metadata.label)
    }

    @Test
    fun autosavesRotateAndNewestWins() {
        val store = SaveStore(tmp.root, autosaveSlots = 3)
        repeat(7) { i -> store.write(meta(hours = i.toLong()), byteArrayOf(i.toByte())) }
        assertEquals(3, store.list("c1").size)
        val loaded = (store.loadLatestValid("c1") as Outcome.Success).value
        assertEquals(6, loaded.info.metadata.gameTimeHours)
        assertEquals(7, loaded.info.metadata.sequence)
    }

    @Test
    fun corruptedNewestSaveFallsBackToPrevious() {
        val store = SaveStore(tmp.root, autosaveSlots = 3)
        store.write(meta(hours = 1), byteArrayOf(1))
        val newest = (store.write(meta(hours = 2), byteArrayOf(2)) as Outcome.Success).value
        // Flip one byte in the middle of the newest file.
        val bytes = newest.file.readBytes()
        bytes[bytes.size / 2] = (bytes[bytes.size / 2].toInt() xor 0xFF).toByte()
        newest.file.writeBytes(bytes)

        val loaded = (store.loadLatestValid("c1") as Outcome.Success).value
        assertEquals(1, loaded.info.metadata.gameTimeHours)
        assertTrue(loaded.skippedCorrupted.isNotEmpty())
    }

    @Test
    fun truncatedFileIsRejected() {
        val store = SaveStore(tmp.root)
        val info = (store.write(meta(), ByteArray(5000) { it.toByte() }) as Outcome.Success).value
        val bytes = info.file.readBytes()
        info.file.writeBytes(bytes.copyOf(bytes.size / 2))
        assertTrue(store.loadLatestValid("c1") is Outcome.Failure)
    }

    @Test
    fun leftoverTempFileDoesNotBreakLoading() {
        val store = SaveStore(tmp.root)
        store.write(meta(hours = 5), byteArrayOf(5))
        File(store.campaignDir("c1"), "auto-2.dsav.tmp").writeBytes(byteArrayOf(1, 2, 3))
        val loaded = (store.loadLatestValid("c1") as Outcome.Success).value
        assertEquals(5, loaded.info.metadata.gameTimeHours)
    }

    @Test
    fun manualAndBackgroundSavesParticipateInOrdering() {
        val store = SaveStore(tmp.root)
        store.write(meta(SaveKind.AUTO, 1), byteArrayOf(1))
        store.write(meta(SaveKind.MANUAL, 2), byteArrayOf(2))
        store.write(meta(SaveKind.BACKGROUND, 3), byteArrayOf(3))
        val loaded = (store.loadLatestValid("c1") as Outcome.Success).value
        assertEquals(SaveKind.BACKGROUND, loaded.info.metadata.kind)
    }

    @Test(expected = IllegalArgumentException::class)
    fun pathTraversalInCampaignIdIsRejected() {
        SaveStore(tmp.root).campaignDir("../evil")
    }
}
