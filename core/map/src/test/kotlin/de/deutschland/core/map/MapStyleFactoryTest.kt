package de.deutschland.core.map

import de.deutschland.core.geography.GeoPackManifest
import de.deutschland.core.geography.InstalledPack
import de.deutschland.core.geography.PackStatus
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MapStyleFactoryTest {
    private fun pack(id: String, kind: String) = InstalledPack(
        GeoPackManifest(id, id, 1, 1, kind, "DE-TH", listOf(9.8, 50.2, 12.7, 51.7), 0, 14, "$id.pmtiles", 1, "0".repeat(64), "t", "© OSM"),
        "/data/geo/$id/$id.pmtiles", PackStatus.OK, false,
    )

    @Test
    fun styleHasOneSourcePerPackAndUniqueLayerIds() {
        val style = MapStyleFactory.build(listOf(pack("de-overview", "overview"), pack("de-th", "region")))
        val json = Json.parseToJsonElement(style.json).jsonObject
        val sources = json.getValue("sources").jsonObject
        assertEquals("pmtiles://file:///data/geo/de-th/de-th.pmtiles", sources.getValue("pack-de-th").jsonObject.getValue("url").jsonPrimitive.content)
        assertTrue(sources.containsKey("pack-de-overview"))
        val ids = json.getValue("layers").jsonArray.map { it.jsonObject.getValue("id").jsonPrimitive.content }
        assertEquals(ids.size, ids.toSet().size)
        // Overlay is drawn above all geography.
        assertTrue(ids.indexOf(MapStyleFactory.OVERLAY_CIRCLES) > ids.indexOf("pack-de-th-building"))
    }

    @Test
    fun everyGroupHasLayersAndHighlightLayersStartHidden() {
        val style = MapStyleFactory.build(listOf(pack("de-th", "region")))
        BaseLayerGroup.entries.forEach { g -> assertTrue("no layers for $g", style.groups.values.contains(g)) }
        val json = Json.parseToJsonElement(style.json).jsonObject
        val industrial = json.getValue("layers").jsonArray.first { it.jsonObject.getValue("id").jsonPrimitive.content == "pack-de-th-landuse-industrial" }
        assertEquals("none", industrial.jsonObject.getValue("layout").jsonObject.getValue("visibility").jsonPrimitive.content)
    }

    @Test
    fun noPacksStillProducesAValidStyle() {
        val style = MapStyleFactory.build(emptyList())
        val json = Json.parseToJsonElement(style.json).jsonObject
        assertTrue(json.getValue("layers").jsonArray.isNotEmpty())
    }
}
