package app.internetsim

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class PlanTest {
    private val fx = JSONObject(javaClass.getResource("/fixture.json")!!.readText())
    private val zone = ZoneId.of("UTC")
    private val plan = Plan(fx.getJSONObject("plan"), zone)
    private val press = Store.parse(fx.getJSONArray("press").toString())
    private fun at(s: String) = LocalDateTime.parse(s).atZone(zone).toInstant().toEpochMilli()

    private fun track(id: String, at: Long, people: Int = 2000000, repair: Long = 6 * H, mine: Boolean = false, fav: String = "") = """{"id":"$id","at":$at,"title":"Обрыв $id","short":"$id","text":"т","place":"п","people":$people,"devices":${people * 2},"servers":1240,"duty":${8 * H},"dutyBy":${2 * H},"byMs":${10 * M},"bk":0.9,"stages":[{"n":"А","ms":${repair / 2}},{"n":"Б","ms":${repair / 2}}],"start":0,"by":0,"mine":$mine,"lat":1,"lon":2,"line":[],"sites":"","fav":[$fav]}"""
    private fun plan(tracks: List<String>, notes: List<Pair<Long, List<Int>>>, set: String = "{\"on\":true,\"maxPerDay\":5,\"quiet\":true,\"quietFrom\":1320,\"quietTo\":480}", hold: String = "", saved: Long = 0) = Plan(JSONObject("""{"planId":"x","savedAt":$saved,"hold":[$hold],"set":$set,"tracks":[${tracks.joinToString(",")}],"notes":[${notes.withIndex().joinToString(",") { (i, n) -> """{"id":${1000 + i},"at":${n.first},"tracks":${n.second}}""" }}]}"""), zone)
    private fun shown() = Shown(JSONObject())

    @Test fun countsTowersOfProvider() { val t = Plan(JSONObject("""{"planId":"x","savedAt":0,"hold":[],"set":{},"notes":[],"tracks":[${track("isp5", 0, 1500).replace("\"servers\":1240", "\"servers\":0,\"towers\":12")}]}"""), zone).tracks[0]; assertEquals("Вышек: 12 · Устройств: 3\u00a0000 · Людей: 1\u00a0500", Fmt.counts(listOf(t))) }
    @Test fun countsPhonesOfMaker() { val t = Plan(JSONObject("""{"planId":"x","savedAt":0,"hold":[],"set":{},"notes":[],"tracks":[${track("fonb1", 0, 1500).replace("\"servers\":1240", "\"servers\":0,\"phones\":1")}]}"""), zone).tracks[0]; assertEquals("Телефонов: 3\u00a0000 · Людей: 1\u00a0500", Fmt.counts(listOf(t))) }
    @Test fun sameCourseAsSimulation() { val a = fx.getJSONArray("courses"); assertTrue(a.length() > 40); for (i in 0 until a.length()) { val o = a.getJSONObject(i); val c = plan.course(plan.tracks.first { it.id == o.getString("id") }, press); assertEquals(o.getLong("start"), c.start); assertEquals(o.getLong("by"), c.by); assertEquals(o.getLong("back"), c.back); assertEquals(o.getLong("end"), c.end) } }
    @Test fun sameNumbers() {
        fx.getJSONArray("nums").let { a -> for (i in 0 until a.length()) assertEquals(a.getJSONArray(i).getString(1), Fmt.big(a.getJSONArray(i).getDouble(0))) }
        fx.getJSONArray("ms").let { a -> for (i in 0 until a.length()) a.getJSONArray(i).let { x -> assertEquals(x.getString(1), Fmt.duration(x.getLong(0))); assertEquals(x.getLong(2), Fmt.roughly(x.getLong(0))) } }
        fx.getJSONArray("counts").let { a -> for (i in 0 until a.length()) assertEquals(a.getString(i), Fmt.counts(listOf(plan.tracks[i]))) }
    }
    @Test fun dailyLimitCountsEverything() {
        val d = at("2026-12-20T09:00:00"); val p = plan(List(8) { track("i$it", d + it * H) }, List(8) { d + it * H to listOf(it) }); val s = shown(); var n = 0
        for (k in 0 until 8) n += Decide.due(p, emptyList(), s, d + k * H, false).size
        assertEquals(5, n); assertEquals(5, s.days["2026-12-20"])
        val next = plan(listOf(track("z", d + 24 * H)), listOf(d + 24 * H to listOf(0))); assertEquals(1, Decide.due(next, emptyList(), s, d + 24 * H, false).size)
    }
    @Test fun quietHours() {
        val p = plan(emptyList(), emptyList()); assertTrue(p.inQuiet(at("2026-12-20T22:00:00"))); assertTrue(p.inQuiet(at("2026-12-20T07:59:00"))); assertTrue(!p.inQuiet(at("2026-12-20T08:00:00"))); assertEquals(at("2026-12-21T08:00:00"), p.afterQuiet(at("2026-12-20T23:10:00"))); assertEquals(at("2026-12-20T08:00:00"), p.afterQuiet(at("2026-12-20T03:00:00")))
        // a phone that was off and starts at night stays silent
        val d = at("2026-12-20T21:30:00"); val q = plan(listOf(track("a", d)), listOf(d to listOf(0))); assertEquals(0, Decide.due(q, emptyList(), shown(), d + H, false).size)
    }
    @Test fun followUpsOnlyForMine() {
        val d = at("2026-12-20T09:00:00"); val p = plan(listOf(track("a", d, repair = 4 * H)), listOf(d to listOf(0)))
        assertEquals(listOf(Kind.NEW), p.events(emptyList()).map { it.kind })
        val pr = listOf(Press("a", d + 5 * M, "fix"), Press("a", d + 6 * M, "by")); assertEquals(listOf(Kind.NEW, Kind.BACK, Kind.STAGE, Kind.END), p.events(pr).map { it.kind })
        assertEquals(d + 16 * M, p.events(pr)[1].at); assertEquals(d + 5 * M + 4 * H, p.events(pr)[3].at)
        assertEquals("А", p.stage(p.tracks[0], pr, d + H)); assertEquals("Б", p.stage(p.tracks[0], pr, d + 3 * H))
    }
    @Test fun nightNewsWaitForMorning() { val d = at("2026-12-20T20:00:00"); val p = plan(listOf(track("a", d, repair = 4 * H)), listOf(d to listOf(0))); val e = p.events(listOf(Press("a", d, "fix"))).last(); assertEquals(Kind.END, e.kind); assertEquals(at("2026-12-21T08:00:00"), e.at) }
    @Test fun openGameShowsNothing() { val d = at("2026-12-20T09:00:00"); val p = plan(listOf(track("a", d)), listOf(d to listOf(0))); val s = shown(); assertEquals(0, Decide.due(p, emptyList(), s, d, true).size); assertEquals(0, Decide.due(p, emptyList(), s, d + M, false).size); assertEquals(0, s.days.size) }
    @Test fun missedAlertsBecomeOne() { val d = at("2026-12-20T09:00:00"); val p = plan(listOf(track("a", d), track("b", d + H), track("old", d - 40 * H)), listOf(d - 40 * H to listOf(2), d to listOf(0), d + H to listOf(1))); val l = Decide.due(p, emptyList(), shown(), d + 2 * H, false); assertEquals(1, l.size); assertEquals(listOf("a", "b"), (l[0] as Show.Alert).tracks.map { it.id }) }
    @Test fun switchedOff() { val d = at("2026-12-20T09:00:00"); assertEquals(null, plan(listOf(track("a", d)), listOf(d to listOf(0)), "{\"on\":false}").next(emptyList(), emptySet())) }
    @Test fun stateSurvivesStorage() { val s = shown(); s.done += "x"; s.days["2026-12-20"] = 3; val r = Shown(JSONObject(s.json().toString())); assertTrue("x" in r.done); assertEquals(3, r.days["2026-12-20"]) }
    private fun fav(a: String, ok: Boolean = false) = """{"a":"$a","n":"$a","s":"не работает","ok":$ok}"""
    @Test fun favouriteSites() {
        val d = at("2026-12-20T09:00:00"); val end = d + 14 * H // the crew on duty starts after 8 h and works 6 h
        val p = plan(listOf(track("a", d, fav = fav("outlook"))), emptyList()); assertEquals(listOf(Kind.FAV, Kind.FAVOK), p.events(emptyList()).map { it.kind }); assertEquals(at("2026-12-21T08:00:00"), p.events(emptyList())[1].at)
        val s = shown(); val l = Decide.due(p, emptyList(), s, d, false); assertEquals(1, l.size); assertTrue(!(l[0] as Show.Site).ok); assertEquals(1, s.days["2026-12-20"])
        val g = Decide.due(p, emptyList(), s, at("2026-12-21T08:00:00"), false); assertTrue((g.single() as Show.Site).ok)
        // with the detour the site comes back at once
        val q = plan(listOf(track("a", d, fav = fav("outlook", true))), emptyList()); assertEquals(d + 2 * H + 10 * M, q.events(emptyList())[1].at); assertTrue(end > d)
    }
    @Test fun favouriteStaysQuietWhileSomethingElseBreaksIt() {
        val d = at("2026-12-20T09:00:00"); val a = track("a", d, repair = 2 * H, fav = fav("outlook", true) + "," + fav("teams", true)); val b = track("b", d + H, repair = 2 * H, fav = fav("outlook"))
        val e = plan(listOf(a, b), emptyList()).events(emptyList()).filter { it.kind == Kind.FAVOK }; assertEquals(listOf("teams"), e[0].fav.map { it.app }); assertEquals(listOf("outlook"), e[1].fav.map { it.app })
        assertEquals(listOf(Kind.FAV, Kind.FAVOK), plan(listOf(track("a", d, fav = fav("outlook") + "," + fav("teams"))), emptyList(), hold = "\"outlook\"").events(emptyList()).onEach { assertEquals(listOf("teams"), it.fav.map { f -> f.app }) }.map { it.kind })
    }
    @Test fun favouriteRespectsNightAndLimit() {
        val n = at("2026-12-20T23:00:00"); val s = shown(); val p = plan(listOf(track("a", n, fav = fav("outlook"))), emptyList()); assertEquals(listOf(Kind.FAVOK), p.events(emptyList()).map { it.kind }); assertEquals(0, Decide.due(p, emptyList(), s, n + 20 * H, false).size)
        val d = at("2026-12-20T09:00:00"); val full = shown(); full.days["2026-12-20"] = 5; assertEquals(0, Decide.due(plan(listOf(track("a", d, fav = fav("outlook"))), emptyList()), emptyList(), full, d, false).size)
        // an outage that the player has seen in the game: only the good news is left
        val seen = plan(listOf(track("a", d, repair = H, fav = fav("outlook", true))), emptyList(), saved = d + M); val l = Decide.due(seen, emptyList(), shown(), d + 3 * H, false); assertTrue((l.single() as Show.Site).ok)
    }
    private fun atk(id: String, at: Long, hurt: Long = 3 * H, rec: Long = 100 * H) = track(id, at).dropLast(1) + ""","atk":{"act":"repel","ms":${30 * M},"hurt":$hurt,"stop":${60 * H},"tail":${10 * M},"inf":[${H},${2 * H}],"rec":$rec,"quick":${5 * M},"over":${at + 9 * H},"end":${at + 120 * H},"level":4}}"""
    @Test fun attackEndsSoonerWhenPressedEarly() {
        val d = at("2026-12-20T09:00:00"); val p = plan(listOf(atk("a", d)), listOf(d to listOf(0))); val t = p.tracks[0]; assertEquals(d + 120 * H, p.course(t, emptyList()).end)
        val early = p.course(t, listOf(Press("a", d + 10 * M, "repel"))); assertEquals(d + 40 * M, early.back); assertEquals(d + 45 * M, early.end)
        val late = p.course(t, listOf(Press("a", d + 4 * H, "repel"))); assertEquals(d + 4 * H + 30 * M, late.back); assertEquals(late.back + 45 * M + 112 * H, late.end)
        assertEquals(listOf(Kind.NEW, Kind.BACK, Kind.END), p.events(listOf(Press("a", d + 4 * H, "repel"))).map { it.kind }); assertEquals("Отбиваем атаку", p.stage(t, listOf(Press("a", d, "repel")), d + M))
    }
    @Test fun turnedClock() {
        val b = 5; var a = Clock.read(null, 1000000, 5000, b); assertEquals(0L, a.skew); a = Clock.read(a, 1000000 + H, 5000 + H, b); assertEquals(0L, a.skew)
        a = Clock.read(a, 1000000 + 30 * H, 5000 + 2 * H, b); assertEquals(28 * H, a.skew); a = Clock.read(a, 1000000 + 3 * H, 5000 + 3 * H, b); assertEquals(0L, a.skew)
        a = Clock.read(a, 1000000 + 9 * H, 60000, b + 1); assertEquals(0L, a.skew); a = Clock.read(a, 1000000 + 4 * H, 60000, b + 2); assertEquals(-5 * H - M, a.skew)
        // small corrections by the network are not cheating
        a = Clock.read(a, a.wall + M + 3000, a.mono + M, b + 2); assertEquals(-5 * H - M, a.skew)
    }
    @Test fun quietHoursFollowTheShownClock() { val p = plan(emptyList(), emptyList()); p.turn = 3 * H; assertTrue(p.inQuiet(at("2026-12-20T19:30:00"))); assertEquals(at("2026-12-21T05:00:00"), p.afterQuiet(at("2026-12-20T19:30:00"))); assertEquals("2026-12-21", p.day(at("2026-12-20T21:30:00"))) }
    @Test fun planCarriesSites() { assertTrue(plan.tracks.any { it.sites.isNotEmpty() }); assertTrue(plan.tracks.any { it.fav.isNotEmpty() }) }
    companion object { const val M = 60000L; const val H = 3600000L }
    @Test fun `одинаковые сбои избранных сайтов собраны в одну фразу`() {
        assertEquals("Outlook, Teams не работают в Германии. Slack медленно открывается", Fmt.together(listOf("Outlook" to "не работает в Германии", "Teams" to "не работает в Германии", "Slack" to "медленно открывается")))
    }
}
