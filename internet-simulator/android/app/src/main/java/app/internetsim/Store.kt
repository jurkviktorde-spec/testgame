package app.internetsim

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Files of the game. Every write is atomic: after a crash there is either the old or the new version, never half of one. */
object Store {
    private fun file(c: Context, key: String) = AtomicFile(File(File(c.filesDir, "game").apply { mkdirs() }, key.replace(Regex("[^a-zA-Z0-9_-]"), "_") + ".json"))
    @Synchronized fun read(c: Context, key: String): String? = try { String(file(c, key).readFully(), Charsets.UTF_8) } catch (e: java.io.IOException) { null }
    @Synchronized fun write(c: Context, key: String, v: String) { val f = file(c, key); val o = f.startWrite(); try { o.write(v.toByteArray(Charsets.UTF_8)); f.finishWrite(o) } catch (e: java.io.IOException) { f.failWrite(o); throw e } }
    @Synchronized fun remove(c: Context, key: String) = file(c, key).delete()

    fun plan(c: Context): Plan? = try { read(c, "plan")?.takeIf { it.isNotEmpty() }?.let { Plan(JSONObject(it)) }?.also { it.turn = Clock.now(c).skew - it.skew } } catch (e: org.json.JSONException) { null }
    /** Buttons pressed while the game was closed, in honest time: without what the clock was turned by. */
    fun presses(c: Context): List<Press> = parse(read(c, "actions"))
    fun parse(s: String?): List<Press> = try { JSONArray(s ?: "[]").let { a -> List(a.length()) { i -> a.getJSONObject(i).let { Press(it.getString("id"), it.getLong("at"), it.optString("act", "fix")) } } } } catch (e: org.json.JSONException) { emptyList() }
    /** The same in the time of a plan. */
    fun presses(c: Context, p: Plan) = presses(c).map { it.copy(at = it.at + p.skew) }
    private fun put(c: Context, l: List<Press>) = write(c, "actions", JSONArray(l.map { JSONObject().put("id", it.id).put("at", it.at).put("act", it.act) }).toString())
    @Synchronized fun addPresses(c: Context, l: List<Press>) = put(c, presses(c) + l.filter { n -> presses(c).none { it.id == n.id && it.act == n.act } })
    @Synchronized fun dropPresses(c: Context, done: List<Press>) = put(c, presses(c).filter { p -> done.none { it.id == p.id && it.act == p.act } })
    fun shown(c: Context) = try { Shown(JSONObject(read(c, "shown") ?: "{}")) } catch (e: org.json.JSONException) { Shown(JSONObject()) }
}
