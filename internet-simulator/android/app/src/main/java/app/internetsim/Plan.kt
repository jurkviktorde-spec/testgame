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
    val towers = j.optDouble("towers", 0.0)
    val phones = j.optInt("phones", 0) == 1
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
    /** The most noticeable sites in one line, for example "Не работают: Outlook, Teams". */
    val sites: String = j.optString("sites")
    val fav: List<Fav> = j.optJSONArray("fav")?.let { a -> List(a.length()) { a.getJSONObject(it).let { o -> Fav(o.getString("a"), o.getString("n"), o.getString("s"), o.getBoolean("ok")) } } } ?: emptyList()
    val atk: Atk? = j.optJSONObject("atk")?.let { Atk(it) }
    val line: DoubleArray = j.getJSONArray("line").let { a -> DoubleArray(a.length()) { a.getDouble(it) } }
}
/** An attack, see AtkTrack in src/sim/notify.ts. Durations count from its beginning, `over` and `end` are moments without a press. */
class Atk(j: JSONObject) {
    val cut = j.getString("act") == "isolate"
    val ms = j.getLong("ms")
    val hurt = j.getLong("hurt")
    val stop = j.getLong("stop")
    val tail = j.getLong("tail")
    val inf: List<Long> = j.getJSONArray("inf").let { a -> List(a.length()) { a.getLong(it) } }
    val rec = j.getLong("rec")
    val quick = j.getLong("quick")
    val over = j.getLong("over")
    val end = j.getLong("end")
    val level = j.getInt("level")
}
/** A favourite site hit by an incident. `ok`: it recovers together with the detour. */
data class Fav(val app: String, val name: String, val state: String, val ok: Boolean)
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

enum class Kind { NEW, STAGE, BACK, END, FAV, FAVOK }
data class Event(val at: Long, val kind: Kind, val key: String, val tracks: List<Track>, val noteId: Int, val fav: List<Fav> = emptyList())

/** Decides what has to be shown and when. Pure logic without Android, so that it can be tested on its own. */
class Plan(j: JSONObject, private val zone: ZoneId = ZoneId.systemDefault()) {
    /** How far the clock was turned by hand when the plan was made. All times of the plan are in the clock of that moment. */
    val skew = j.optLong("skew")
    /** How far the clock was turned since then: only the local time that people see depends on it. */
    var turn = 0L
    val planId: String = j.optString("planId")
    val savedAt = j.optLong("savedAt")
    private val hold: Set<String> = j.optJSONArray("hold")?.let { a -> List(a.length()) { a.getString(it) }.toSet() } ?: emptySet()
    val set = NotifySet(j.getJSONObject("set"))
    val tracks: List<Track> = j.getJSONArray("tracks").let { a -> List(a.length()) { Track(a.getJSONObject(it)) } }
    val notes: List<Note> = j.getJSONArray("notes").let { a -> List(a.length()) { n -> a.getJSONObject(n).let { o -> Note(o.getInt("id"), o.getLong("at"), o.getJSONArray("tracks").let { t -> List(t.length()) { tracks[t.getInt(it)] } }) } } }

