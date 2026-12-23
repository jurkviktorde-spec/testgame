package app.internetsim

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import org.json.JSONException
import org.json.JSONObject
import kotlin.math.abs

/**
 * The game lives by the clock of the phone, and that clock can be turned by hand. So it is compared with the clock that counts from the
 * start of the phone and cannot be turned. `skew` is everything the clock was turned by. The rules are the same as in src/sim/clock.ts.
 */
data class Anchor(val wall: Long, val mono: Long, val boot: Int, val skew: Long)
object Clock {
    private const val TURN_MS = 5000L
    fun read(a: Anchor?, wall: Long, mono: Long, boot: Int): Anchor {
        if (a == null) return Anchor(wall, mono, boot, 0)
        if (a.boot == boot && mono >= a.mono) { val d = wall - (a.wall + mono - a.mono); return Anchor(wall, mono, boot, if (abs(d) > TURN_MS) a.skew + d else a.skew) }
        val least = a.wall + mono; return Anchor(wall, mono, boot, if (wall < least - TURN_MS) a.skew + wall - least else a.skew)
    }
    /** The time right now and by how much it was turned by hand. Remembered on every call, so that nothing is missed while the game is closed. */
    @Synchronized fun now(c: Context): Anchor {
        val old = try { Store.read(c, "clock")?.let { JSONObject(it) }?.let { Anchor(it.getLong("wall"), it.getLong("mono"), it.getInt("boot"), it.getLong("skew")) } } catch (e: JSONException) { null }
        val a = read(old, System.currentTimeMillis(), SystemClock.elapsedRealtime(), Settings.Global.getInt(c.contentResolver, Settings.Global.BOOT_COUNT, 0))
        Store.write(c, "clock", JSONObject().put("wall", a.wall).put("mono", a.mono).put("boot", a.boot).put("skew", a.skew).toString()); return a
    }
}
