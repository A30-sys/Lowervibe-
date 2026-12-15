package app.web.lowervibemusic.app

import android.content.Context
import android.content.Intent
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat

class LowervibeJsBridge(private val context: Context) {

    @JavascriptInterface
    fun getAppVersion(): String = "2.0.0"

    @JavascriptInterface
    fun syncTrackState(payloadJson: String) {
        val intent = Intent(context, LowervibeMediaService::class.java).apply {
            action = LowervibeMediaService.ACTION_SYNC_STATE
            putExtra(LowervibeMediaService.EXTRA_PAYLOAD_JSON, payloadJson)
        }
        ContextCompat.startForegroundService(context, intent)
    }

    @JavascriptInterface
    fun keepStickyNotification(payloadJson: String) {
        val intent = Intent(context, LowervibeMediaService::class.java).apply {
            action = LowervibeMediaService.ACTION_KEEP_STICKY
            putExtra(LowervibeMediaService.EXTRA_PAYLOAD_JSON, payloadJson)
        }
        ContextCompat.startForegroundService(context, intent)
    }

    @JavascriptInterface
    fun updateLockScreenLyrics(title: String, artist: String, lyricLine: String) {
        val intent = Intent(context, LowervibeMediaService::class.java).apply {
            action = LowervibeMediaService.ACTION_LYRICS
            putExtra(LowervibeMediaService.EXTRA_TITLE, title)
            putExtra(LowervibeMediaService.EXTRA_ARTIST, artist)
            putExtra(LowervibeMediaService.EXTRA_LYRIC_LINE, lyricLine)
        }
        ContextCompat.startForegroundService(context, intent)
    }

    @JavascriptInterface
    fun requestAndScanDeviceAudio() {
        (context as? MainActivity)?.requestAndScanDeviceAudio()
    }
}
