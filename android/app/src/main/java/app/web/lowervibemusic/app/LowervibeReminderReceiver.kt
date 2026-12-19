package app.web.lowervibemusic.app

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Build
import org.json.JSONObject

/**
 * Schedules and delivers local offline listening reminder notifications after a user
 * has not played anything on LOWERVIBE for a configurable number of hours (default: 6h).
 * Works 100% offline with zero network calls or exact-alarm privilege issues.
 */
class LowervibeReminderReceiver : BroadcastReceiver() {

    companion object {
        const val ACTION_OFFLINE_REMINDER = "app.web.lowervibemusic.action.OFFLINE_REMINDER"
        private const val CHANNEL_ID = "lowervibe_reminders_v1"
        private const val NOTIFICATION_ID = 3091
        private const val PREFS_NAME = "lowervibe_reminder_prefs"
        private const val KEY_ENABLED = "enabled"
        private const val KEY_DELAY_HOURS = "delay_hours"
        private const val KEY_LAST_ACTIVITY_MS = "last_activity_ms"
        private const val KEY_LAST_FIRED_MS = "last_fired_ms"
        private const val DEFAULT_DELAY_HOURS = 6
        private const val MIN_DELAY_HOURS = 1
        private const val MAX_DELAY_HOURS = 72
        private const val REQ_CODE = 3091

        private fun prefs(context: Context) =
            context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        fun ensureReminderChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
                val existing = nm.getNotificationChannel(CHANNEL_ID)
                if (existing == null) {
                    val channel = NotificationChannel(
                        CHANNEL_ID,
                        "Listening Reminders",
                        NotificationManager.IMPORTANCE_DEFAULT
                    ).apply {
                        description = "Offline reminders when you haven't played LOWERVIBE for a few hours"
                        setShowBadge(true)
                        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                    }
                    nm.createNotificationChannel(channel)
                }
            }
        }

        private fun reminderPendingIntent(context: Context): PendingIntent {
            val intent = Intent(context.applicationContext, LowervibeReminderReceiver::class.java).apply {
                action = ACTION_OFFLINE_REMINDER
            }
            return PendingIntent.getBroadcast(
                context.applicationContext,
                REQ_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        fun schedule(context: Context, delayHours: Int = getDelayHours(context)) {
            val appCtx = context.applicationContext
            val clampedHours = delayHours.coerceIn(MIN_DELAY_HOURS, MAX_DELAY_HOURS)
            val now = System.currentTimeMillis()
            val triggerAt = now + clampedHours * 60L * 60L * 1000L

            prefs(appCtx).edit()
                .putBoolean(KEY_ENABLED, true)
                .putInt(KEY_DELAY_HOURS, clampedHours)
                .apply()

            ensureReminderChannel(appCtx)
            val am = appCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val pi = reminderPendingIntent(appCtx)
            runCatching { am.cancel(pi) }
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi)
                }
            }
        }

        fun cancel(context: Context) {
            val appCtx = context.applicationContext
            prefs(appCtx).edit().putBoolean(KEY_ENABLED, false).apply()
            val am = appCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            runCatching { am.cancel(reminderPendingIntent(appCtx)) }
        }

        fun recordActivityAndSchedule(context: Context) {
            val appCtx = context.applicationContext
            val p = prefs(appCtx)
            val enabled = p.getBoolean(KEY_ENABLED, true)
            val delayHours = p.getInt(KEY_DELAY_HOURS, DEFAULT_DELAY_HOURS)
                .coerceIn(MIN_DELAY_HOURS, MAX_DELAY_HOURS)
            p.edit()
                .putLong(KEY_LAST_ACTIVITY_MS, System.currentTimeMillis())
                .apply()
            if (enabled) {
                schedule(appCtx, delayHours)
            }
        }

        fun getDelayHours(context: Context): Int {
            return prefs(context).getInt(KEY_DELAY_HOURS, DEFAULT_DELAY_HOURS)
                .coerceIn(MIN_DELAY_HOURS, MAX_DELAY_HOURS)
        }

        fun getConfigJson(context: Context): String {
            val p = prefs(context)
            return JSONObject().apply {
                put("enabled", p.getBoolean(KEY_ENABLED, true))
                put("delayHours", p.getInt(KEY_DELAY_HOURS, DEFAULT_DELAY_HOURS).coerceIn(MIN_DELAY_HOURS, MAX_DELAY_HOURS))
                put("lastActivityMs", p.getLong(KEY_LAST_ACTIVITY_MS, 0L))
            }.toString()
        }

        fun restoreAfterBootOrUpdate(context: Context) {
            val appCtx = context.applicationContext
            val p = prefs(appCtx)
            if (!p.getBoolean(KEY_ENABLED, true)) return
            val delayHours = p.getInt(KEY_DELAY_HOURS, DEFAULT_DELAY_HOURS)
                .coerceIn(MIN_DELAY_HOURS, MAX_DELAY_HOURS)
            val lastActivity = p.getLong(KEY_LAST_ACTIVITY_MS, System.currentTimeMillis())
            val elapsedMs = (System.currentTimeMillis() - lastActivity).coerceAtLeast(0L)
            val targetMs = delayHours * 60L * 60L * 1000L
            val remainingMs = (targetMs - elapsedMs).coerceAtLeast(15L * 60L * 1000L)
            val am = appCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val pi = reminderPendingIntent(appCtx)
            runCatching { am.cancel(pi) }
            runCatching {
                val triggerAt = System.currentTimeMillis() + remainingMs
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi)
                }
            }
        }
    }

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            restoreAfterBootOrUpdate(context)
            return
        }
        if (action != ACTION_OFFLINE_REMINDER) return

        val appCtx = context.applicationContext
        val p = prefs(appCtx)
        if (!p.getBoolean(KEY_ENABLED, true)) return

        val delayHours = p.getInt(KEY_DELAY_HOURS, DEFAULT_DELAY_HOURS)
            .coerceIn(MIN_DELAY_HOURS, MAX_DELAY_HOURS)
        val lastActivity = p.getLong(KEY_LAST_ACTIVITY_MS, 0L)
        val now = System.currentTimeMillis()
        val thresholdMs = (delayHours * 60L * 60L * 1000L) - 5L * 60L * 1000L

        // Skip if user already listened recently
        if (lastActivity > 0L && (now - lastActivity) < thresholdMs) {
            restoreAfterBootOrUpdate(appCtx)
            return
        }

        // Prevent duplicate burst firing within 30 minutes
        val lastFired = p.getLong(KEY_LAST_FIRED_MS, 0L)
        if (lastFired > 0L && (now - lastFired) < 30L * 60L * 1000L) {
            return
        }

        if (!LowervibeNotificationHelper.hasNotificationPermission(appCtx)) {
            schedule(appCtx, delayHours)
            return
        }

        ensureReminderChannel(appCtx)
        val openIntent = Intent(appCtx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("fromReminder", true)
        }
        val contentPi = PendingIntent.getActivity(
            appCtx,
            3092,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val largeIcon = runCatching {
            BitmapFactory.decodeResource(appCtx.resources, R.drawable.ic_launcher)
        }.getOrNull()

        val mediaPrefs = appCtx.getSharedPreferences(LowervibeMediaService.PREFS_NAME, Context.MODE_PRIVATE)
        val lastTitle = mediaPrefs.getString("title", "").orEmpty().trim()
        val lastArtist = mediaPrefs.getString("artist", "").orEmpty().trim()

        val title = "Come back to your vibe"
        val body = if (lastTitle.isNotBlank() && lastTitle != "LOWERVIBE") {
            "Pick up \"$lastTitle\"${if (lastArtist.isNotBlank()) " by $lastArtist" else ""} or play your saved offline mixes."
        } else {
            "Your LOWERVIBE auto-playlists and saved songs are ready to play even offline."
        }

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(appCtx, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(appCtx)
        }

        val notification = builder
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setSmallIcon(R.drawable.ic_stat_lowervibe)
            .setColor(0xFFC6FF3D.toInt())
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(contentPi)
            .apply {
                if (largeIcon != null) setLargeIcon(largeIcon)
            }
            .build()

        runCatching {
            val nm = appCtx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIFICATION_ID, notification)
            p.edit().putLong(KEY_LAST_FIRED_MS, now).apply()
        }

        // Schedule the next gentle reminder (minimum 12h after firing so it never spams)
        schedule(appCtx, maxOf(delayHours, 12))
    }
}
