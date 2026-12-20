package de.deutschland.core.geography

import kotlinx.serialization.Serializable

/**
 * Manifest of an offline geographic data pack (written by tools/geodata/build_region_pack.py).
 *
 * A pack is pure geography (OpenStreetMap-derived vector tiles); it never contains game values.
 */
@Serializable
data class GeoPackManifest(
    val id: String,
    val name: String,
    val version: Int,
    val schema: Int,
    /** "overview" = low-zoom national base map, "region" = detailed Bundesland pack. */
    val kind: String,
    val region: String? = null,
    /** [minLon, minLat, maxLon, maxLat] */
    val bounds: List<Double>,
    val minZoom: Int,
    val maxZoom: Int,
    val file: String,
    val sizeBytes: Long,
    val sha256: String,
    val source: String,
    val attribution: String,
    val builtAt: String? = null,
) {
    val isOverview: Boolean get() = kind == "overview"

    fun contains(lat: Double, lon: Double): Boolean =
        bounds.size == 4 && lon in bounds[0]..bounds[2] && lat in bounds[1]..bounds[3]

    fun validate(): List<String> = buildList {
        if (!id.matches(Regex("[a-z0-9-]{2,40}"))) add("Некорректный идентификатор пакета")
        if (schema != SUPPORTED_SCHEMA) add("Схема пакета $schema не поддерживается (нужна $SUPPORTED_SCHEMA)")
        if (bounds.size != 4 || bounds[0] >= bounds[2] || bounds[1] >= bounds[3]) add("Некорректные границы пакета")
        if (minZoom !in 0..maxZoom || maxZoom > 16) add("Некорректный диапазон масштабов")
        if (!file.matches(Regex("[A-Za-z0-9._-]+\\.pmtiles"))) add("Некорректное имя файла тайлов")
        if (!sha256.matches(Regex("[0-9a-f]{64}"))) add("Некорректная контрольная сумма")
    }

    companion object {
        const val SUPPORTED_SCHEMA = 1
    }
}

enum class PackStatus { OK, MISSING_FILE, SIZE_MISMATCH, CHECKSUM_MISMATCH }

data class InstalledPack(
    val manifest: GeoPackManifest,
    val tilesPath: String,
    val status: PackStatus,
    /** Shipped inside the APK (cannot be deleted). */
    val bundled: Boolean,
)

/**
 * Chooses which packs the map uses: every healthy overview pack plus, per region, the pack with the
 * greatest detail (highest max zoom, then newest version). Overviews are drawn first.
 */
object PackSelection {
    fun activePacks(installed: List<InstalledPack>): List<InstalledPack> {
        val healthy = installed.filter { it.status == PackStatus.OK }
        val overviews = healthy.filter { it.manifest.isOverview }
        val regional = healthy.filterNot { it.manifest.isOverview }
            .groupBy { it.manifest.region ?: it.manifest.id }
            .map { (_, packs) -> packs.maxWith(compareBy({ it.manifest.maxZoom }, { it.manifest.version })) }
        return overviews.sortedBy { it.manifest.id } + regional.sortedBy { it.manifest.id }
    }

    /** The best detailed pack covering a point, or null if the place has only overview coverage. */
    fun detailPackAt(active: List<InstalledPack>, lat: Double, lon: Double): InstalledPack? =
        active.filterNot { it.manifest.isOverview }.firstOrNull { it.manifest.contains(lat, lon) }
}
