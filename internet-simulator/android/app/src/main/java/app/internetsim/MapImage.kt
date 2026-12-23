package app.internetsim

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.Typeface
import android.text.TextPaint
import android.text.TextUtils
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Draws the piece of the globe with the affected zone for a notification, without starting the game. */
object MapImage {
    private const val W = 900
    private const val H = 450
    fun draw(c: Context, l: List<Track>, color: Int, caption: String = ""): Bitmap {
        val out = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888); val cv = Canvas(out); cv.drawColor(0xFF05080B.toInt())
        // the middle of all places on the sphere
        var x = 0.0; var y = 0.0; var z = 0.0; for (t in l) { val a = Math.toRadians(t.lat); val o = Math.toRadians(t.lon); x += cos(a) * cos(o); y += cos(a) * sin(o); z += sin(a) }
        val n = max(1e-6, sqrt(x * x + y * y + z * z)); val la = asin(z / n); val lo = atan2(y, x); val sl = sin(la); val cl = cos(la)
        var far = 0.0; for (t in l) { val a = Math.toRadians(t.lat); val o = Math.toRadians(t.lon) - lo; far = max(far, sqrt(max(0.0, 1 - (sl * sin(a) + cl * cos(a) * cos(o)).let { it * it }))) }
        val span = l[0].line.let { p -> if (p.size < 4) 0.0 else { val a = Math.toRadians(p[0] / 100); val b = Math.toRadians(p[p.size - 2] / 100); val d = Math.toRadians((p[p.size - 1] - p[1]) / 100); min(1.0, sqrt((b - a) * (b - a) + d * d * cos(a) * cos(a))) } }
        val r = (W * 1.15 / max(0.55, max(far * 3.2, span * 1.25))).coerceIn(W * 0.42, W * 1.7)
        fun spot(lat: Double, lon: Double): FloatArray? { val a = Math.toRadians(lat); val o = Math.toRadians(lon) - lo; if (sl * sin(a) + cl * cos(a) * cos(o) < 0.05) return null; return floatArrayOf((W / 2 + r * cos(a) * sin(o)).toFloat(), (H / 2 - r * (cl * sin(a) - sl * cos(a) * cos(o))).toFloat()) }
        try {
            val tex = c.assets.open("public/assets/earth-day.webp").use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = 2 }) }
            if (tex != null) {
                val tw = tex.width; val th = tex.height; val src = IntArray(tw * th); tex.getPixels(src, 0, tw, 0, 0, tw, th); tex.recycle(); val dst = IntArray(W * H) { 0xFF05080B.toInt() }
                for (j in 0 until H) for (i in 0 until W) {
                    val px = (i - W / 2) / r; val py = (H / 2 - j) / r; val q = px * px + py * py; if (q >= 1) { val g = max(0.0, 1 - (sqrt(q) - 1) * 9); if (g > 0) dst[j * W + i] = Color.rgb((5 + 30 * g * g).toInt(), (8 + 95 * g * g).toInt(), (11 + 120 * g * g).toInt()); continue }
                    val pz = sqrt(1 - q); val lat = asin(pz * sl + py * cl); val lon = lo + atan2(px, pz * cl - py * sl); val u = (((lon / (2 * PI) + 0.5) % 1.0 + 1.0) % 1.0 * tw).toInt().coerceIn(0, tw - 1); val v = ((0.5 - lat / PI) * th).toInt().coerceIn(0, th - 1); val s = src[v * tw + u]; val k = 0.38 + 0.42 * pz
                    dst[j * W + i] = Color.rgb(min(255.0, Color.red(s) * k + 4).toInt(), min(255.0, Color.green(s) * k + 10).toInt(), min(255.0, Color.blue(s) * k + 14).toInt())
                }
                out.setPixels(dst, 0, W, 0, 0, W, H)
            }
        } catch (e: java.io.IOException) { /* without the texture the zone is still drawn on a dark background */ }
        val pen = Paint(Paint.ANTI_ALIAS_FLAG)
        for (t in l) {
            if (t.line.size >= 4) { val path = Path(); var on = false; for (k in 0 until t.line.size - 1 step 2) { val p = spot(t.line[k] / 100, t.line[k + 1] / 100); if (p == null) { on = false; continue }; if (on) path.lineTo(p[0], p[1]) else path.moveTo(p[0], p[1]); on = true }; pen.style = Paint.Style.STROKE; pen.strokeCap = Paint.Cap.ROUND; pen.color = color and 0x55FFFFFF; pen.strokeWidth = 14f; cv.drawPath(path, pen); pen.color = color; pen.strokeWidth = 5f; cv.drawPath(path, pen) }
            val p = spot(t.lat, t.lon) ?: continue; val z0 = ((0.035 + sqrt(t.people / 1e6) * 0.016).coerceIn(0.04, 0.32) * r).toFloat().coerceIn(34f, H * 0.46f)
            pen.style = Paint.Style.FILL; pen.shader = RadialGradient(p[0], p[1], z0, intArrayOf(color and 0x99FFFFFF.toInt(), color and 0x44FFFFFF, color and 0x22FFFFFF), null, Shader.TileMode.CLAMP); cv.drawCircle(p[0], p[1], z0, pen); pen.shader = null
            pen.style = Paint.Style.STROKE; pen.color = color; pen.strokeWidth = 4f; cv.drawCircle(p[0], p[1], z0, pen); pen.style = Paint.Style.FILL; pen.color = Color.WHITE; cv.drawCircle(p[0], p[1], 9f, pen); pen.color = color; cv.drawCircle(p[0], p[1], 6f, pen)
        }
        if (caption.isNotEmpty()) {
            pen.style = Paint.Style.FILL; pen.color = 0xE605080B.toInt(); cv.drawRect(0f, H - 78f, W.toFloat(), H.toFloat(), pen); pen.color = color; cv.drawRect(0f, H - 78f, 8f, H.toFloat(), pen)
            pen.color = Color.WHITE; pen.textSize = 38f; pen.typeface = Typeface.DEFAULT_BOLD; while (pen.measureText(caption) > W - 56 && pen.textSize > 28f) pen.textSize -= 1f
            cv.drawText(TextUtils.ellipsize(caption, TextPaint(pen), W - 56f, TextUtils.TruncateAt.END).toString(), 32f, H - 39f - (pen.ascent() + pen.descent()) / 2, pen)
        }
        return out
    }
}
