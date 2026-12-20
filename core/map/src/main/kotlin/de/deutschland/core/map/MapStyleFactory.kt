package de.deutschland.core.map

import de.deutschland.core.geography.InstalledPack
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/**
 * Builds the MapLibre style (classic light cartography, close to the familiar OSM look) for the
 * installed offline packs. Pure Kotlin: no Android dependency, unit-tested.
 *
 * Every pack becomes one `pmtiles://file://` vector source; base layers are generated per pack and
 * tagged with their [BaseLayerGroup] so the UI can toggle them. Game overlays are added on top.
 */
object MapStyleFactory {
    const val OVERLAY_SOURCE = "game-overlay"
    const val OVERLAY_CIRCLES = "game-overlay-circles"
    const val OVERLAY_LABELS = "game-overlay-labels"
    const val SELECTION_SOURCE = "selection"
    const val SELECTION_LAYER = "selection-marker"
    const val FONT_REGULAR = "NotoSansRegular"
    const val FONT_MEDIUM = "NotoSansMedium"
    const val FONT_ITALIC = "NotoSansItalic"

    /** Layer id → group, for visibility toggles and for tap selection. */
    data class Style(
        val json: String,
        val groups: Map<String, BaseLayerGroup>,
        /** Tappable layers in priority order → kind of feature ("building", "poi", "road", ...). */
        val selectableLayers: Map<String, String>,
    )

    private object C {
        const val BACKGROUND = "#F2EFE9"
        const val WATER = "#AAD3DF"
        const val FOREST = "#ADD19E"
        const val GRASS = "#CDEBB0"
        const val WETLAND = "#D6E9D2"
        const val RESIDENTIAL = "#E0DFDF"
        const val COMMERCIAL = "#F2DAD9"
        const val INDUSTRIAL = "#EBDBE8"
        const val INDUSTRY_HIGHLIGHT = "#C77DBA"
        const val FARMLAND = "#EEF0D5"
        const val PARK = "#C8FACC"
        const val CEMETERY = "#AACBAF"
        const val MILITARY = "#F3D6D6"
        const val BUILDING = "#D9D0C9"
        const val BUILDING_OUTLINE = "#C4B6AB"
        const val BOUNDARY = "#9E9CAB"
        const val MOTORWAY = "#E892A2"
        const val MOTORWAY_CASING = "#DC2A67"
        const val TRUNK = "#F9B29C"
        const val PRIMARY = "#FCD6A4"
        const val SECONDARY = "#F7FABF"
        const val MINOR = "#FFFFFF"
        const val CASING = "#BBBBBB"
        const val PATH = "#FA8072"
        const val RAIL = "#707070"
        const val LABEL = "#333333"
        const val HALO = "#FFFFFF"
        const val ENERGY = "#E6A100"
    }

