package de.deutschland.core.geography

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class GeoPackTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private fun manifest(id: String, kind: String = "region", region: String? = "DE-TH", maxZoom: Int = 14, version: Int = 1) =
        GeoPackManifest(
            id = id, name = id, version = version, schema = 1, kind = kind, region = region,
            bounds = listOf(9.87, 50.20, 12.65, 51.65), minZoom = 0, maxZoom = maxZoom,
            file = "$id.pmtiles", sizeBytes = 3, sha256 = "0".repeat(64), source = "test", attribution = "© OSM",
        )

    private fun installed(m: GeoPackManifest, status: PackStatus = PackStatus.OK) = InstalledPack(m, "/x/${m.file}", status, false)

    @Test
    fun selectionPrefersMostDetailedHealthyPackPerRegion() {
        val low = installed(manifest("de-th-low", maxZoom = 10))
        val full = installed(manifest("de-th", maxZoom = 14))
        val broken = installed(manifest("de-th-v2", maxZoom = 14, version = 2), PackStatus.CHECKSUM_MISMATCH)
        val overview = installed(manifest("de-overview", kind = "overview", region = "DE", maxZoom = 8))
        val active = PackSelection.activePacks(listOf(low, full, broken, overview))
        assertEquals(listOf("de-overview", "de-th"), active.map { it.manifest.id })
        assertEquals("de-th", PackSelection.detailPackAt(active, 50.98, 11.03)?.manifest?.id) // Erfurt
        assertNull(PackSelection.detailPackAt(active, 52.52, 13.40)) // Berlin: overview only
    }

    @Test
    fun integrityDetectsMissingResizedAndTamperedFiles() {
        val content = "abc".toByteArray()
        val sha = PackIntegrity.sha256(content.inputStream())
        val m = manifest("de-th").copy(sha256 = sha, sizeBytes = content.size.toLong())
        val f = tmp.newFile("de-th.pmtiles")
        assertEquals(PackStatus.SIZE_MISMATCH, PackIntegrity.quickCheck(m, f))
        f.writeBytes(content)
        assertEquals(PackStatus.OK, PackIntegrity.fullCheck(m, f))
        f.writeBytes("abd".toByteArray())
        assertEquals(PackStatus.CHECKSUM_MISMATCH, PackIntegrity.fullCheck(m, f))
        f.delete()
        assertEquals(PackStatus.MISSING_FILE, PackIntegrity.quickCheck(m, f))
    }

    @Test
    fun manifestValidationRejectsUnsafeFileNames() {
        assertTrue(manifest("de-th").validate().isEmpty())
        assertTrue(manifest("de-th").copy(file = "../../evil.pmtiles").validate().isNotEmpty())
        assertTrue(manifest("de-th").copy(schema = 99).validate().isNotEmpty())
    }
}
