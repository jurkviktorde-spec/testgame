package app.internetsim

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

/** One incident as the simulation planned it. Times are wall clock milliseconds, durations are milliseconds. */
class Track(j: JSONObject) {
    val id: String = j.getString("id")
    val at = j.getLong("at")
    val title: String = j.getString("title")
    val short: String = j.getString("short")
    val text: String = j.getString("text")
    val place: String = j.getString("place")
    val people = j.getDouble("people")
    val devices = j.getDouble("devices")
    val servers = j.getDouble("servers")
    val duty = j.getLong("duty")
    val dutyBy = j.getLong("dutyBy")
    val byMs = j.getLong("byMs")
    val bk = j.getDouble("bk")
    val stages: List<Pair<String, Long>> = j.getJSONArray("stages").let { a -> List(a.length()) { a.getJSONObject(it).getString("n") to a.getJSONObject(it).getLong("ms") } }
    val start = j.getLong("start")
    val by = j.getLong("by")
    val mine = j.getBoolean("mine")
    val lat = j.getDouble("lat")
    val lon = j.getDouble("lon")
    val line: DoubleArray = j.getJSONArray("line").let { a -> DoubleArray(a.length()) { a.getDouble(it) } }
}
class Note(val id: Int, val at: Long, val tracks: List<Track>)
class NotifySet(j: JSONObject) {
    val on = j.optBoolean("on", true)
    val maxPerDay = j.optInt("maxPerDay", 5)
    val quiet = j.optBoolean("quiet", true)
    val quietFrom = j.optInt("quietFrom", 1320)
    val quietTo = j.optInt("quietTo", 480)
    val sound = j.optBoolean("sound", true)
    val vibrate = j.optBoolean("vibrate", true)
}
/** A button pressed in a notification. */
data class Press(val id: String, val at: Long, val act: String)

/** The course of a repair. It must give the same moments as `course` in src/sim/notify.ts. */
data class Course(val start: Long, val by: Long, val back: Long, val end: Long)

enum class Kind { NEW, STAGE, BACK, END }
data class Event(val at: Long, val kind: Kind, val key: String, val tracks: List<Track>, val noteId: Int)

/** Decides what has to be shown and when. Pure logic without Android, so that it can be tested on its own. */
class Plan(j: JSONObject, private val zone: ZoneId = ZoneId.systemDefault()) {
    val planId: String = j.optString("planId")
    val set = NotifySet(j.getJSONObject("set"))
    val tracks: List<Track> = j.getJSONArray("tracks").let { a -> List(a.length()) { Track(a.getJSONObject(it)) } }
    val notes: List<Note> = j.getJSONArray("notes").let { a -> List(a.length()) { n -> a.getJSONObject(n).let { o -> Note(o.getInt("id"), o.getLong("at"), o.getJSONArray("tracks").let { t -> List(t.length()) { tracks[t.getInt(it)] } }) } } }

    fun course(t: Track, presses: List<Press>): Course {
        val duty = t.at + t.duty
        val dutyBy = t.at + t.dutyBy
        val fix = presses.filter { it.id == t.id && it.act == "fix" }.minOfOrNull { it.at }
        val det = presses.filter { it.id == t.id && it.act == "by" }.minOfOrNull { it.at }
        val s = if (t.start > 0) t.start else if (fix != null) min(max(fix, t.at), duty) else duty
        val b = if (t.by > 0) t.by else if (det != null) min(max(det, t.at), dutyBy) else dutyBy
        val end = s + t.stages.sumOf { it.second }
        return Course(s, b, min(b + t.byMs, end), end)
    }
    fun mine(t: Track, presses: List<Press>) = t.mine || presses.any { it.id == t.id }
    fun noteIdOf(t: Track): Int = notes.firstOrNull { n -> n.tracks.any { it.id == t.id } }?.takeIf { it.tracks.size == 1 }?.id ?: (500000 + (t.id.hashCode() and 0xffff))

    fun inQuiet(ms: Long): Boolean {
        if (!set.quiet || set.quietFrom == set.quietTo) return false
        val d = Instant.ofEpochMilli(ms).atZone(zone); val m = d.hour * 60 + d.minute
        return if (set.quietFrom < set.quietTo) m >= set.quietFrom && m < set.quietTo else m >= set.quietFrom || m < set.quietTo
    }
    /** Good news that falls into quiet hours waits until they end. */
    fun afterQuiet(ms: Long): Long {
        if (!inQuiet(ms)) return ms
        val d = Instant.ofEpochMilli(ms).atZone(zone); var e = d.toLocalDate().atTime(set.quietTo / 60, set.quietTo % 60).atZone(zone)
        if (!e.isAfter(d)) e = e.plusDays(1)
        return e.toInstant().toEpochMilli()
    }
    fun day(ms: Long): String = LocalDate.ofInstant(Instant.ofEpochMilli(ms), zone).toString()

    /** All moments that matter, in order. */
    fun events(presses: List<Press>): List<Event> {
        val out = ArrayList<Event>(); if (!set.on) return out
        for (n in notes) out += Event(n.at, Kind.NEW, "n${n.id}:${n.at}", n.tracks, n.id)
        for (t in tracks) {
            if (!mine(t, presses)) continue
            val c = course(t, presses); val id = noteIdOf(t); var x = c.start
            for (k in 0 until t.stages.size - 1) { x += t.stages[k].second; out += Event(x, Kind.STAGE, "s${t.id}:$k", listOf(t), id) }
            if (c.end - c.back > 30 * MIN && t.bk > 0) out += Event(afterQuiet(c.back), Kind.BACK, "b${t.id}", listOf(t), id)
            out += Event(afterQuiet(c.end), Kind.END, "e${t.id}", listOf(t), id)
        }
        return out.sortedBy { it.at }
    }
    fun next(presses: List<Press>, done: Set<String>): Event? = events(presses).firstOrNull { it.key !in done }
    /** The stage at a moment, or null before the start and after the end. */
    fun stage(t: Track, presses: List<Press>, now: Long): String? { val c = course(t, presses); if (now < c.start || now >= c.end) return null; var x = c.start; for (s in t.stages) { x += s.second; if (now < x) return s.first }; return null }