    fun build(packs: List<InstalledPack>, glyphsUrl: String = "asset://glyphs/{fontstack}/{range}.pbf"): Style {
        val groups = linkedMapOf<String, BaseLayerGroup>()
        val selectable = linkedMapOf<String, String>()
        val layers = mutableListOf<JsonObject>()
        layers += obj("id" to "background", "type" to "background", "paint" to obj("background-color" to C.BACKGROUND))

        // Draw order across all packs: area fills, then lines, then buildings, then labels.
        fun perPack(block: (src: String) -> List<Pair<JsonObject, BaseLayerGroup?>>) {
            for (p in packs) {
                for ((layer, group) in block(sourceId(p))) {
                    layers += layer
                    val id = (layer["id"] as JsonPrimitive).content
                    if (group != null) groups[id] = group
                }
            }
        }
        perPack { src -> areaLayers(src) }
        perPack { src -> waterLayers(src) }
        perPack { src -> roadLayers(src) }
        perPack { src -> buildingLayers(src) }
        perPack { src -> boundaryLayers(src) }
        perPack { src -> labelLayers(src) }

        for (p in packs) {
            val s = sourceId(p)
            listOf("$s-poi" to "poi", "$s-poi-energy" to "poi", "$s-building" to "building", "$s-rail" to "rail",
                "$s-road-label-target" to "road", "$s-landuse-industrial" to "landuse")
                .filter { (id, _) -> layers.any { (it["id"] as JsonPrimitive).content == id } }
                .forEach { (id, kind) -> selectable[id] = kind }
        }

        // Game overlay (simulation values) above the geography.
        layers += obj(
            "id" to OVERLAY_CIRCLES, "type" to "circle", "source" to OVERLAY_SOURCE,
            "paint" to obj(
                "circle-color" to arr("get", "color"),
                "circle-radius" to arr("get", "radius"),
                "circle-opacity" to 0.75,
                "circle-stroke-color" to "#FFFFFF",
                "circle-stroke-width" to 1.5,
            ),
        )
        layers += obj(
            "id" to OVERLAY_LABELS, "type" to "symbol", "source" to OVERLAY_SOURCE, "minzoom" to 6,
            "layout" to obj(
                "text-field" to arr("get", "label"),
                "text-font" to arr(FONT_MEDIUM),
                "text-size" to 11,
                "text-offset" to arr(0, 1.6),
                "text-optional" to true,
            ),
            "paint" to obj("text-color" to C.LABEL, "text-halo-color" to C.HALO, "text-halo-width" to 1.5),
        )
        layers += obj(
            "id" to SELECTION_LAYER, "type" to "circle", "source" to SELECTION_SOURCE,
            "paint" to obj("circle-radius" to 9, "circle-color" to "rgba(0,0,0,0)", "circle-stroke-color" to "#2B4C7E", "circle-stroke-width" to 3),
        )

        val style = buildJsonObject {
            put("version", 8)
            put("name", "Deutschland Light")
            put("glyphs", glyphsUrl)
            putJsonObject("sources") {
                for (p in packs) {
                    putJsonObject(sourceId(p)) {
                        put("type", "vector")
                        put("url", "pmtiles://file://${p.tilesPath}")
                        put("attribution", p.manifest.attribution)
                    }
                }
                putJsonObject(OVERLAY_SOURCE) { put("type", "geojson"); put("data", emptyCollection()) }
                putJsonObject(SELECTION_SOURCE) { put("type", "geojson"); put("data", emptyCollection()) }
            }
            putJsonArray("layers") { layers.forEach { add(it) } }
        }
        return Style(style.toString(), groups, selectable)
    }

    fun sourceId(p: InstalledPack) = "pack-${p.manifest.id}"

    private fun emptyCollection() = buildJsonObject { put("type", "FeatureCollection"); putJsonArray("features") {} }

    // ------------------------------------------------------------------ layer groups

    private fun areaLayers(src: String): List<Pair<JsonObject, BaseLayerGroup?>> = listOf(
        fill("$src-landcover-forest", src, "landcover", inList("class", "forest", "tree"), C.FOREST) to BaseLayerGroup.LANDUSE,
        fill("$src-landcover-grass", src, "landcover", inList("class", "grass", "shrub"), C.GRASS) to BaseLayerGroup.LANDUSE,
        fill("$src-landcover-wetland", src, "landcover", inList("class", "wetland"), C.WETLAND) to BaseLayerGroup.LANDUSE,
        fill("$src-landuse-farmland", src, "landuse", inList("class", "farmland", "farmyard", "meadow", "orchard", "vineyard", "allotments"), C.FARMLAND) to BaseLayerGroup.LANDUSE,
        fill("$src-landuse-residential", src, "landuse", inList("class", "residential"), C.RESIDENTIAL) to BaseLayerGroup.LANDUSE,
        fill("$src-landuse-commercial", src, "landuse", inList("class", "commercial", "retail"), C.COMMERCIAL) to BaseLayerGroup.LANDUSE,
        fill("$src-landuse-park", src, "landuse", inList("class", "park", "recreation_ground", "garden", "playground", "pitch", "golf_course"), C.PARK) to BaseLayerGroup.LANDUSE,
        fill("$src-landuse-cemetery", src, "landuse", inList("class", "cemetery", "grave_yard"), C.CEMETERY) to BaseLayerGroup.LANDUSE,
        fill("$src-landuse-military", src, "landuse", inList("class", "military"), C.MILITARY) to BaseLayerGroup.LANDUSE,
        fill("$src-landuse-industrial-base", src, "landuse", inList("class", "industrial", "quarry", "landfill", "railway"), C.INDUSTRIAL) to BaseLayerGroup.LANDUSE,
        // Highlight layer for the "industry" game layer (hidden by default).
        fill("$src-landuse-industrial", src, "landuse", inList("class", "industrial", "quarry", "landfill"), C.INDUSTRY_HIGHLIGHT, opacity = 0.55, visible = false) to BaseLayerGroup.INDUSTRY,
    )

