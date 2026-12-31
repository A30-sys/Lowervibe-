package app.web.lowervibemusic.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.widget.RemoteViews

/**
 * Shared real-time updater for both LOWERVIBE home-screen widgets:
 * - Compact 4x1 bar widget
 * - Rich 4x2 player widget with synced lyric line, Like, and Repeat
 *
 * Always reads cached track metadata and disk-cached artwork so widgets render instantly
 * even when offline or after the app process has been killed.
 */
object LowervibeWidgetUpdater {

    fun updateAll(context: Context, currentLyricOverride: String? = null) {
        val appCtx = context.applicationContext
        val mgr = runCatching { AppWidgetManager.getInstance(appCtx) }.getOrNull() ?: return
        val prefs = appCtx.getSharedPreferences(LowervibeMediaService.PREFS_NAME, Context.MODE_PRIVATE)

        val trackId = prefs.getString("trackId", "").orEmpty()
        val title = prefs.getString("title", "LOWERVIBE").orEmpty().ifBlank { "LOWERVIBE" }
        val artist = prefs.getString("artist", "Global Independent Music").orEmpty().ifBlank { "Global Independent Music" }
        val artworkUrl = prefs.getString("artworkUrl", "").orEmpty()
        val isPlaying = prefs.getBoolean("isPlaying", false)
        val isLiked = prefs.getBoolean("isLiked", false)
        val repeatMode = prefs.getString("repeatMode", "off").orEmpty().ifBlank { "off" }
        val savedLyric = (currentLyricOverride ?: prefs.getString("currentLyric", "")).orEmpty().trim()
        val lyricDisplay = when {
            isPlaying && savedLyric.isNotBlank() -> "♪ $savedLyric"
            isPlaying -> "Playing now on LOWERVIBE"
            trackId.isNotBlank() -> "Paused · Tap play to resume"
            else -> "Tap play to start your mix"
        }

        // Load artwork strictly from memory/disk cache so RemoteViews never block on network
        val cachedArt = LowervibeArtworkCache.loadCachedOnly(
            appCtx,
            artworkUrl,
            trackId,
            allowAnyLastCover = artworkUrl.isBlank() && trackId.isBlank()
        )
        val roundedArt = runCatching {
            val base = cachedArt ?: LowervibeArtworkCache.getFallbackIcon(appCtx)
            LowervibeArtworkCache.toRoundedThumbnail(base, sizePx = 192, radiusPx = 28)
        }.getOrNull()

        val openAppIntent = PendingIntent.getActivity(
            appCtx,
            4001,
            Intent(appCtx, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                if (trackId.isNotBlank()) putExtra("resumeTrackId", trackId)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val playPauseAction = if (isPlaying) LowervibeMediaService.ACTION_CMD_PAUSE else LowervibeMediaService.ACTION_CMD_PLAY
        val playPauseIcon = if (isPlaying) R.drawable.ic_media_pause else R.drawable.ic_media_play
        val likeIcon = if (isLiked) R.drawable.ic_media_heart_filled else R.drawable.ic_media_heart_outline
        val likeTint = Color.parseColor(if (isLiked) "#FF5C75" else "#FFFFFF")
        val repeatIcon = when (repeatMode) {
            "one" -> R.drawable.ic_media_repeat_one
            "all" -> R.drawable.ic_media_repeat_all
            else -> R.drawable.ic_media_repeat_off
        }
        val repeatTint = Color.parseColor(if (repeatMode == "off") "#FFFFFF" else "#C6FF3D")

        // 1. Update Compact 4x1 Widget
        val compactComponent = ComponentName(appCtx, LowervibeCompactWidgetProvider::class.java)
        val compactIds = runCatching { mgr.getAppWidgetIds(compactComponent) }.getOrNull() ?: IntArray(0)
        if (compactIds.isNotEmpty()) {
            val views = RemoteViews(appCtx.packageName, R.layout.widget_lowervibe_compact).apply {
                setTextViewText(R.id.widget_title, title)
                setTextViewText(R.id.widget_artist, if (isPlaying && savedLyric.isNotBlank()) "♪ $savedLyric" else artist)
                setImageViewResource(R.id.widget_btn_play, playPauseIcon)
                if (roundedArt != null) {
                    setImageViewBitmap(R.id.widget_artwork, roundedArt)
                } else {
                    setImageViewResource(R.id.widget_artwork, R.drawable.ic_launcher)
                }
                setOnClickPendingIntent(R.id.widget_artwork, openAppIntent)
                setOnClickPendingIntent(R.id.widget_meta_area, openAppIntent)
                setOnClickPendingIntent(R.id.widget_btn_prev, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_PREV, 4101))
                setOnClickPendingIntent(R.id.widget_btn_play, servicePendingIntent(appCtx, playPauseAction, 4102))
                setOnClickPendingIntent(R.id.widget_btn_next, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_NEXT, 4103))
            }
            runCatching { mgr.updateAppWidget(compactIds, views) }
        }

        // 2. Update Rich 4x2 Player Widget
        val fullComponent = ComponentName(appCtx, LowervibeWidgetProvider::class.java)
        val fullIds = runCatching { mgr.getAppWidgetIds(fullComponent) }.getOrNull() ?: IntArray(0)
        if (fullIds.isNotEmpty()) {
            val views = RemoteViews(appCtx.packageName, R.layout.widget_lowervibe_player).apply {
                setTextViewText(R.id.widget_brand, if (isPlaying) "LOWERVIBE · PLAYING" else "LOWERVIBE")
                setTextViewText(R.id.widget_title, title)
                setTextViewText(R.id.widget_artist, artist)
                setTextViewText(R.id.widget_lyric, lyricDisplay)
                setImageViewResource(R.id.widget_btn_play, playPauseIcon)
                setImageViewResource(R.id.widget_btn_like, likeIcon)
                setInt(R.id.widget_btn_like, "setColorFilter", likeTint)
                setImageViewResource(R.id.widget_btn_repeat, repeatIcon)
                setInt(R.id.widget_btn_repeat, "setColorFilter", repeatTint)
                if (roundedArt != null) {
                    setImageViewBitmap(R.id.widget_artwork, roundedArt)
                } else {
                    setImageViewResource(R.id.widget_artwork, R.drawable.ic_launcher)
                }
                setOnClickPendingIntent(R.id.widget_artwork, openAppIntent)
                setOnClickPendingIntent(R.id.widget_meta_area, openAppIntent)
                setOnClickPendingIntent(R.id.widget_btn_like, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_LIKE, 4201))
                setOnClickPendingIntent(R.id.widget_btn_prev, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_PREV, 4202))
                setOnClickPendingIntent(R.id.widget_btn_play, servicePendingIntent(appCtx, playPauseAction, 4203))
                setOnClickPendingIntent(R.id.widget_btn_next, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_NEXT, 4204))
                setOnClickPendingIntent(R.id.widget_btn_repeat, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_REPEAT, 4205))
            }
            runCatching { mgr.updateAppWidget(fullIds, views) }
        }
    }

    private fun servicePendingIntent(context: Context, action: String, reqCode: Int): PendingIntent {
        val intent = Intent(context, LowervibeMediaService::class.java).apply {
            this.action = action
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            PendingIntent.getForegroundService(context, reqCode, intent, flags)
        } else {
            PendingIntent.getService(context, reqCode, intent, flags)
        }
    }
}
