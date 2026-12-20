package de.deutschland.data.reference

import de.deutschland.core.common.Provenance
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ReferenceDataTest {
    private val data = ReferenceDataRepository.parse(
        File("src/main/assets/${ReferenceDataRepository.ASSET_PATH}").readText(),
    )

    @Test
    fun allSixteenStatesPresentAndCovered() {
        assertEquals(16, data.states.size)
        val covered = data.municipalities.map { it.state.code }.toSet()
        assertEquals(data.states.map { it.code }.toSet(), covered)
    }

    @Test
    fun agsKeysAreUniqueEightDigitCodesMatchingTheirState() {
        val stateKey = mapOf(
            "SH" to "01", "HH" to "02", "NI" to "03", "HB" to "04", "NW" to "05", "HE" to "06", "RP" to "07", "BW" to "08",
            "BY" to "09", "SL" to "10", "BE" to "11", "BB" to "12", "MV" to "13", "SN" to "14", "ST" to "15", "TH" to "16",
        )
        assertEquals(data.municipalities.size, data.municipalities.map { it.ags }.toSet().size)
        for (m in data.municipalities) {
            assertTrue(m.ags, m.ags.matches(Regex("\\d{8}")))
            assertEquals("AGS prefix of ${m.name}", stateKey.getValue(m.state.code), m.ags.take(2))
        }
    }

    @Test
    fun realValuesAreNotMarkedAsOfficialUntilVerified() {
        assertTrue(data.municipalities.all { it.population.provenance == Provenance.APPROXIMATE && it.population.source != null })
    }

    @Test
    fun coordinatesInsideGermany() {
        assertTrue(data.municipalities.all { it.latitude in 47.2..55.1 && it.longitude in 5.8..15.1 })
    }
}