    fun course(t: Track, presses: List<Press>): Course {
        val duty = t.at + t.duty; t.atk?.let { return attack(t, it, presses) }
        val dutyBy = t.at + t.dutyBy
        val fix = presses.filter { it.id == t.id && it.act == "fix" }.minOfOrNull { it.at }
        val det = presses.filter { it.id == t.id && it.act == "by" }.minOfOrNull { it.at }
        val s = if (t.start > 0) t.start else if (fix != null) min(max(fix, t.at), duty) else duty
        val b = if (t.by > 0) t.by else if (det != null) min(max(det, t.at), dutyBy) else dutyBy
        val end = s + t.stages.sumOf { it.second }
        return Course(s, b, min(b + t.byMs, end), end)
    }
    private fun attack(t: Track, x: Atk, presses: List<Press>): Course {
        val press = presses.filter { it.id == t.id && it.act != "by" }.minOfOrNull { it.at }?.let { max(it, t.at) } ?: 0; val duty = t.at + t.duty
        if (t.start > 0 || press == 0L || press >= duty) return Course(if (t.start > 0) t.start else duty, x.over, x.over, x.end)
        val p = press - t.at; val out = min(x.stop, p + x.ms); val last = if (x.cut) min(p, out) else out
        val end = if (x.hurt >= 0 && last >= x.hurt) (out + WAIT + x.rec * (1 + x.inf.count { it < last } * 0.06) * (if (x.cut) 0.7 else 1.0)).let { floor(it + 0.5).toLong() } else out + (if (out == x.stop) x.tail else x.quick)
        return Course(press, t.at + out, t.at + out, t.at + end)
    }
    fun mine(t: Track, presses: List<Press>) = t.mine || presses.any { it.id == t.id }
    fun noteIdOf(t: Track): Int = notes.firstOrNull { n -> n.tracks.any { it.id == t.id } }?.takeIf { it.tracks.size == 1 }?.id ?: (500000 + (t.id.hashCode() and 0xffff))

    fun favIdOf(t: Track): Int = 600000 + (t.id.hashCode() and 0xffff)
    private fun okAt(t: Track, f: Fav, presses: List<Press>): Long = course(t, presses).let { if (f.ok) it.back else it.end }

    fun inQuiet(ms: Long): Boolean {
        if (!set.quiet || set.quietFrom == set.quietTo) return false
        val d = Instant.ofEpochMilli(ms + turn).atZone(zone); val m = d.hour * 60 + d.minute
        return if (set.quietFrom < set.quietTo) m >= set.quietFrom && m < set.quietTo else m >= set.quietFrom || m < set.quietTo
    }
    /** Good news that falls into quiet hours waits until they end. */
    fun afterQuiet(ms: Long): Long {
        if (!inQuiet(ms)) return ms
        val d = Instant.ofEpochMilli(ms + turn).atZone(zone); var e = d.toLocalDate().atTime(set.quietTo / 60, set.quietTo % 60).atZone(zone)
        if (!e.isAfter(d)) e = e.plusDays(1)
        return e.toInstant().toEpochMilli() - turn
    }
    fun day(ms: Long): String = LocalDate.ofInstant(Instant.ofEpochMilli(ms + turn), zone).toString()

    /** All moments that matter, in order. */
    fun events(presses: List<Press>): List<Event> {
        val out = ArrayList<Event>(); if (!set.on) return out
        for (n in notes) out += Event(n.at, Kind.NEW, "n${n.id}:${n.at}", n.tracks, n.id)
        for (t in tracks) {
            if (!mine(t, presses)) continue
            val c = course(t, presses); val id = noteIdOf(t); var x = c.start
            if (t.atk == null) for (k in 0 until t.stages.size - 1) { x += t.stages[k].second; out += Event(x, Kind.STAGE, "s${t.id}:$k", listOf(t), id) }
            if (c.end - c.back > 30 * MIN && (t.bk > 0 || t.atk != null)) out += Event(afterQuiet(c.back), Kind.BACK, "b${t.id}", listOf(t), id)
            out += Event(afterQuiet(c.end), Kind.END, "e${t.id}", listOf(t), id)
        }
        for (t in tracks) {
            val l = t.fav.filter { it.app !in hold }; if (l.isEmpty()) continue
            val id = favIdOf(t); if (t.at >= savedAt && !inQuiet(t.at)) out += Event(t.at, Kind.FAV, "f${t.id}", listOf(t), id, l)
            // good news about a site only when nothing else keeps it broken
            for ((at, g) in l.groupBy { okAt(t, it, presses) }) { val free = g.filter { f -> tracks.none { u -> u.id != t.id && u.at <= at && u.fav.any { it.app == f.app && okAt(u, it, presses) > at } } }; if (free.isNotEmpty()) out += Event(afterQuiet(at), Kind.FAVOK, "g${t.id}:$at", listOf(t), id, free) }
        }
        return out.sortedBy { it.at }
    }
    fun next(presses: List<Press>, done: Set<String>): Event? = events(presses).firstOrNull { it.key !in done }
    /** The stage at a moment, or null before the start and after the end. */
    fun stage(t: Track, presses: List<Press>, now: Long): String? { val c = course(t, presses); if (now < c.start || now >= c.end) return null; if (t.atk != null) return if (now < c.back) "Отбиваем атаку" else "Восстанавливаем испорченное"; var x = c.start; for (s in t.stages) { x += s.second; if (now < x) return s.first }; return null }