    private fun waterLayers(src: String): List<Pair<JsonObject, BaseLayerGroup?>> = listOf(
        fill("$src-water", src, "water", null, C.WATER) to null,
        line("$src-waterway-river", src, "waterway", inList("class", "river", "canal"), C.WATER,
            width = interpolate(8 to 1.0, 12 to 3.0, 15 to 8.0)) to null,
        line("$src-waterway-stream", src, "waterway", notInList("class", "river", "canal"), C.WATER,
            width = interpolate(12 to 0.5, 15 to 2.0), minzoom = 12) to null,
    )

    private fun roadLayers(src: String): List<Pair<JsonObject, BaseLayerGroup?>> {
        val minor = arrayOf("residential", "unclassified", "living_street", "service", "pedestrian", "track")
        val paths = arrayOf("footway", "cycleway", "path", "steps", "bridleway")
        val g = BaseLayerGroup.TRANSPORT
        return listOf(
            line("$src-road-minor-casing", src, "transportation", all(eq("kind", "road"), inList("class", *minor)), C.CASING,
                width = interpolate(12 to 0.8, 14 to 4.0, 16 to 12.0), minzoom = 12) to g,
            line("$src-road-major-casing", src, "transportation", all(eq("kind", "road"), inList("class", "secondary", "tertiary", "primary", "trunk")), C.CASING,
                width = interpolate(8 to 1.0, 12 to 4.0, 16 to 18.0)) to g,
            line("$src-road-motorway-casing", src, "transportation", all(eq("kind", "road"), inList("class", "motorway")), C.MOTORWAY_CASING,
                width = interpolate(5 to 1.0, 10 to 4.0, 16 to 20.0)) to g,
            line("$src-road-path", src, "transportation", all(eq("kind", "road"), inList("class", *paths)), C.PATH,
                width = interpolate(14 to 0.8, 17 to 2.0), minzoom = 14, dash = listOf(2.0, 2.0)) to g,
            line("$src-road-minor", src, "transportation", all(eq("kind", "road"), inList("class", *minor)), C.MINOR,
                width = interpolate(12 to 0.5, 14 to 3.0, 16 to 10.0), minzoom = 12) to g,
            line("$src-road-tertiary", src, "transportation", all(eq("kind", "road"), inList("class", "tertiary")), C.MINOR,
                width = interpolate(10 to 0.8, 14 to 4.5, 16 to 14.0)) to g,
            line("$src-road-secondary", src, "transportation", all(eq("kind", "road"), inList("class", "secondary")), C.SECONDARY,
                width = interpolate(9 to 1.0, 14 to 5.0, 16 to 15.0)) to g,
            line("$src-road-primary", src, "transportation", all(eq("kind", "road"), inList("class", "primary")), C.PRIMARY,
                width = interpolate(8 to 1.0, 14 to 6.0, 16 to 16.0)) to g,
            line("$src-road-trunk", src, "transportation", all(eq("kind", "road"), inList("class", "trunk")), C.TRUNK,
                width = interpolate(6 to 1.0, 14 to 6.5, 16 to 17.0)) to g,
            line("$src-road-motorway", src, "transportation", all(eq("kind", "road"), inList("class", "motorway")), C.MOTORWAY,
                width = interpolate(5 to 0.8, 10 to 3.0, 16 to 17.0)) to g,
            line("$src-rail", src, "transportation", all(eq("kind", "rail"), inList("class", "standard_gauge", "rail", "narrow_gauge")), C.RAIL,
                width = interpolate(8 to 0.6, 14 to 2.0, 16 to 3.0)) to g,
            line("$src-tram", src, "transportation", all(eq("kind", "rail"), notInList("class", "standard_gauge", "rail", "narrow_gauge")), "#9A9A9A",
                width = interpolate(12 to 0.5, 16 to 1.5), minzoom = 12) to g,
            // Invisible wide line used only to make roads easy to tap.
            line("$src-road-label-target", src, "transportation", eq("kind", "road"), "#000000",
                width = interpolate(12 to 6.0, 16 to 20.0), minzoom = 12, opacity = 0.0) to g,
        )
    }

