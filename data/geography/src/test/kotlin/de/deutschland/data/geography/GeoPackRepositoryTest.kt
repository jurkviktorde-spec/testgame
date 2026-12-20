package de.deutschland.data.geography

import de.deutschland.core.common.Outcome
import de.deutschland.core.geography.GeoPackManifest
import de.deutschland.core.geography.PackIntegrity
import de.deutschland.core.geography.PackStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class GeoPackRepositoryTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private val tiles = ByteArray(10_000) { (it % 251).toByte() }

    private fun manifest(id: String, data: ByteArray = tiles, version: Int = 1, maxZoom: Int = 14) = GeoPackManifest(
        id = id, name = id, version = version, schema = 1, kind = "region", region = "DE-TH",
        bounds = listOf(9.87, 50.20, 12.65, 51.65), minZoom = 0, maxZoom = maxZoom, file = "$id.pmtiles",
        sizeBytes = data.size.toLong(), sha256 = PackIntegrity.sha256(data.inputStream()), source = "test", attribution = "© OSM",
    )

    private fun json(m: GeoPackManifest) = Json.encodeToString(GeoPackManifest.serializer(), m).toByteArray()

    private fun bundledSource(dir: File) = object : BundledPackSource {
        override fun ids() = File(dir, GeoPackRepository.BUNDLED_DIR).list()?.toList().orEmpty()
        override fun open(path: String) = File(dir, path).inputStream()
    }

    private fun archive(m: GeoPackManifest, data: ByteArray): ByteArray = ByteArrayOutputStream().also { bos ->
        ZipOutputStream(bos).use { zip ->
            zip.putNextEntry(ZipEntry("manifest.json")); zip.write(json(m)); zip.closeEntry()
            zip.putNextEntry(ZipEntry(m.file)); zip.write(data); zip.closeEntry()
        }
    }.toByteArray()

    private fun repo(bundledDir: File = tmp.newFolder()) = GeoPackRepository(tmp.newFolder("geo"), bundledSource(bundledDir), Dispatchers.IO)

    @Test
    fun bundledPackIsInstalledAndVerified() = runTest {
        val assets = tmp.newFolder("assets")
        val m = manifest("de-th-low", maxZoom = 10)
        File(assets, "geopacks/de-th-low").apply { mkdirs() }.also {
            File(it, "manifest.json").writeBytes(json(m)); File(it, m.file).writeBytes(tiles)
        }
        val r = repo(assets)
        r.initialize()
        val p = r.packs.value.single()
        assertEquals(PackStatus.OK, p.status)
        assertTrue(p.bundled)
        assertFalse("bundled packs cannot be deleted", r.delete("de-th-low"))
    }

    @Test
    fun importedArchiveBecomesActiveAndSupersedesLowDetail() = runTest {
        val r = repo()
        r.initialize()
        val result = r.importArchive { archive(manifest("de-th"), tiles).inputStream() }
        assertTrue(result is Outcome.Success)
        assertEquals(listOf("de-th"), r.activePacks().map { it.manifest.id })
        assertTrue(r.verifyAll().all { it.status == PackStatus.OK })
        assertTrue(r.delete("de-th"))
        assertTrue(r.packs.value.isEmpty())
    }

    @Test
    fun corruptedArchiveIsRejectedAndLeavesNothingBehind() = runTest {
        val r = repo()
        r.initialize()
        val bad = tiles.copyOf().also { it[5] = 99 }
        val result = r.importArchive { archive(manifest("de-th"), bad).inputStream() }
        assertTrue(result is Outcome.Failure)
        assertTrue(r.packs.value.isEmpty())
    }

    @Test
    fun archiveWithoutManifestIsRejected() = runTest {
        val r = repo()
        val zip = ByteArrayOutputStream().also { bos -> ZipOutputStream(bos).use { it.putNextEntry(ZipEntry("x.pmtiles")); it.write(tiles) } }
        assertTrue(r.importArchive { zip.toByteArray().inputStream() } is Outcome.Failure)
    }
}
