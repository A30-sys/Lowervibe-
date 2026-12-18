package app.web.lowervibemusic.app

import android.app.job.JobParameters
import android.app.job.JobService
import java.util.concurrent.Executors

/**
 * Android JobService that checks for unread Admin broadcasts and announcements whenever
 * network connectivity is available (including immediately after returning from offline
 * while the APK was closed or backgrounded).
 */
class LowervibeNotifSyncJobService : JobService() {

    private val worker = Executors.newSingleThreadExecutor()

    override fun onStartJob(params: JobParameters?): Boolean {
        val appCtx = applicationContext
        worker.execute {
            val succeeded = runCatching {
                LowervibeNotificationHelper.fetchAndDeliverMissedNotifications(appCtx)
            }.getOrDefault(false)
            jobFinished(params, !succeeded)
        }
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        return true
    }

    override fun onDestroy() {
        runCatching { worker.shutdownNow() }
        super.onDestroy()
    }
}