    private fun buildingLayers(src: String): List<Pair<JsonObject, BaseLayerGroup?>> = listOf(
        obj(
            "id" to "$src-building", "type" to "fill", "source" to src, "source-layer" to "building", "minzoom" to 14,
            "paint" to obj("fill-color" to C.BUILDING, "fill-outline-color" to C.BUILDING_OUTLINE),
        ) to BaseLayerGroup.BUILDINGS,
    )

    private fun boundaryLayers(src: String): List<Pair<JsonObject, BaseLayerGroup?>> = listOf(
        line("$src-boundary-county", src, "boundary", inList("kind", "county", "macrocounty", "localadmin", "locality"), C.BOUNDARY,
            width = interpolate(7 to 0.6, 12 to 1.5), minzoom = 7, dash = listOf(3.0, 2.0)) to BaseLayerGroup.BOUNDARIES,
        line("$src-boundary-region", src, "boundary", inList("kind", "region", "country"), C.BOUNDARY,
            width = interpolate(3 to 1.0, 10 to 3.0), dash = listOf(4.0, 1.5, 1.0, 1.5)) to BaseLayerGroup.BOUNDARIES,
    )

    private fun labelLayers(src: String): List<Pair<JsonObject, BaseLayerGroup?>> = listOf(
        obj(
            // Stations and airports from zoom 10; stops and platforms only when zoomed in close.
            "id" to "$src-poi", "type" to "circle", "source" to src, "source-layer" to "poi", "minzoom" to 10,
            "filter" to all(
                inList("subtype", "transit", "airport"),
                arr("any", inList("class", "railway_station", "station", "halt", "aerodrome", "airport"), arr(">=", arr("zoom"), 16)),
            ),
            "paint" to obj("circle-radius" to interpolate(10 to 2.0, 15 to 5.0), "circle-color" to "#3B6FB6",
                "circle-stroke-color" to "#FFFFFF", "circle-stroke-width" to 1.0),
        ) to BaseLayerGroup.TRANSPORT,
        obj(
            "id" to "$src-poi-energy", "type" to "circle", "source" to src, "source-layer" to "poi", "minzoom" to 8,
            "filter" to inList("subtype", "power"),
            "layout" to obj("visibility" to "none"),
            "paint" to obj("circle-radius" to interpolate(8 to 3.0, 15 to 7.0), "circle-color" to C.ENERGY,
                "circle-stroke-color" to "#FFFFFF", "circle-stroke-width" to 1.0),
        ) to BaseLayerGroup.ENERGY,
        obj(
            "id" to "$src-road-label", "type" to "symbol", "source" to src, "source-layer" to "transportation", "minzoom" to 13,
            "filter" to all(eq("kind", "road"), arr("has", "name")),
            "layout" to obj("symbol-placement" to "line", "text-field" to arr("get", "name"), "text-font" to arr(FONT_REGULAR),
                "text-size" to 11),
            "paint" to obj("text-color" to C.LABEL, "text-halo-color" to C.HALO, "text-halo-width" to 1.5),
        ) to BaseLayerGroup.LABELS,
        obj(
            "id" to "$src-water-label", "type" to "symbol", "source" to src, "source-layer" to "waterway", "minzoom" to 12,
            "filter" to arr("has", "name"),
            "layout" to obj("symbol-placement" to "line", "text-field" to arr("get", "name"), "text-font" to arr(FONT_ITALIC), "text-size" to 11),
            "paint" to obj("text-color" to "#4A7FA0", "text-halo-color" to C.HALO, "text-halo-width" to 1.0),
        ) to BaseLayerGroup.LABELS,
        obj(
            "id" to "$src-place-label", "type" to "symbol", "source" to src, "source-layer" to "place",
            "filter" to notInList("class", "county"),
            "layout" to obj(
                "text-field" to arr("get", "name"),
                "text-font" to arr(FONT_MEDIUM),
                "text-size" to arr("match", arr("get", "class"), "city", 15, "town", 13, 11),
                "symbol-sort-key" to arr("-", arr("get", "population")),
            ),
            "paint" to obj("text-color" to C.LABEL, "text-halo-color" to C.HALO, "text-halo-width" to 1.5),
        ) to BaseLayerGroup.LABELS,
    )