    companion object { const val MIN = 60000L }
}

/** Numbers and durations look exactly like in the game: see src/sim/format.ts. */
object Fmt {
    private const val NB = "\u00a0"
    fun int(v: Double): String = v.roundToLong().toString().reversed().chunked(3).joinToString(NB).reversed()
    private fun f(v: Double, u: String) = (if (v >= 100) v.roundToLong().toString() else fixed(v, 1).replace(",0", "")) + NB + u
    private fun fixed(v: Double, d: Int) = String.format(Locale.ROOT, "%.${d}f", v).replace('.', ',')
    fun big(x: Double): String { val n = x.roundToLong().toDouble(); return when { n < 100000 -> int(n); n < 999500 -> f(n / 1e3, "тыс."); n < 999.5e6 -> f(n / 1e6, "млн"); else -> fixed(n / 1e9, 2) + NB + "млрд" } }
    fun plural(n: Long, one: String, few: String, many: String): String { val a = n % 100; val b = a % 10; return if (a in 11..19) many else if (b == 1L) one else if (b in 2..4) few else many }
    fun duration(ms: Long): String {
        val s = max(0L, (ms / 1000.0).roundToLong()); if (s < 60) return "$s${NB}с"
        val m = s / 60; if (m < 60) return "$m${NB}мин" + (if (m < 10 && s % 60 != 0L) " ${s % 60}${NB}с" else "")
        val h = m / 60; if (h < 24) return "$h${NB}ч" + (if (m % 60 != 0L) " ${m % 60}${NB}мин" else "")
        val d = h / 24; return "$d$NB${plural(d, "день", "дня", "дней")}" + if (h % 24 != 0L) " ${h % 24}${NB}ч" else ""
    }
    private fun step(ms: Long, u: Long): Long = floor(ms.toDouble() / u + 0.5).toLong() * u
    fun roughly(ms: Long): Long = when {
        ms > 172800000L -> step(ms, 86400000L)
        ms > 21600000L -> step(ms, 3600000L)
        ms > 3600000L -> step(ms, 600000L)
        else -> max(60000L, step(ms, 60000L))
    }
    fun counts(l: List<Track>) = "Серверов: ${big(l.sumOf { it.servers })} · Устройств: ${big(l.sumOf { it.devices })} · Людей: ${big(l.sumOf { it.people })}"
}

/** What has been shown already. */
class Shown(j: JSONObject) {
    val done: MutableSet<String> = LinkedHashSet<String>().also { s -> j.optJSONArray("done")?.let { a -> for (i in 0 until a.length()) s += a.getString(i) } }
    val days: MutableMap<String, Int> = HashMap<String, Int>().also { m -> j.optJSONObject("days")?.let { o -> for (k in o.keys()) m[k] = o.getInt(k) } }
    fun json(): JSONObject = JSONObject().put("done", JSONArray(done.toList().takeLast(600))).put("days", JSONObject(days.entries.sortedBy { it.key }.takeLast(7).associate { it.key to it.value }))
}
/** A decision for one alarm: what to put on the screen. */
sealed class Show {
    class Alert(val noteId: Int, val tracks: List<Track>) : Show()
    /** `loud` false: only refresh a notification that is still there. */
    class Update(val noteId: Int, val track: Track, val kind: Kind, val loud: Boolean) : Show()
}
object Decide {
    /** Handles everything that is due. Several missed alerts become one. */
    fun due(p: Plan, presses: List<Press>, shown: Shown, now: Long, visible: Boolean): List<Show> {
        val out = ArrayList<Show>(); val fresh = ArrayList<Track>(); var noteId = 0
        for (e in p.events(presses)) {
            if (e.at > now + 1000) break
            if (!shown.done.add(e.key)) continue
            if (visible) continue
            when (e.kind) {
                Kind.NEW -> { if (p.inQuiet(now)) continue; val l = e.tracks.filter { p.course(it, presses).end > now && !p.mine(it, presses) }; if (l.isNotEmpty()) { fresh += l; noteId = e.noteId } }
                Kind.STAGE -> if (now - e.at < 6 * 60 * Plan.MIN) out += Show.Update(e.noteId, e.tracks[0], Kind.STAGE, false)
                else -> { val day = p.day(now); val loud = (shown.days[day] ?: 0) < p.set.maxPerDay && !p.inQuiet(now); if (loud) shown.days.merge(day, 1, Int::plus); out += Show.Update(e.noteId, e.tracks[0], e.kind, loud) }
            }
        }
        if (fresh.isNotEmpty()) { val day = p.day(now); if ((shown.days[day] ?: 0) < p.set.maxPerDay) { shown.days.merge(day, 1, Int::plus); out += Show.Alert(noteId, fresh.takeLast(6)) } }
        // when the end of a repair and its earlier news are due together, the end is enough
        return out.filterIndexed { i, s -> s !is Show.Update || out.drop(i + 1).none { it is Show.Update && it.track.id == s.track.id } }
    }
}
