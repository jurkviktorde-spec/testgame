package de.deutschland.core.common

import java.text.NumberFormat
import java.util.Locale
import kotlin.math.abs

private val GERMAN: Locale = Locale.GERMANY

fun Number.formatInt(): String = NumberFormat.getIntegerInstance(GERMAN).format(this.toLong())

fun Double.formatDecimal(digits: Int = 1): String =
    NumberFormat.getNumberInstance(GERMAN).apply {
        minimumFractionDigits = digits
        maximumFractionDigits = digits
    }.format(this)

fun Double.formatPercent(digits: Int = 1): String = (this * 100).formatDecimal(digits) + " %"

/** Compact euro formatting: 1,2 Mrd. €, 350,0 Mio. €, 12.500 €. */
fun Double.formatEuroCompact(): String {
    val a = abs(this)
    val sign = if (this < 0) "−" else ""
    return when {
        a >= 1e9 -> sign + (a / 1e9).formatDecimal(2) + " Mrd. €"
        a >= 1e6 -> sign + (a / 1e6).formatDecimal(1) + " Mio. €"
        a >= 1e4 -> sign + (a / 1e3).formatDecimal(0) + " Tsd. €"
        else -> sign + a.formatInt() + " €"
    }
}
