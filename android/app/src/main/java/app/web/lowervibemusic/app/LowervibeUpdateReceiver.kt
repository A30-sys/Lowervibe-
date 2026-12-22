package app.web.lowervibemusic.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class LowervibeUpdateReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null || intent?.action != Intent.ACTION_MY_PACKAGE_REPLACED) return

        // Clean up temporary update package after OS finishes replacing the APK
        runCatching {
            val file = LowervibeUpdateProvider.getUpdateFile(context)
            if (file.exists()) file.delete()
        }

        val prefs = context.getSharedPreferences(LowervibeUpdateManager.PREFS_NAME, Context.MODE_PRIVATE)
        val shouldRelaunch = prefs.getBoolean(LowervibeUpdateManager.KEY_PENDING_RELAUNCH, false)
        prefs.edit()
            .putBoolean(LowervibeUpdateManager.KEY_PENDING_RELAUNCH, false)
            .putBoolean(LowervibeUpdateManager.KEY_AWAITING_PERMISSION, false)
            .apply()

        // Cancel background update progress & update-available notifications immediately after install
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(LowervibeUpdateManager.NOTIFICATION_ID)
            nm.cancel(LowervibeNotificationHelper.UPDATE_AVAILABLE_NOTIFICATION_ID)
        }
        runCatching {
            LowervibeNotificationHelper.cancelObsoleteUpdateNotifications(context.applicationContext)
        }

        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED
            putExtra("updatedJustNow", true)
        }

        if (shouldRelaunch) {
            runCatching {
                context.startActivity(launchIntent)
            }
        }

        // Also post a crisp tap-to-open completion alert in case OS OEM battery policy deferred background launch
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    LowervibeUpdateManager.CHANNEL_ID,
                    "LOWERVIBE App Updates",
                    NotificationManager.IMPORTANCE_HIGH
                )
                nm.createNotificationChannel(channel)
            }
            val pi = PendingIntent.getActivity(
                context,
                2010,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(context, LowervibeUpdateManager.CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(context)
            }
            val notif = builder
                .setSmallIcon(R.drawable.ic_stat_lowervibe)
                .setColor(0xFFC6FF3D.toInt())
                .setContentTitle("LOWERVIBE Updated")
                .setContentText("New update installed — tap to open LOWERVIBE.")
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()
            nm.notify(2010, notif)
        }

        // Re-arm periodic + network-recovery Admin notification sync after app upgrade
        runCatching {
            LowervibeNotificationHelper.ensureAlertsChannel(context.applicationContext)
            LowervibeNotificationHelper.scheduleBackgroundSync(context.applicationContext, immediateOnNetwork = true)
        }
    }
}
