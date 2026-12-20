package de.deutschland.core.map

/** Switchable groups of base-map layers. All of them show real OSM geography. */
enum class BaseLayerGroup(val title: String) {
    BOUNDARIES("Административные границы"),
    TRANSPORT("Транспорт"),
    LANDUSE("Землепользование"),
    INDUSTRY("Промышленность"),
    ENERGY("Энергетика"),
    BUILDINGS("Здания"),
    LABELS("Подписи"),
}

/** One game object drawn on top of the map (values come from the simulation, not from OSM). */
data class OverlayPoint(
    val id: String,
    val name: String,
    val latitude: Double,
    val longitude: Double,
    /** #RRGGBB */
    val color: String,
    val radius: Float,
    val label: String,
)

/** What the player tapped. */
sealed interface MapSelection {
    data class GameObject(val id: String) : MapSelection
    data class GeoFeature(
        val layer: String,
        val properties: Map<String, String>,
        val latitude: Double,
        val longitude: Double,
    ) : MapSelection
}

data class CameraTarget(val latitude: Double, val longitude: Double, val zoom: Double)
