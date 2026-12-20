package de.deutschland.core.common

import org.junit.Assert.assertEquals
import org.junit.Test

class GameTimeTest {
    @Test
    fun startIsFirstOfJanuary2025() {
        assertEquals("01.01.2025", GameTime.START.formatDate())
        assertEquals(0, GameTime.START.monthIndex)
    }

    @Test
    fun monthIndexChangesAtCalendarBoundary() {
        val lastHourOfJanuary = GameTime.of(2025, 1, 31, 23)
        assertEquals(0, lastHourOfJanuary.monthIndex)
        assertEquals(1, lastHourOfJanuary.plusHours(1).monthIndex)
        assertEquals(13, GameTime.of(2026, 2, 1).monthIndex)
    }

    @Test
    fun ofAndDateTimeRoundTrip() {
        val t = GameTime.of(2028, 2, 29, 13)
        assertEquals(2028, t.year)
        assertEquals(2, t.month)
        assertEquals(29, t.dayOfMonth)
        assertEquals(13, t.hourOfDay)
    }
}
