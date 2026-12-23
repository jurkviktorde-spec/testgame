package app.internetsim

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.util.Base64
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** The bridge between the game and Android: saves, notification plan, vibration, sharing. */
@CapacitorPlugin(name = "SimNative", permissions = [Permission(alias = "notify", strings = [Manifest.permission.POST_NOTIFICATIONS])])
class SimNative : Plugin() {
    override fun load() { me = this }
    private fun bg(call: PluginCall, f: () -> JSObject?) = Notifier.io.execute { try { val r = f(); if (r == null) call.resolve() else call.resolve(r) } catch (e: Exception) { call.reject(e.message ?: e.toString(), e) } }

    @PluginMethod fun load(call: PluginCall) = bg(call) { JSObject().put("value", Store.read(context, call.getString("key")!!) ?: JSONObject.NULL) }
    @PluginMethod fun save(call: PluginCall) = bg(call) { Store.write(context, call.getString("key")!!, call.getString("value")!!); null }
    @PluginMethod fun remove(call: PluginCall) = bg(call) { Store.remove(context, call.getString("key")!!); null }
    @PluginMethod fun commit(call: PluginCall) = bg(call) {
        Store.write(context, call.getString("key")!!, call.getString("state")!!); Store.write(context, "plan", call.getString("plan")!!); Store.dropPresses(context, Store.parse(call.getString("done"))); Notifier.schedule(context); null
    }
    @PluginMethod fun takeActions(call: PluginCall) = bg(call) { NotificationManagerCompat.from(context).cancelAll(); val skew = Clock.now(context).skew; JSObject().put("items", JSONArray(Store.presses(context).map { JSONObject().put("id", it.id).put("at", it.at + skew).put("act", it.act) }).toString()) }
    /** The clock of the phone and by how much it was turned by hand. */
    @PluginMethod fun clock(call: PluginCall) = bg(call) { Clock.now(context).let { JSObject().put("now", it.wall).put("skew", it.skew) } }

    @PluginMethod fun notifyState(call: PluginCall) { call.resolve(JSObject().put("granted", Notifier.allowed(context)).put("asked", false).put("exact", Build.VERSION.SDK_INT < 31 || context.getSystemService(android.app.AlarmManager::class.java).canScheduleExactAlarms())) }
    @PluginMethod fun requestNotify(call: PluginCall) { if (Build.VERSION.SDK_INT < 33 || getPermissionState("notify") == PermissionState.GRANTED) call.resolve(JSObject().put("granted", Notifier.allowed(context))) else requestPermissionForAlias("notify", call, "answered") }
    @PermissionCallback fun answered(call: PluginCall) { call.resolve(JSObject().put("granted", Notifier.allowed(context))) }
    @PluginMethod fun openNotifySettings(call: PluginCall) { activity.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)); call.resolve() }
    @PluginMethod fun testNotify(call: PluginCall) = bg(call) { Thread.sleep(1500); Notifier.test(context); null }

    @PluginMethod fun haptic(call: PluginCall) {
        val p = call.getArray("pattern")!!; val a = call.getArray("amps")!!; val v: Vibrator = if (Build.VERSION.SDK_INT >= 31) context.getSystemService(VibratorManager::class.java).defaultVibrator else @Suppress("DEPRECATION") context.getSystemService(Vibrator::class.java)
        if (v.hasVibrator()) v.vibrate(VibrationEffect.createWaveform(LongArray(p.length()) { p.getLong(it) }, IntArray(a.length()) { a.getInt(it) }, -1)); call.resolve()
    }
    @PluginMethod fun share(call: PluginCall) = bg(call) {
        val d = File(context.cacheDir, "share").apply { mkdirs() }; val f = File(d, (call.getString("name") ?: "internet") + ".png"); f.writeBytes(Base64.decode(call.getString("data"), Base64.DEFAULT)); val u = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", f)
        val i = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, u).putExtra(Intent.EXTRA_TEXT, call.getString("text")).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.clipData = android.content.ClipData.newRawUri("", u); activity.runOnUiThread { activity.startActivity(Intent.createChooser(i, "Поделиться")) }; null
    }
    @PluginMethod fun background(call: PluginCall) { (activity as Activity).moveTaskToBack(true); call.resolve() }
    @PluginMethod fun info(call: PluginCall) { call.resolve(JSObject().put("version", context.packageManager.getPackageInfo(context.packageName, 0).versionName).put("model", Build.MODEL).put("android", Build.VERSION.RELEASE)) }
    @PluginMethod fun takeOpen(call: PluginCall) { call.resolve(JSObject().put("id", waiting)); waiting = "" }

    fun opened(id: String) { if (hasListeners("open")) notifyListeners("open", JSObject().put("id", id)) else waiting = id }
    fun back() { notifyListeners("back", JSObject()) }
    companion object { var me: SimNative? = null; var waiting = "" }
}
