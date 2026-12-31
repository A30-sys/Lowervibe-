package app.web.lowervibemusic.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews

/**
 * Shared real-time updater for all 6 LOWERVIBE home-screen widgets:
 * 1. Compact Mini Bar (4x1)
 * 2. Studio Player (4x2 resizable)
 * 3. Cover Square (2x2)
 * 4. Lyric Pad (4x2)
 * 5. Mini Deck (2x1)
 * 6. Quick Launch Dock (4x1)
 *
 * Always reads cached track metadata and disk-cached artwork so widgets render instantly
 * even when offline or after the app process has been killed.
 */
object LowervibeWidgetUpdater {

    private const val PROD_ORIGIN = "https://lowervibemusic.web.app"

    fun updateAll(context: Context, currentLyricOverride: String? = null) {
        val appCtx = context.applicationContext
        val mgr = runCatching { AppWidgetManager.getInstance(appCtx) }.getOrNull() ?: return
        val prefs = appCtx.getSharedPreferences(LowervibeMediaService.PREFS_NAME, Context.MODE_PRIVATE)

        val trackId = prefs.getString("trackId", "").orEmpty()
        val hasTrack = trackId.isNotBlank()
        val title = prefs.getString("title", "").orEmpty().ifBlank { "LOWERVIBE" }
        val artist = prefs.getString("artist", "").orEmpty().ifBlank { "Global Independent Music" }
        val artworkUrl = prefs.getString("artworkUrl", "").orEmpty()
        val isPlaying = prefs.getBoolean("isPlaying", false)
        val isLiked = prefs.getBoolean("isLiked", false)
        val repeatMode = prefs.getString("repeatMode", "off").orEmpty().ifBlank { "off" }
        val savedLyric = (currentLyricOverride ?: prefs.getString("currentLyric", "")).orEmpty().trim()
        val lyricDisplay = when {
            isPlaying && savedLyric.isNotBlank() -> "♪ $savedLyric"
            isPlaying -> "Playing now on LOWERVIBE"
            hasTrack -> "Paused · Tap play to resume"
            else -> "Tap play to start your mix"
        }
        val lyricStageText = when {
            savedLyric.isNotBlank() -> savedLyric
            isPlaying -> "Feel the rhythm on LOWERVIBE"
            hasTrack -> "Paused · Ready whenever you are"
            else -> "Lights low, feeling every beat tonight"
        }

        // Load artwork strictly from memory/disk cache so RemoteViews never block on network.
        // If no song has ever been cached yet, fall back to the designed sample vinyl cover.
        val cachedArt: Bitmap? = LowervibeArtworkCache.loadCachedOnly(
            appCtx,
            artworkUrl,
            trackId,
            allowAnyLastCover = artworkUrl.isBlank() && trackId.isBlank()
        )
        val roundedArt: Bitmap? = if (cachedArt != null) {
            runCatching {
                LowervibeArtworkCache.toRoundedThumbnail(cachedArt, sizePx = 192, radiusPx = 28)
            }.getOrNull()
        } else {
            null
        }
        val squareArt: Bitmap? = if (cachedArt != null) {
            runCatching {
                LowervibeArtworkCache.toRoundedThumbnail(cachedArt, sizePx = 384, radiusPx = 44)
            }.getOrNull()
        } else {
            null
        }

        val openAppIntent = PendingIntent.getActivity(
            appCtx,
            4001,
            Intent(appCtx, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                if (hasTrack) putExtra("resumeTrackId", trackId)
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

        // 1. Compact 4x1 Mini Bar Widget
        val compactIds = getIds(mgr, appCtx, LowervibeCompactWidgetProvider::class.java)
        if (compactIds.isNotEmpty()) {
            val views = RemoteViews(appCtx.packageName, R.layout.widget_lowervibe_compact).apply {
                setTextViewText(R.id.widget_title, title)
                setTextViewText(R.id.widget_artist, if (isPlaying && savedLyric.isNotBlank()) "♪ $savedLyric" else artist)
                setImageViewResource(R.id.widget_btn_play, playPauseIcon)
                if (roundedArt != null) {
                    setImageViewBitmap(R.id.widget_artwork, roundedArt)
                } else {
                    setImageViewResource(R.id.widget_artwork, R.drawable.widget_sample_cover)
                }
                setOnClickPendingIntent(R.id.widget_artwork, openAppIntent)
                setOnClickPendingIntent(R.id.widget_meta_area, openAppIntent)
                setOnClickPendingIntent(R.id.widget_btn_prev, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_PREV, 4101))
                setOnClickPendingIntent(R.id.widget_btn_play, servicePendingIntent(appCtx, playPauseAction, 4102))
                setOnClickPendingIntent(R.id.widget_btn_next, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_NEXT, 4103))
            }
            runCatching { mgr.updateAppWidget(compactIds, views) }
        }

        // 2. Studio 4x2 Player Widget
        val fullIds = getIds(mgr, appCtx, LowervibeWidgetProvider::class.java)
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
                    setImageViewResource(R.id.widget_artwork, R.drawable.widget_sample_cover)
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

        // 3. Cover Square 2x2 Widget
        val squareIds = getIds(mgr, appCtx, LowervibeSquareWidgetProvider::class.java)
        if (squareIds.isNotEmpty()) {
            val views = RemoteViews(appCtx.packageName, R.layout.widget_lowervibe_square).apply {
                setTextViewText(R.id.widget_brand, if (isPlaying) "PLAYING" else "LOWERVIBE")
                setTextViewText(R.id.widget_title, title)
                setTextViewText(R.id.widget_artist, artist)
                setImageViewResource(R.id.widget_btn_play, playPauseIcon)
                if (squareArt != null) {
                    setImageViewBitmap(R.id.widget_artwork, squareArt)
                } else {
                    setImageViewResource(R.id.widget_artwork, R.drawable.widget_sample_cover)
                }
                setOnClickPendingIntent(R.id.widget_artwork, openAppIntent)
                setOnClickPendingIntent(R.id.widget_meta_area, openAppIntent)
                setOnClickPendingIntent(R.id.widget_btn_play, servicePendingIntent(appCtx, playPauseAction, 4301))
            }
            runCatching { mgr.updateAppWidget(squareIds, views) }
        }

        // 4. Lyric Pad 4x2 Widget
        val lyricIds = getIds(mgr, appCtx, LowervibeLyricsWidgetProvider::class.java)
        if (lyricIds.isNotEmpty()) {
            val views = RemoteViews(appCtx.packageName, R.layout.widget_lowervibe_lyrics).apply {
                setTextViewText(R.id.widget_brand, if (isPlaying) "LYRIC PAD · LIVE" else "LYRIC PAD · SYNCED")
                setTextViewText(R.id.widget_title, if (hasTrack) "$title · $artist" else "LOWERVIBE Originals")
                setTextViewText(R.id.widget_lyric, lyricStageText)
                setTextViewText(R.id.widget_artist, if (hasTrack) "Tap to open full synced Lyric Pad" else "Tap play to start streaming")
                setImageViewResource(R.id.widget_btn_play, playPauseIcon)
                if (roundedArt != null) {
                    setImageViewBitmap(R.id.widget_artwork, roundedArt)
                } else {
                    setImageViewResource(R.id.widget_artwork, R.drawable.widget_sample_cover)
                }
                setOnClickPendingIntent(R.id.widget_artwork, openAppIntent)
                setOnClickPendingIntent(R.id.widget_meta_area, openAppIntent)
                setOnClickPendingIntent(R.id.widget_lyric_stage, openAppIntent)
                setOnClickPendingIntent(R.id.widget_btn_play, servicePendingIntent(appCtx, playPauseAction, 4401))
                setOnClickPendingIntent(R.id.widget_btn_next, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_NEXT, 4402))
            }
            runCatching { mgr.updateAppWidget(lyricIds, views) }
        }

