package app.internetsim

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import java.util.concurrent.Executors

const val FIX = "app.internetsim.FIX"
const val BY = "app.internetsim.BY"
const val REPEL = "app.internetsim.REPEL"
private const val TAG = "InternetSim"
/** The same words as THREAT in src/sim/attacks.ts. */
private val THREAT = listOf("", "низкая", "заметная", "высокая", "очень высокая", "чрезвычайная")

object Notifier {
    val io = Executors.newSingleThreadExecutor()

    // ------------------------------------------------------------ alarms
    private fun alarm(c: Context) = PendingIntent.getBroadcast(c, 1, Intent(c, AlarmReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    /** Sets one alarm for the next moment of the plan. After it has fired the following one is set. */
    fun schedule(c: Context) {
        val am = c.getSystemService(AlarmManager::class.java); val p = Store.plan(c); val e = p?.next(Store.presses(c, p), Store.shown(c).done)
        if (p == null || e == null) { am.cancel(alarm(c)); Log.i(TAG, "nothing to schedule"); return }
        val at = maxOf(e.at + p.turn, System.currentTimeMillis() + 500)
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c)) else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c))
        Log.i(TAG, "next ${e.kind} in ${(at - System.currentTimeMillis()) / 1000} s, ${e.tracks.firstOrNull()?.title}")
    }
    /** Shows everything that is due now and sets the next alarm. */
    fun work(c: Context) {
        val p = Store.plan(c)
        if (p != null) {
            val s = Store.shown(c); val pr = Store.presses(c, p); val now = System.currentTimeMillis() - p.turn; val l = Decide.due(p, pr, s, now, MainActivity.visible); Store.write(c, "shown", s.json().toString())
            for (x in l) when (x) { is Show.Alert -> alert(c, p, x); is Show.Update -> update(c, p, x, pr, now); is Show.Site -> site(c, p, x) }
        }
        schedule(c)
    }

    // ------------------------------------------------------------ notifications
    fun allowed(c: Context) = NotificationManagerCompat.from(c).areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
    /** Sound and vibration belong to the channel on Android, so every combination has its own one. */
    private fun channel(c: Context, sound: Boolean, vibrate: Boolean): String {
        val m = c.getSystemService(NotificationManager::class.java); val id = "sboi_${if (sound) 1 else 0}${if (vibrate) 1 else 0}"
        for (x in m.notificationChannels) if (x.id.startsWith("sboi_") && x.id != id) m.deleteNotificationChannel(x.id)
        if (m.getNotificationChannel(id) == null) m.createNotificationChannel(NotificationChannel(id, "Сбои и ремонт", NotificationManager.IMPORTANCE_HIGH).apply { description = "Сообщения о сбоях в вашем мире"; if (!sound) setSound(null, null); enableVibration(vibrate); if (vibrate) vibrationPattern = longArrayOf(0, 60, 90, 60); enableLights(true); lightColor = 0xFFFF5C52.toInt() })
        return id
    }
    private fun open(c: Context, id: String): PendingIntent = PendingIntent.getActivity(c, id.hashCode(), Intent(c, MainActivity::class.java).setAction("open:$id").putExtra("open", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    private fun press(c: Context, act: String, note: Int, l: List<Track>): PendingIntent = PendingIntent.getBroadcast(c, note * 4 + (if (act == FIX) 0 else if (act == BY) 1 else 2), Intent(c, AlarmReceiver::class.java).setAction(act).putExtra("note", note).putExtra("ids", l.map { it.id }.toTypedArray()), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    private fun base(c: Context, p: Plan, l: List<Track>) = NotificationCompat.Builder(c, channel(c, p.set.sound, p.set.vibrate)).setSmallIcon(R.drawable.ic_note).setContentIntent(open(c, l[0].id)).setAutoCancel(true).setCategory(NotificationCompat.CATEGORY_EVENT).setPriority(NotificationCompat.PRIORITY_HIGH).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
    private fun post(c: Context, id: Int, b: NotificationCompat.Builder) { if (!allowed(c)) { Log.i(TAG, "notifications are not allowed"); return }; try { NotificationManagerCompat.from(c).notify(id, b.build()) } catch (e: SecurityException) { Log.w(TAG, "notify", e) } }
    private fun active(c: Context, id: Int) = c.getSystemService(NotificationManager::class.java).activeNotifications.any { it.id == id }

    fun alert(c: Context, p: Plan, a: Show.Alert) {
        if (a.tracks.all { it.info }) { news(c, p, a); return }
        val l = a.tracks.filter { !it.info }.sortedByDescending { it.people }; val also = a.tracks.filter { it.info }; val one = l[0]; val sites = l.firstOrNull { it.sites.isNotEmpty() }?.sites ?: ""; val pic = MapImage.draw(c, l, 0xFFFF5C52.toInt(), sites)
        val war = l.any { it.atk != null }; val all = l.all { it.atk != null }; val title = if (l.size == 1) (if (war) "🛡️ ${one.title}" else "🔴 ${one.title}") else "🔴 ${l.size} ${Fmt.plural(l.size.toLong(), "сбой", "сбоя", "сбоев")}: ${l.take(3).joinToString(", ") { it.short }}"; val counts = Fmt.counts(l) + also.joinToString("") { ". 🦠 ${it.title}" }
        post(c, a.noteId, base(c, p, l).setContentTitle(title).setContentText(if (all) (if (l.size == 1) "Угроза ${THREAT[one.atk!!.level]}. ${one.text}" else counts) else sites.ifEmpty { counts }).setColor(0xFFFF5C52.toInt()).setLargeIcon(pic).setStyle(NotificationCompat.BigPictureStyle().bigPicture(pic).bigLargeIcon(null as android.graphics.Bitmap?).setBigContentTitle(title).setSummaryText(counts) /* the system shows two lines at most */)
            .addAction(0, if (all) "Отразить" else if (war) "Отразить и починить" else if (l.size == 1) "Починить" else "Починить всё", press(c, if (all) REPEL else FIX, a.noteId, l)).addAction(0, "Подробнее", open(c, one.id)).also { if (!war) it.addAction(0, "Обойти", press(c, BY, a.noteId, l)) })
        Log.i(TAG, "alert ${a.noteId}: $title | $sites | $counts")
    }
    /** News about a virus of the player: a map and a text, nothing to press but "Подробнее". */
    private fun news(c: Context, p: Plan, a: Show.Alert) {
        val l = a.tracks.sortedByDescending { it.at }; val one = l[0]; val color = 0xFFD55181.toInt(); val title = "🦠 ${one.title}"; val text = one.text + l.drop(1).joinToString("") { "\n${it.title}" }
        post(c, a.noteId, base(c, p, l).setContentTitle(title).setContentText(one.text).setColor(color).setLargeIcon(MapImage.draw(c, listOf(one), color)).setStyle(NotificationCompat.BigTextStyle().bigText(text)).addAction(0, "Подробнее", open(c, one.id)))
        Log.i(TAG, "news ${a.noteId}: $title | $text")
    }
    /** A favourite site with its own notifications: it stopped working or works again. */
    private fun site(c: Context, p: Plan, u: Show.Site) {
        if (!u.loud && !active(c, u.noteId)) return; val t = u.track; val f = u.sites; val color = if (u.ok) 0xFF57D3C3.toInt() else 0xFFFF5C52.toInt(); val names = f.joinToString(", ") { it.name }
        val title = if (u.ok) (if (f.size == 1) "✅ $names снова работает" else "✅ Снова работают: $names") else if (f.size == 1) "⭐ $names ${f[0].state}" else "⭐ Сбой у избранных: $names"
        val text = (if (u.ok || f.size == 1) "" else Fmt.together(f.map { it.name to it.state }) + ". ") + if (u.ok) "Причина была: ${t.title}" else "Причина: ${t.title}"
        post(c, u.noteId, base(c, p, listOf(t)).setContentTitle(title).setContentText(text).setColor(color).setOnlyAlertOnce(!u.loud).setSilent(!u.loud).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setLargeIcon(MapImage.draw(c, listOf(t), color)).addAction(0, "Подробнее", open(c, t.id)))
        Log.i(TAG, "site ${u.noteId}: $title | $text")
    }
    private fun left(ms: Long) = Fmt.duration(Fmt.roughly(ms))
    private fun update(c: Context, p: Plan, u: Show.Update, pr: List<Press>, now: Long) {
        val t = u.track; if (!u.loud && !active(c, u.noteId)) return; val e = p.course(t, pr)
        if (u.kind == Kind.STAGE) { working(c, p, u.noteId, listOf(t), pr, now); return }
        val end = u.kind == Kind.END; val war = t.atk != null; val title = if (war) (if (end) "🟢 Атака отбита, всё работает" else "🟢 Чужих выгнали") else if (end) "🟢 Ремонт завершён" else "🟢 Связь восстановлена в обход"
        val text = "${t.short}. " + if (war) (if (end) "Людей могло задеть: ${Fmt.big(t.people)}. Всё длилось ${left(e.end - t.at)}" else "Восстанавливаем испорченное, осталось около ${left(e.end - now)}") else if (end) "Всё снова работает. Людей задело: ${Fmt.big(t.people)}, ремонт длился ${left(e.end - e.start)}" else (if (t.bk >= 0.6) "Почти все люди снова в сети." else "Запасных путей мало, интернет пока медленный.") + " Ремонт продолжается, осталось около ${left(e.end - now)}"
        post(c, u.noteId, base(c, p, listOf(t)).setContentTitle(title).setContentText(text).setColor(0xFF57D3C3.toInt()).setOnlyAlertOnce(!u.loud).setSilent(!u.loud).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setLargeIcon(MapImage.draw(c, listOf(t), 0xFF57D3C3.toInt())).addAction(0, "Подробнее", open(c, t.id)))
        Log.i(TAG, "${u.kind} ${u.noteId}: $title | $text")
    }
    /** The notification after a button: what the crew is doing and when it will be ready. It can be swiped away. */
    fun working(c: Context, p: Plan, note: Int, l: List<Track>, pr: List<Press>, now: Long) {
        val t = l.maxBy { it.people }; val e = p.course(t, pr); val fixed = l.any { x -> x.start > 0 || pr.any { it.id == x.id && it.act != "by" } }; val by = l.all { x -> x.atk != null || x.by > 0 || pr.any { it.id == x.id && it.act == "by" } }; val end = l.maxOf { p.course(it, pr).end }
        val war = l.all { it.atk != null }; val name = if (l.size == 1) t.short else "${l.size} ${Fmt.plural(l.size.toLong(), "сбой", "сбоя", "сбоев")}"
        val title = if (now >= end) "🟢 ${if (war) "Уже отбито" else "Уже починено"}: $name" else if (war) "🛡️ Отбиваем атаку: $name" else if (fixed || now >= e.start) "🔧 Чиним: $name" else "↪️ Пускаем в обход: $name"
        val stage = p.stage(t, pr, now); val back = !war && e.by <= now && now < e.back
        val text = if (now >= end) "Всё снова работает" else listOfNotNull(stage?.let { "$it, осталось около ${left(end - now)}" }, if (stage == null && !fixed) "Ремонт ещё не начат" else null, if (back) "Обход заработает через ${left(e.back - now)}" else if (!war && now >= e.back && e.by <= now) "Люди снова в сети через обход" else null).joinToString(". ")
        val b = base(c, p, l).setContentTitle(title).setContentText(text).setColor(0xFFFFB347.toInt()).setOnlyAlertOnce(true).setSilent(true).setAutoCancel(true).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setLargeIcon(MapImage.draw(c, l, 0xFFFFB347.toInt()))
        if (now < end) { if (!fixed && now < e.start) b.addAction(0, if (war) "Отразить" else "Починить", press(c, if (war) REPEL else FIX, note, l)); if (!by && now < e.by) b.addAction(0, "Обойти поломку", press(c, BY, note, l)) }
        post(c, note, b.addAction(0, "Подробнее", open(c, t.id))); Log.i(TAG, "working $note: $title | $text")
    }
    /** A button was pressed. The press is stored first; the world repeats it when the game opens. */
    fun pressed(c: Context, act: String, note: Int, ids: List<String>) {
        val p = Store.plan(c) ?: return; val k = Clock.now(c); val now = k.wall - p.turn; val l = p.tracks.filter { it.id in ids && !it.info }; if (l.isEmpty()) { NotificationManagerCompat.from(c).cancel(note); return }
        Store.addPresses(c, l.filter { act != BY || it.atk == null }.map { Press(it.id, k.wall - k.skew, if (act == BY) "by" else if (it.atk != null) "repel" else "fix") }); working(c, p, note, l, Store.presses(c, p), now)
        val s = Store.shown(c); for (e in p.events(Store.presses(c, p))) if (e.at <= now && e.tracks.any { it.id in ids } && e.kind != Kind.NEW) s.done += e.key; Store.write(c, "shown", s.json().toString()); schedule(c)
    }
    fun test(c: Context) {
        val p = Store.plan(c) ?: return; val t = p.tracks.lastOrNull { !it.info } ?: return; val pic = MapImage.draw(c, listOf(t), 0xFFFF5C52.toInt(), t.sites); val title = "🔴 Проба: ${t.title}"
        post(c, 7, base(c, p, listOf(t)).setContentTitle(title).setContentText(Fmt.counts(listOf(t))).setColor(0xFFFF5C52.toInt()).setContentIntent(open(c, "")).setLargeIcon(pic).setStyle(NotificationCompat.BigPictureStyle().bigPicture(pic).bigLargeIcon(null as android.graphics.Bitmap?).setSummaryText("Так выглядит сообщение о сбое. Всё работает!")))
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val r = goAsync(); val a = c.applicationContext
        Notifier.io.execute { try { if (i.action == FIX || i.action == BY || i.action == REPEL) Notifier.pressed(a, i.action!!, i.getIntExtra("note", 0), i.getStringArrayExtra("ids")?.toList() ?: emptyList()) else Notifier.work(a) } catch (e: Exception) { Log.e(TAG, "receiver", e) } finally { r.finish() } }
    }
}
/** After a reboot, an update of the game or a change of the clock the alarms are set again. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action !in setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED)) return
        val r = goAsync(); val a = c.applicationContext; Notifier.io.execute { try { Log.i(TAG, "restoring the plan after ${i.action}"); Notifier.work(a) } catch (e: Exception) { Log.e(TAG, "boot", e) } finally { r.finish() } }
    }
}
