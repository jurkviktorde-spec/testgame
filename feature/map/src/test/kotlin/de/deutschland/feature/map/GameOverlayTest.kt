package de.deutschland.feature.map

import org.junit.Assert.assertEquals
import org.junit.Test

class GameOverlayTest {
    @Test
    fun colourScaleGoesFromRedOverAmberToGreen() {
        assertEquals("#C62828", GameOverlay.colorFor(0.0))
        assertEquals("#F9A825", GameOverlay.colorFor(0.5))
        assertEquals("#2E7D32", GameOverlay.colorFor(1.0))
    }
}