        // 5. Mini Deck 2x1 Widget
        val tinyIds = getIds(mgr, appCtx, LowervibeTinyWidgetProvider::class.java)
        if (tinyIds.isNotEmpty()) {
            val views = RemoteViews(appCtx.packageName, R.layout.widget_lowervibe_tiny).apply {
                setImageViewResource(R.id.widget_btn_play, playPauseIcon)
                if (roundedArt != null) {
                    setImageViewBitmap(R.id.widget_artwork, roundedArt)
                } else {
                    setImageViewResource(R.id.widget_artwork, R.drawable.widget_sample_cover)
                }
                setOnClickPendingIntent(R.id.widget_artwork, openAppIntent)
                setOnClickPendingIntent(R.id.widget_btn_play, servicePendingIntent(appCtx, playPauseAction, 4501))
                setOnClickPendingIntent(R.id.widget_btn_next, servicePendingIntent(appCtx, LowervibeMediaService.ACTION_CMD_NEXT, 4502))
            }
            runCatching { mgr.updateAppWidget(tinyIds, views) }
        }

        // 6. Quick Launch Dock 4x1 Widget
        val qlIds = getIds(mgr, appCtx, LowervibeQuickLaunchWidgetProvider::class.java)
        if (qlIds.isNotEmpty()) {
            val views = RemoteViews(appCtx.packageName, R.layout.widget_lowervibe_quicklaunch).apply {
                setOnClickPendingIntent(R.id.widget_ql_discover, openRoutePendingIntent(appCtx, "/discover", 4601))
                setOnClickPendingIntent(R.id.widget_ql_search, openRoutePendingIntent(appCtx, "/search", 4602))
                setOnClickPendingIntent(R.id.widget_ql_offline, openRoutePendingIntent(appCtx, "/library?tab=downloads", 4603))
                setOnClickPendingIntent(R.id.widget_ql_charts, openRoutePendingIntent(appCtx, "/charts", 4604))
            }
            runCatching { mgr.updateAppWidget(qlIds, views) }
        }
    }

    private fun getIds(mgr: AppWidgetManager, ctx: Context, cls: Class<*>): IntArray {
        return runCatching { mgr.getAppWidgetIds(ComponentName(ctx, cls)) }.getOrNull() ?: IntArray(0)
    }

    private fun openRoutePendingIntent(context: Context, routePath: String, reqCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("$PROD_ORIGIN$routePath")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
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
