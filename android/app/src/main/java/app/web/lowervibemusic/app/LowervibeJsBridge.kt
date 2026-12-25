package app.web.lowervibemusic.app

import android.content.Context
import android.content.Intent
import android.os.Build
import android.webkit.JavascriptInterface

class LowervibeJsBridge(private val context: Context) {

    @JavascriptInterface
    fun getAppVersion(): String = LowervibeNotificationHelper.getInstalledVersionName(context)

    @JavascriptInterface
    fun getVersionCode(): Int = LowervibeNotificationHelper.getInstalledVersionCode(context)

    private fun dispatchServiceIntent(intent: Intent) {
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }.onFailure {
            runCatching { context.startService(intent) }
        }
    }

    @JavascriptInterface
    fun syncTrackState(payloadJson: String) {
        val intent = Intent(context, LowervibeMediaService::class.java).apply {
            action = LowervibeMediaService.ACTION_SYNC_STATE
            putExtra(LowervibeMediaService.EXTRA_PAYLOAD_JSON, payloadJson)
        }
        dispatchServiceIntent(intent)
    }

    @JavascriptInterface
    fun keepStickyNotification(payloadJson: String) {
        val intent = Intent(context, LowervibeMediaService::class.java).apply {
            action = LowervibeMediaService.ACTION_KEEP_STICKY
            putExtra(LowervibeMediaService.EXTRA_PAYLOAD_JSON, payloadJson)
        }
        dispatchServiceIntent(intent)
    }

    @JavascriptInterface
    fun updateLockScreenLyrics(title: String, artist: String, lyricLine: String) {
        val intent = Intent(context, LowervibeMediaService::class.java).apply {
            action = LowervibeMediaService.ACTION_LYRICS
            putExtra(LowervibeMediaService.EXTRA_TITLE, title)
            putExtra(LowervibeMediaService.EXTRA_ARTIST, artist)
            putExtra(LowervibeMediaService.EXTRA_LYRIC_LINE, lyricLine)
        }
        dispatchServiceIntent(intent)
    }

    @JavascriptInterface
    fun openLockScreenPlayer() {
        runCatching {
            val intent = Intent(context, LockScreenPlayerActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            context.startActivity(intent)
        }
    }

    @JavascriptInterface
    fun requestLockScreenPermissions() {
        (context as? MainActivity)?.requestLockScreenPermissions()
    }

    @JavascriptInterface
    fun requestOverlayPermission() {
        (context as? MainActivity)?.requestOverlayPermission()
    }

    @JavascriptInterface
    fun requestFullScreenIntentPermission() {
        (context as? MainActivity)?.requestFullScreenIntentPermission()
    }

    @JavascriptInterface
    fun isCreatorApp(): Boolean = BuildConfig.IS_CREATOR_APP

    @JavascriptInterface
    fun requestAndScanDeviceAudio() {
        (context as? MainActivity)?.requestAndScanDeviceAudio()
    }

    @JavascriptInterface
    fun requestNotificationPermission() {
        (context as? MainActivity)?.requestNotificationPermissionIfNeeded()
    }

    @JavascriptInterface
    fun hasNotificationPermission(): Boolean {
        return LowervibeNotificationHelper.hasNotificationPermission(context)
    }

    @JavascriptInterface
    fun showNativeNotification(payloadJson: String) {
        LowervibeNotificationHelper.showNotificationFromJs(context, payloadJson)
    }

    @JavascriptInterface
    fun syncNativeNotifConfig(configJson: String) {
        LowervibeNotificationHelper.saveSyncConfig(context, configJson)
    }

    @JavascriptInterface
    fun triggerNativeNotifSyncNow() {
        LowervibeNotificationHelper.scheduleBackgroundSync(context, immediateOnNetwork = true)
        LowervibeNotificationHelper.triggerImmediateSyncAsync(context)
    }

    @JavascriptInterface
    fun startInAppApkUpdate(manifestUrl: String, directApkUrl: String) {
        LowervibeUpdateManager.startInAppUpdate(context, manifestUrl, directApkUrl)
    }

    @JavascriptInterface
    fun cancelInAppApkUpdate() {
        LowervibeUpdateManager.cancelUpdate(context)
    }

    @JavascriptInterface
    fun getInAppUpdateState(): String {
        return LowervibeUpdateManager.getStateJson()
    }

    @JavascriptInterface
    fun cancelUpdateNotification() {
        LowervibeNotificationHelper.cancelObsoleteUpdateNotifications(context)
    }

    @JavascriptInterface
    fun startNativeGoogleLogin(originUrl: String, nonce: String, isAdminHint: Boolean) {
        (context as? MainActivity)?.startNativeGoogleLogin(originUrl, nonce, isAdminHint)
    }

    @JavascriptInterface
    fun consumePendingGoogleAuthResult(): String {
        return (context as? MainActivity)?.consumePendingGoogleAuthResult() ?: ""
    }

    @JavascriptInterface
    fun requestAllStartupPermissions() {
        (context as? MainActivity)?.requestAllStartupPermissions()
    }

    @JavascriptInterface
    fun requestLocationPermission() {
        (context as? MainActivity)?.requestLocationPermission()
    }

    @JavascriptInterface
    fun requestMediaUploadPermissions(kind: String?) {
        (context as? MainActivity)?.requestMediaUploadPermissions(kind ?: "all")
    }

    @JavascriptInterface
    fun getPermissionStatus(): String {
        return (context as? MainActivity)?.getPermissionStatusJson() ?: "{}"
    }

    @JavascriptInterface
    fun getLastKnownLocation(): String {
        return (context as? MainActivity)?.getLastKnownLocationJson() ?: ""
    }

    @JavascriptInterface
    fun requestDeviceLocation() {
        (context as? MainActivity)?.requestDeviceLocation()
    }

    @JavascriptInterface
    fun recordPlaybackActivity() {
        LowervibeReminderReceiver.recordActivityAndSchedule(context)
    }

    @JavascriptInterface
    fun scheduleOfflineReminder(delayHours: Int) {
        LowervibeReminderReceiver.schedule(context, delayHours)
    }

    @JavascriptInterface
    fun cancelOfflineReminder() {
        LowervibeReminderReceiver.cancel(context)
    }

    @JavascriptInterface
    fun getOfflineReminderConfig(): String {
        return LowervibeReminderReceiver.getConfigJson(context)
    }
}
