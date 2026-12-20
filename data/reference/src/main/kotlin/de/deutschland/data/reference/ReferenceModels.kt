package de.deutschland.data.reference

import de.deutschland.core.common.Provenance
import de.deutschland.core.common.Sourced
import kotlinx.serialization.Serializable

/** Raw file format of the bundled reference package (assets/reference/germany_reference.json). */
@Serializable
internal data class ReferenceFile(
    val schemaVersion: Int,
    val populationSource: String,
    val areaSource: String,
    val coordinatesSource: String,
    val industriesSource: String,
    val license: String,
    val states: List<StateRecord>,
    val municipalities: List<MunicipalityRecord>,
)

@Serializable
internal data class StateRecord(val code: String, val name: String, val capital: String)

@Serializable
internal data class MunicipalityRecord(
    val ags: String,
    val name: String,
    val state: String,
    val population: Long,
    val areaKm2: Double,
    val lat: Double,
    val lon: Double,
    val industries: List<String> = emptyList(),
)

data class FederalState(val code: String, val name: String, val capital: String)

/** Real-world reference data about a municipality, each value tagged with its provenance. */
data class MunicipalityReference(
    val ags: String,
    val name: String,
    val state: FederalState,
    val population: Sourced<Long>,
    val areaKm2: Sourced<Double>,
    val latitude: Double,
    val longitude: Double,
    val industries: Sourced<List<String>>,
) {
    val densityPerKm2: Double get() = population.value / areaKm2.value
    val isCapital: Boolean get() = state.capital == name || name.startsWith(state.capital)

    val sizeClass: String
        get() = when {
            population.value >= 1_000_000 -> "Миллионный город"
            population.value >= 100_000 -> "Крупный город (Großstadt)"
            population.value >= 20_000 -> "Средний город (Mittelstadt)"
            else -> "Малый город (Kleinstadt)"
        }
}

data class ReferenceData(
    val states: List<FederalState>,
    val municipalities: List<MunicipalityReference>,
    val license: String,
) {
    private val byAgs = municipalities.associateBy { it.ags }
    fun municipality(ags: String): MunicipalityReference? = byAgs[ags]
}

internal fun ReferenceFile.toDomain(): ReferenceData {
    val statesByCode = states.associate { it.code to FederalState(it.code, it.name, it.capital) }
    val list = municipalities.map { r ->
        val state = requireNotNull(statesByCode[r.state]) { "Unknown state ${r.state} for ${r.name}" }
        MunicipalityReference(
            ags = r.ags,
            name = r.name,
            state = state,
            population = Sourced(r.population, Provenance.APPROXIMATE, populationSource),
            areaKm2 = Sourced(r.areaKm2, Provenance.APPROXIMATE, areaSource),
            latitude = r.lat,
            longitude = r.lon,
            industries = Sourced(r.industries, Provenance.APPROXIMATE, industriesSource),
        )
    }
    return ReferenceData(statesByCode.values.sortedBy { it.name }, list.sortedBy { it.name }, license)
}
