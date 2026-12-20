package de.deutschland.core.map

import de.deutschland.core.geography.GeoPackManifest
import de.deutschland.core.geography.InstalledPack
import de.deutschland.core.geography.PackStatus
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/**
 * Developer tool, not a regular test: with -DstylePreviewDir=<dir> it writes the generated style for
 * the packs in that directory, so it can be rendered in MapLibre GL JS (tools/geodata/preview).
 */
class StylePreviewExport {
    @Test
    fun export() {
        val dir = System.getProperty("stylePreviewDir")?.let(::File)
        assumeTrue(dir != null && dir.isDirectory)
        val json = kotlinx.serialization.json.Json { ignoreUnknownKeys = true }
        val packs = dir!!.listFiles { f -> f.name.endsWith(".manifest.json") }!!.map { f ->
            val m = json.decodeFromString(GeoPackManifest.serializer(), f.readText())
            InstalledPack(m, "/packs/${m.file}", PackStatus.OK, false)
        }
        val style = MapStyleFactory.build(de.deutschland.core.geography.PackSelection.activePacks(packs), glyphsUrl = "/glyphs/{fontstack}/{range}.pbf")
        File(dir, "style.json").writeText(style.json)
    }
}