    // ------------------------------------------------------------------ helpers

    private fun fill(id: String, src: String, layer: String, filter: JsonElement?, color: String, opacity: Double = 1.0, visible: Boolean = true) =
        obj(
            "id" to id, "type" to "fill", "source" to src, "source-layer" to layer,
            "filter" to filter,
            "layout" to obj("visibility" to if (visible) "visible" else "none"),
            "paint" to obj("fill-color" to color, "fill-opacity" to opacity, "fill-antialias" to false),
        )

    private fun line(
        id: String, src: String, layer: String, filter: JsonElement?, color: String, width: JsonElement,
        minzoom: Int? = null, dash: List<Double>? = null, opacity: Double = 1.0,
    ) = obj(
        "id" to id, "type" to "line", "source" to src, "source-layer" to layer,
        "minzoom" to minzoom,
        "filter" to filter,
        "layout" to obj("line-cap" to "round", "line-join" to "round"),
        "paint" to obj("line-color" to color, "line-width" to width, "line-opacity" to opacity,
            "line-dasharray" to dash?.let { d -> JsonArray(d.map { JsonPrimitive(it) }) }),
    )

    private fun interpolate(vararg stops: Pair<Int, Double>): JsonElement = buildJsonArray {
        add("interpolate"); add(arr("exponential", 1.4)); add(arr("zoom"))
        stops.forEach { (z, v) -> add(z); add(v) }
    }

    private fun eq(key: String, value: String) = arr("==", arr("get", key), value)
    private fun inList(key: String, vararg values: String) = arr("in", arr("get", key), arr("literal", JsonArray(values.map { JsonPrimitive(it) })))
    private fun notInList(key: String, vararg values: String) = arr("!", inList(key, *values))
    private fun all(vararg e: JsonElement) = arr("all", *e)

    internal fun arr(vararg items: Any?): JsonArray = JsonArray(items.map { toJson(it) })
    internal fun obj(vararg pairs: Pair<String, Any?>): JsonObject =
        JsonObject(pairs.filter { it.second != null }.associate { it.first to toJson(it.second) })

    private fun toJson(v: Any?): JsonElement = when (v) {
        null -> kotlinx.serialization.json.JsonNull
        is JsonElement -> v
        is String -> JsonPrimitive(v)
        is Number -> JsonPrimitive(v)
        is Boolean -> JsonPrimitive(v)
        else -> error("Unsupported ${v::class}")
    }

    private fun kotlinx.serialization.json.JsonArrayBuilder.add(v: Any) { add(toJson(v)) }
}