    companion object { const val MIN = 60000L; private const val WAIT = 45 * MIN }
}

/** Numbers and durations look exactly like in the game: see src/sim/format.ts. */
object Fmt {
    /** Sites in the same state share one sentence: "Outlook, Teams не работают в Германии. Slack медленно открывается". */
    fun together(l: List<Pair<String, String>>) = l.groupBy({ it.second }, { it.first }).entries.joinToString(". ") { (state, names) ->
        names.joinToString(", ") + " " + if (names.size == 1) state else state.replace("работает", "работают").replace("открывается", "открываются")
    }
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
    fun counts(l: List<Track>) = if (l.all { it.phones }) "Телефонов: ${big(l.sumOf { it.devices })} · Людей: ${big(l.sumOf { it.people })}" else listOfNotNull(l.sumOf { it.towers }.let { n -> if (n > 0) "Вышек: ${big(n)}" else null }, l.sumOf { it.servers }.let { n -> if (n > 0 || l.none { it.towers > 0 || it.phones }) "Серверов: ${big(n)}" else null }).joinToString(" · ") + " · Устройств: ${big(l.sumOf { it.devices })} · Людей: ${big(l.sumOf { it.people })}"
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
    /** A favourite site stopped working (`ok` false) or works again. */
    class Site(val noteId: Int, val track: Track, val sites: List<Fav>, val ok: Boolean, val loud: Boolean) : Show()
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
                Kind.FAV -> {
                    val day = p.day(now); val l = e.fav.filter { f -> val c = p.course(e.tracks[0], presses); (if (f.ok) c.back else c.end) > now }
                    if (l.isEmpty() || p.inQuiet(now) || (shown.days[day] ?: 0) >= p.set.maxPerDay) continue
                    shown.days.merge(day, 1, Int::plus); shown.done += "F${e.tracks[0].id}"; out += Show.Site(e.noteId, e.tracks[0], l, false, true)
                }
                Kind.FAVOK -> {
                    if ("F${e.tracks[0].id}" !in shown.done && e.tracks[0].at >= p.savedAt) continue
                    val day = p.day(now); val loud = (shown.days[day] ?: 0) < p.set.maxPerDay && !p.inQuiet(now); if (loud) shown.days.merge(day, 1, Int::plus); out += Show.Site(e.noteId, e.tracks[0], e.fav, true, loud)
                }
                else -> { val day = p.day(now); val loud = (shown.days[day] ?: 0) < p.set.maxPerDay && !p.inQuiet(now); if (loud) shown.days.merge(day, 1, Int::plus); out += Show.Update(e.noteId, e.tracks[0], e.kind, loud) }
            }
        }
        if (fresh.isNotEmpty()) { val day = p.day(now); if ((shown.days[day] ?: 0) < p.set.maxPerDay) { shown.days.merge(day, 1, Int::plus); out += Show.Alert(noteId, fresh.takeLast(6)) } }
        // when the end of a repair and its earlier news are due together, the end is enough
        return out.filterIndexed { i, s -> s !is Show.Update || out.drop(i + 1).none { it is Show.Update && it.track.id == s.track.id } }
    }
}
