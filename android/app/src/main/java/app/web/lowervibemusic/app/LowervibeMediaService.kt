package app.web.lowervibemusic.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.MediaPlayer
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import org.json.JSONObject
import java.util.concurrent.Executors

class LowervibeMediaService : Service() {

    companion object {
        const val CHANNEL_ID = "lowervibe_media_playback_v2"
        const val LOCK_SCREEN_CHANNEL_ID = "lowervibe_lock_screen_v1"
        const val NOTIFICATION_ID = 2002
        const val LOCK_SCREEN_NOTIFICATION_ID = 2003
        const val PREFS_NAME = "lowervibe_media_prefs"

        const val ACTION_SYNC_STATE = "app.web.lowervibemusic.action.SYNC_STATE"
        const val ACTION_KEEP_STICKY = "app.web.lowervibemusic.action.KEEP_STICKY"
        const val ACTION_LYRICS = "app.web.lowervibemusic.action.LYRICS"
        const val ACTION_CMD_PLAY = "app.web.lowervibemusic.action.PLAY"
        const val ACTION_CMD_PAUSE = "app.web.lowervibemusic.action.PAUSE"
        const val ACTION_CMD_NEXT = "app.web.lowervibemusic.action.NEXT"
        const val ACTION_CMD_PREV = "app.web.lowervibemusic.action.PREV"
        const val ACTION_CMD_LIKE = "app.web.lowervibemusic.action.LIKE"
        const val ACTION_CMD_REPEAT = "app.web.lowervibemusic.action.REPEAT"
        const val ACTION_CMD_SEEK = "app.web.lowervibemusic.action.SEEK"
        const val ACTION_CMD_PLAY_TRACK_ID = "app.web.lowervibemusic.action.PLAY_TRACK_ID"
        const val CUSTOM_ACTION_LIKE = "app.web.lowervibemusic.custom.LIKE"
        const val CUSTOM_ACTION_REPEAT = "app.web.lowervibemusic.custom.REPEAT"
        const val ACTION_NATIVE_COMMAND_BROADCAST = "app.web.lowervibemusic.NATIVE_MEDIA_CMD"
        const val ACTION_LOCK_SCREEN_STATE_BROADCAST = "app.web.lowervibemusic.LOCK_SCREEN_STATE"
        const val ACTION_CLOSE_LOCK_SCREEN_BROADCAST = "app.web.lowervibemusic.CLOSE_LOCK_SCREEN"

        const val EXTRA_PAYLOAD_JSON = "payload_json"
        const val EXTRA_TITLE = "title"
        const val EXTRA_ARTIST = "artist"
        const val EXTRA_LYRIC_LINE = "lyric_line"
        const val EXTRA_COMMAND = "command"
        const val EXTRA_POSITION_MS = "position_ms"
        const val EXTRA_TRACK_ID = "track_id"
        private const val DEVICE_AUDIO_PATH_PREFIX = "/__lv_device_audio/"
    }

    private lateinit var mediaSession: MediaSession
    private lateinit var audioManager: AudioManager
    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private var nativePlayer: MediaPlayer? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var appTaskDetached: Boolean = false

    private var currentTrackId: String = ""
    private var currentTitle: String = "LOWERVIBE"
    private var currentArtist: String = "LOWERVIBE Music"
    private var currentAlbum: String = "LOWERVIBE"
    private var currentArtworkUrl: String = ""
    private var currentAudioUrl: String = ""
    private var currentPositionMs: Long = 0L
    private var currentDurationMs: Long = 0L
    private var isPlaying: Boolean = false
    private var isLiked: Boolean = false
    private var repeatMode: String = "off"
    private data class NativeLyricLine(val timeMs: Long, val text: String)

    private var currentLockLyric: String = ""
    private var lyricsTimeline: List<NativeLyricLine> = emptyList()
    private var lyricsJson: String = "[]"
    private var queueJson: String = "[]"
    private var playlistsJson: String = "[]"
    private var positionAnchorElapsedMs: Long = 0L
    private var positionAnchorTrackMs: Long = 0L
    private var cachedArtworkKey: String = ""
    private var cachedArtworkBitmap: Bitmap? = null
    @Volatile
    private var artworkFetchInFlightKey: String = ""
    private var lastWidgetSignature: String = ""

    private val lockStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    if (isPlaying) {
                        launchFullScreenLockPlayer()
                    }
                }
                Intent.ACTION_SCREEN_ON -> {
                    if (isPlaying && km?.isKeyguardLocked == true) {
                        launchFullScreenLockPlayer()
                    }
                }
                Intent.ACTION_USER_PRESENT -> {
                    cancelLockScreenNotificationAndClose()
                }
            }
        }
    }

    private val lyricTickerRunnable = object : Runnable {
        override fun run() {
            if (!isPlaying || lyricsTimeline.isEmpty()) return
            val elapsedPosMs = effectivePlaybackPositionMs()
            val nextLine = resolveLyricAtMs(elapsedPosMs)
            if (nextLine.isNotBlank() && nextLine != currentLockLyric) {
                currentLockLyric = nextLine
                updateMediaSessionAndNotification()
            }
            mainHandler.postDelayed(this, 750L)
        }
    }

    private val positionSyncRunnable = object : Runnable {
        override fun run() {
            if (!isPlaying) return
            val activePos = effectivePlaybackPositionMs()
            currentPositionMs = if (currentDurationMs > 0L) activePos.coerceIn(0L, currentDurationMs) else activePos
            if (nativePlayer != null) {
                updatePlaybackStateOnly()
                mainHandler.postDelayed(this, 1000L)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        ensureNotificationChannel()
        restoreRecentTrackFromPrefs()
        runCatching {
            val lockFilter = IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(lockStateReceiver, lockFilter, Context.RECEIVER_EXPORTED)
            } else {
                registerReceiver(lockStateReceiver, lockFilter)
            }
        }

        mediaSession = MediaSession(this, "LowervibeMediaSession").apply {
            @Suppress("DEPRECATION")
            setFlags(
                MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or
                    MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
            )
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() {
                    handlePlayCommand()
                }

                override fun onPause() {
                    handlePauseCommand()
                }

                override fun onSkipToNext() {
                    handleNextCommand()
                }

                override fun onSkipToPrevious() {
                    handlePrevCommand()
                }

                override fun onCustomAction(action: String, extras: Bundle?) {
                    when (action) {
                        CUSTOM_ACTION_LIKE -> handleLikeCommand()
                        CUSTOM_ACTION_REPEAT -> handleRepeatCommand()
                    }
                }

                override fun onSeekTo(pos: Long) {
                    val clampedPos = pos.coerceAtLeast(0L).let {
                        if (currentDurationMs > 0L) it.coerceAtMost(currentDurationMs) else it
                    }
                    currentPositionMs = clampedPos
                    positionAnchorTrackMs = clampedPos
                    positionAnchorElapsedMs = if (isPlaying) SystemClock.elapsedRealtime() else 0L
                    savePrefs()
                    nativePlayer?.let { mp ->
                        runCatching { mp.seekTo(clampedPos.toInt()) }
                    }
                    sendCommandToUi("seek", clampedPos.toString())
                    updateMediaSessionAndNotification()
                }
            })
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == Intent.ACTION_MEDIA_BUTTON) {
            @Suppress("DEPRECATION")
            val keyEvent: KeyEvent? = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
            if (keyEvent?.action == KeyEvent.ACTION_DOWN) {
                when (keyEvent.keyCode) {
                    KeyEvent.KEYCODE_MEDIA_PLAY -> handlePlayCommand()
                    KeyEvent.KEYCODE_MEDIA_PAUSE -> handlePauseCommand()
                    KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> if (isPlaying) handlePauseCommand() else handlePlayCommand()
                    KeyEvent.KEYCODE_MEDIA_NEXT -> handleNextCommand()
                    KeyEvent.KEYCODE_MEDIA_PREVIOUS -> handlePrevCommand()
                }
            }
            return START_STICKY
        }

        when (intent?.action) {
            ACTION_SYNC_STATE -> {
                val raw = intent.getStringExtra(EXTRA_PAYLOAD_JSON)
                if (!raw.isNullOrBlank()) {
                    applyPayloadJson(raw, keepNativeAudioIfDetached = true)
                }
            }
            ACTION_KEEP_STICKY -> {
                val raw = intent.getStringExtra(EXTRA_PAYLOAD_JSON)
                if (!raw.isNullOrBlank()) {
                    applyPayloadJson(raw, keepNativeAudioIfDetached = false)
                }
                isPlaying = false
                positionAnchorElapsedMs = 0L
                mainHandler.removeCallbacks(positionSyncRunnable)
                stopNativeAudio()
                savePrefs()
                updateMediaSessionAndNotification()
            }
            ACTION_LYRICS -> {
                val title = intent.getStringExtra(EXTRA_TITLE) ?: currentTitle
                val artist = intent.getStringExtra(EXTRA_ARTIST) ?: currentArtist
                val line = intent.getStringExtra(EXTRA_LYRIC_LINE).orEmpty().trim()
                if (title.isNotBlank()) currentTitle = title
                if (artist.isNotBlank()) currentArtist = artist
                currentLockLyric = line
                // Keep saved position anchored to live elapsed time so LockScreenPlayerActivity never jumps back
                currentPositionMs = effectivePlaybackPositionMs()
                savePrefs()
                updateMediaSessionAndNotification()
            }
            ACTION_CMD_PLAY -> handlePlayCommand()
            ACTION_CMD_PAUSE -> handlePauseCommand()
            ACTION_CMD_NEXT -> handleNextCommand()
            ACTION_CMD_PREV -> handlePrevCommand()
            ACTION_CMD_LIKE -> handleLikeCommand()
            ACTION_CMD_REPEAT -> handleRepeatCommand()
            ACTION_CMD_SEEK -> {
                val seekMs = intent.getStringExtra(EXTRA_POSITION_MS)?.toLongOrNull() ?: 0L
                val clamped = if (currentDurationMs > 0L) seekMs.coerceIn(0L, currentDurationMs) else seekMs.coerceAtLeast(0L)
                currentPositionMs = clamped
                positionAnchorTrackMs = clamped
                positionAnchorElapsedMs = if (isPlaying) SystemClock.elapsedRealtime() else 0L
                nativePlayer?.let { mp -> runCatching { mp.seekTo(clamped.toInt()) } }
                savePrefs()
                sendCommandToUi("seek", clamped.toString())
                updateMediaSessionAndNotification()
            }
            ACTION_CMD_PLAY_TRACK_ID -> {
                val targetId = intent.getStringExtra(EXTRA_TRACK_ID).orEmpty()
                if (targetId.isNotBlank()) {
                    handlePlayTrackByIdCommand(targetId)
                }
            }
            else -> updateMediaSessionAndNotification()
        }

        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        appTaskDetached = true
        MainActivity.isUiAlive = false
        currentPositionMs = effectivePlaybackPositionMs()
        savePrefs()
        if (isPlaying && isPlayableAudioSource(currentAudioUrl)) {
            startOrResumeNativePlayer(currentAudioUrl, currentPositionMs)
        } else {
            updateMediaSessionAndNotification()
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        runCatching { unregisterReceiver(lockStateReceiver) }
        cancelLockScreenNotificationAndClose()
        mainHandler.removeCallbacks(lyricTickerRunnable)
        mainHandler.removeCallbacks(positionSyncRunnable)
        stopNativeAudio()
        runCatching {
            mediaSession.isActive = false
            mediaSession.release()
        }
        runCatching { ioExecutor.shutdownNow() }
        super.onDestroy()
    }

    private fun launchFullScreenLockPlayer() {
        val lockIntent = Intent(this, LockScreenPlayerActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_NO_ANIMATION or
                Intent.FLAG_ACTIVITY_NO_USER_ACTION
            putExtra(LockScreenPlayerActivity.EXTRA_WAKE_SCREEN, false)
        }

        // 1. Official Android 10–15 lock-screen wake path: high-priority full-screen intent notification
        runCatching {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val canUseFsi = Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()
            if (canUseFsi) {
                val pending = PendingIntent.getActivity(
                    this,
                    2003,
                    lockIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val fallbackIcon = LowervibeArtworkCache.getFallbackIcon(this)
                val fsBuilder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Notification.Builder(this, LOCK_SCREEN_CHANNEL_ID)
                } else {
                    @Suppress("DEPRECATION")
                    Notification.Builder(this)
                }
                val fsNotif = fsBuilder
                    .setSmallIcon(R.drawable.ic_stat_lowervibe)
                    .setLargeIcon(cachedArtworkBitmap ?: LowervibeArtworkCache.loadCachedOnly(this, currentArtworkUrl, currentTrackId, allowAnyLastCover = true) ?: fallbackIcon)
                    .setContentTitle(currentTitle)
                    .setContentText(currentArtist)
                    .setSubText(if (currentLockLyric.isNotBlank()) currentLockLyric else "LOWERVIBE Lock-Screen Player")
                    .setColor(0xFFC6FF3D.toInt())
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setCategory(Notification.CATEGORY_CALL)
                    .setOngoing(true)
                    .setAutoCancel(true)
                    .setFullScreenIntent(pending, true)
                    .setContentIntent(pending)
                    .build()
                nm.notify(LOCK_SCREEN_NOTIFICATION_ID, fsNotif)
            }
        }

        // 2. Direct launch fallback when overlay permission is granted or on older Android versions
        val canOverlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)
        if (canOverlay || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            runCatching { startActivity(lockIntent) }
        }
    }

    private fun cancelLockScreenNotificationAndClose() {
        runCatching {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(LOCK_SCREEN_NOTIFICATION_ID)
        }
        runCatching {
            sendBroadcast(
                Intent(ACTION_CLOSE_LOCK_SCREEN_BROADCAST).apply {
                    setPackage(packageName)
                }
            )
        }
    }

    private fun broadcastLockScreenState() {
        val intent = Intent(ACTION_LOCK_SCREEN_STATE_BROADCAST).apply {
            setPackage(packageName)
        }
        sendBroadcast(intent)
    }

    private fun effectivePlaybackPositionMs(): Long {
        nativePlayer?.let { mp ->
            runCatching {
                if (mp.isPlaying) return mp.currentPosition.toLong().coerceAtLeast(0L)
            }
        }
        if (!isPlaying || positionAnchorElapsedMs <= 0L) return currentPositionMs
        val delta = (SystemClock.elapsedRealtime() - positionAnchorElapsedMs).coerceAtLeast(0L)
        val estimated = positionAnchorTrackMs + delta
        return if (currentDurationMs > 0L) estimated.coerceAtMost(currentDurationMs) else estimated
    }

    private fun resolveLyricAtMs(posMs: Long): String {
        if (lyricsTimeline.isEmpty()) return ""
        val target = posMs + 250L
        var found = ""
        for (item in lyricsTimeline) {
            if (item.timeMs <= target) {
                found = item.text
            } else {
                break
            }
        }
        return if (found.isNotBlank()) found else lyricsTimeline.firstOrNull()?.text.orEmpty()
    }

    private fun restartLyricTicker() {
        mainHandler.removeCallbacks(lyricTickerRunnable)
        if (isPlaying && lyricsTimeline.isNotEmpty()) {
            val active = resolveLyricAtMs(effectivePlaybackPositionMs())
            if (active.isNotBlank()) {
                currentLockLyric = active
            }
            mainHandler.postDelayed(lyricTickerRunnable, 750L)
        }
    }

    private fun applyPayloadJson(raw: String, keepNativeAudioIfDetached: Boolean) {
        runCatching {
            val json = JSONObject(raw)
            val newTrackId = json.optString("trackId", currentTrackId)
            val title = json.optString("title", currentTitle)
            val artist = json.optString("artist", currentArtist)
            val album = json.optString("album", currentAlbum)
            val artwork = json.optString("artworkUrl", currentArtworkUrl)
            val audioUrl = json.optString("audioUrl", currentAudioUrl)
            val posMs = json.optLong("positionMs", currentPositionMs)
            val durMs = json.optLong("durationMs", currentDurationMs)
            val playing = json.optBoolean("isPlaying", isPlaying)
            val lyric = json.optString("lyricLine", "")
            val rawLyricsArr = json.optJSONArray("lyricsLines")

            if (json.has("isLiked")) {
                isLiked = json.optBoolean("isLiked", isLiked)
            }
            if (json.has("repeatMode")) {
                val nextRepeat = json.optString("repeatMode", repeatMode)
                if (nextRepeat == "off" || nextRepeat == "all" || nextRepeat == "one") {
                    repeatMode = nextRepeat
                }
            }

            val trackChanged = newTrackId.isNotBlank() && newTrackId != currentTrackId
            currentTrackId = newTrackId
            if (title.isNotBlank()) currentTitle = title
            if (artist.isNotBlank()) currentArtist = artist
            if (album.isNotBlank()) currentAlbum = album
            if (artwork.isNotBlank()) {
                currentArtworkUrl = artwork
            } else if (trackChanged) {
                currentArtworkUrl = ""
            }
            if (trackChanged) {
                // Immediately check offline disk cache for the new track without clearing visible artwork on transient loss
                val newKey = LowervibeArtworkCache.keyFor(currentArtworkUrl, currentTrackId)
                val instantCached = LowervibeArtworkCache.loadCachedOnly(this, currentArtworkUrl, currentTrackId, allowAnyLastCover = false)
                if (instantCached != null) {
                    cachedArtworkKey = newKey
                    cachedArtworkBitmap = instantCached
                } else if (artwork.isBlank()) {
                    cachedArtworkKey = ""
                    cachedArtworkBitmap = null
                }
            }
            if (audioUrl.isNotBlank()) {
                currentAudioUrl = audioUrl
            } else if (trackChanged) {
                currentAudioUrl = ""
            }
            if (durMs > 0L) {
                currentDurationMs = durMs
            } else if (trackChanged) {
                currentDurationMs = 0L
            }
            if (posMs >= 0L) {
                val boundedPos = if (currentDurationMs > 0L) posMs.coerceIn(0L, currentDurationMs) else posMs
                currentPositionMs = boundedPos
                positionAnchorTrackMs = boundedPos
                positionAnchorElapsedMs = if (playing) SystemClock.elapsedRealtime() else 0L
            }
            isPlaying = playing

            if (rawLyricsArr != null) {
                lyricsJson = rawLyricsArr.toString()
                val parsedLines = ArrayList<NativeLyricLine>(rawLyricsArr.length())
                for (i in 0 until rawLyricsArr.length()) {
                    val obj = rawLyricsArr.optJSONObject(i) ?: continue
                    val tMs = obj.optLong("t", -1L)
                    val text = obj.optString("l", "").trim()
                    if (tMs >= 0L && text.isNotEmpty()) {
                        parsedLines.add(NativeLyricLine(tMs, text))
                    }
                }
                lyricsTimeline = parsedLines.sortedBy { it.timeMs }
            } else if (trackChanged) {
                lyricsJson = "[]"
                lyricsTimeline = emptyList()
            }

            json.optJSONArray("queueItems")?.let { queueJson = it.toString() }
            json.optJSONArray("playlistsSummary")?.let { playlistsJson = it.toString() }

            if (lyric.isNotBlank()) {
                currentLockLyric = lyric
            } else if (!isPlaying) {
                currentLockLyric = ""
            } else if (lyricsTimeline.isNotEmpty()) {
                currentLockLyric = resolveLyricAtMs(currentPositionMs)
            } else if (trackChanged) {
                currentLockLyric = ""
            }

            appTaskDetached = false
            if (!keepNativeAudioIfDetached || !isPlaying) {
                mainHandler.removeCallbacks(positionSyncRunnable)
                stopNativeAudio()
            }
            savePrefs()
            fetchArtworkAsyncIfNeeded(currentArtworkUrl)
            restartLyricTicker()
            updateMediaSessionAndNotification()
        }
    }

    private fun resolveDeviceMediaUri(url: String): Uri? {
        if (!url.contains(DEVICE_AUDIO_PATH_PREFIX)) return null
        val idStr = url.substringAfter(DEVICE_AUDIO_PATH_PREFIX).substringBefore('?').substringBefore('/')
        val mediaId = idStr.toLongOrNull() ?: return null
        return ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId)
    }

    private fun isPlayableAudioSource(url: String): Boolean {
        return url.startsWith("http") || url.startsWith("content://")
    }

    private fun handlePlayCommand() {
        restoreRecentTrackFromPrefs()
        val bounded = if (currentDurationMs > 0L) currentPositionMs.coerceIn(0L, currentDurationMs) else currentPositionMs.coerceAtLeast(0L)
        currentPositionMs = bounded
        positionAnchorTrackMs = bounded
        positionAnchorElapsedMs = SystemClock.elapsedRealtime()
        val existingMp = nativePlayer
        if (existingMp != null && (appTaskDetached || !MainActivity.isUiAlive)) {
            isPlaying = true
            runCatching {
                existingMp.start()
                mainHandler.removeCallbacks(positionSyncRunnable)
                mainHandler.postDelayed(positionSyncRunnable, 1000L)
            }.onFailure {
                if (isPlayableAudioSource(currentAudioUrl)) {
                    startOrResumeNativePlayer(currentAudioUrl, bounded)
                }
            }
        } else if (isPlayableAudioSource(currentAudioUrl) && (appTaskDetached || !MainActivity.isUiAlive)) {
            isPlaying = true
            startOrResumeNativePlayer(currentAudioUrl, bounded)
        } else {
            isPlaying = true
            sendCommandToUi("play", bounded.toString())
        }
        restartLyricTicker()
        savePrefs()
        LowervibeReminderReceiver.recordActivityAndSchedule(applicationContext)
        updateMediaSessionAndNotification()
    }

    private fun handlePauseCommand() {
        val frozenPos = effectivePlaybackPositionMs().let { pos ->
            if (currentDurationMs > 0L) pos.coerceIn(0L, currentDurationMs) else pos.coerceAtLeast(0L)
        }
        currentPositionMs = frozenPos
        positionAnchorTrackMs = frozenPos
        positionAnchorElapsedMs = 0L
        nativePlayer?.let { mp ->
            runCatching {
                if (mp.isPlaying) {
                    mp.pause()
                }
            }
        }
        isPlaying = false
        currentLockLyric = ""
        mainHandler.removeCallbacks(lyricTickerRunnable)
        mainHandler.removeCallbacks(positionSyncRunnable)
        sendCommandToUi("pause", frozenPos.toString())
        savePrefs()
        LowervibeReminderReceiver.recordActivityAndSchedule(applicationContext)
        updateMediaSessionAndNotification()
    }

    private fun findQueueItemByOffset(offset: Int): JSONObject? {
        return runCatching {
            val arr = org.json.JSONArray(queueJson)
            if (arr.length() == 0) return@runCatching null
            var currentIdx = -1
            for (i in 0 until arr.length()) {
                if (arr.optJSONObject(i)?.optString("id") == currentTrackId) {
                    currentIdx = i
                    break
                }
            }
            val nextIdx = if (currentIdx < 0) {
                if (offset >= 0) 0 else arr.length() - 1
            } else {
                (currentIdx + offset + arr.length()) % arr.length()
            }
            arr.optJSONObject(nextIdx)
        }.getOrNull()
    }

    private fun findQueueItemById(targetId: String): JSONObject? {
        return runCatching {
            val arr = org.json.JSONArray(queueJson)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                if (obj.optString("id") == targetId) return@runCatching obj
            }
            null
        }.getOrNull()
    }

    private fun switchToQueueItem(item: JSONObject, useNativeAudio: Boolean) {
        val id = item.optString("id", "").trim()
        if (id.isBlank()) return
        currentTrackId = id
        item.optString("title", "").trim().takeIf { it.isNotEmpty() }?.let { currentTitle = it }
        item.optString("artist", "").trim().takeIf { it.isNotEmpty() }?.let { currentArtist = it }
        currentArtworkUrl = item.optString("artworkUrl", "").trim()
        currentAudioUrl = item.optString("audioUrl", "").trim()
        currentDurationMs = item.optLong("durationMs", 0L).coerceAtLeast(0L)
        currentPositionMs = 0L
        positionAnchorTrackMs = 0L
        positionAnchorElapsedMs = SystemClock.elapsedRealtime()
        isPlaying = true
        lyricsJson = "[]"
        lyricsTimeline = emptyList()
        currentLockLyric = ""
        fetchArtworkAsyncIfNeeded(currentArtworkUrl)
        savePrefs()
        if (useNativeAudio && isPlayableAudioSource(currentAudioUrl)) {
            startOrResumeNativePlayer(currentAudioUrl, 0L)
        }
        updateMediaSessionAndNotification()
    }

    private fun handleNextCommand() {
        if (appTaskDetached || !MainActivity.isUiAlive) {
            val nextItem = findQueueItemByOffset(1)
            if (nextItem != null) {
                switchToQueueItem(nextItem, useNativeAudio = true)
                return
            }
        }
        sendCommandToUi("next", "")
        updateMediaSessionAndNotification()
    }

    private fun handlePrevCommand() {
        val livePos = effectivePlaybackPositionMs()
        if (livePos > 3000L) {
            currentPositionMs = 0L
            positionAnchorTrackMs = 0L
            positionAnchorElapsedMs = if (isPlaying) SystemClock.elapsedRealtime() else 0L
            nativePlayer?.let { mp -> runCatching { mp.seekTo(0) } }
            savePrefs()
            sendCommandToUi("seek", "0")
            updateMediaSessionAndNotification()
            return
        }
        if (appTaskDetached || !MainActivity.isUiAlive) {
            val prevItem = findQueueItemByOffset(-1)
            if (prevItem != null) {
                switchToQueueItem(prevItem, useNativeAudio = true)
                return
            }
        }
        sendCommandToUi("prev", "")
        updateMediaSessionAndNotification()
    }

    private fun handlePlayTrackByIdCommand(targetId: String) {
        val matched = findQueueItemById(targetId)
        val useNative = appTaskDetached || !MainActivity.isUiAlive
        if (matched != null) {
            switchToQueueItem(matched, useNativeAudio = useNative)
        }
        if (!useNative) {
            sendCommandToUi("play_track_id", targetId)
        }
    }

    private fun handleLikeCommand() {
        isLiked = !isLiked
        savePrefs()
        sendCommandToUi("like", if (isLiked) "1" else "0")
        updateMediaSessionAndNotification()
    }

    private fun handleRepeatCommand() {
        repeatMode = when (repeatMode) {
            "off" -> "all"
            "all" -> "one"
            else -> "off"
        }
        savePrefs()
        sendCommandToUi("repeat", repeatMode)
        updateMediaSessionAndNotification()
    }

    private fun startOrResumeNativePlayer(url: String, seekPosMs: Long) {
        requestAudioFocus()
        runCatching {
            val mp = nativePlayer ?: MediaPlayer().also { nativePlayer = it }
            if (mp.isPlaying && currentAudioUrl == url) {
                return
            }
            mp.reset()
            mp.setWakeMode(applicationContext, PowerManager.PARTIAL_WAKE_LOCK)
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            val deviceUri = resolveDeviceMediaUri(url)
            if (deviceUri != null) {
                mp.setDataSource(applicationContext, deviceUri)
            } else if (url.startsWith("content://")) {
                mp.setDataSource(applicationContext, Uri.parse(url))
            } else {
                mp.setDataSource(url)
            }
            mp.setOnErrorListener { _, _, _ ->
                isPlaying = false
                mainHandler.removeCallbacks(lyricTickerRunnable)
                savePrefs()
                updateMediaSessionAndNotification()
                true
            }
            mp.setOnPreparedListener { prepared ->
                currentDurationMs = prepared.duration.toLong().coerceAtLeast(currentDurationMs)
                if (seekPosMs > 1000L && seekPosMs < currentDurationMs) {
                    prepared.seekTo(seekPosMs.toInt())
                }
                positionAnchorTrackMs = seekPosMs.coerceAtLeast(0L)
                positionAnchorElapsedMs = SystemClock.elapsedRealtime()
                prepared.start()
                isPlaying = true
                restartLyricTicker()
                mainHandler.removeCallbacks(positionSyncRunnable)
                mainHandler.postDelayed(positionSyncRunnable, 1000L)
                updateMediaSessionAndNotification()
            }
            mp.setOnCompletionListener {
                if (repeatMode == "one") {
                    currentPositionMs = 0L
                    positionAnchorTrackMs = 0L
                    positionAnchorElapsedMs = SystemClock.elapsedRealtime()
                    runCatching {
                        mp.seekTo(0)
                        mp.start()
                    }
                    restartLyricTicker()
                    savePrefs()
                    updateMediaSessionAndNotification()
                    return@setOnCompletionListener
                }
                isPlaying = false
                currentPositionMs = 0L
                positionAnchorTrackMs = 0L
                positionAnchorElapsedMs = 0L
                mainHandler.removeCallbacks(lyricTickerRunnable)
                mainHandler.removeCallbacks(positionSyncRunnable)
                savePrefs()
                updateMediaSessionAndNotification()
            }
            mp.prepareAsync()
        }.onFailure {
            isPlaying = false
            mainHandler.removeCallbacks(positionSyncRunnable)
            updateMediaSessionAndNotification()
        }
    }

    private fun stopNativeAudio() {
        nativePlayer?.let { mp ->
            runCatching {
                if (mp.isPlaying) {
                    currentPositionMs = mp.currentPosition.toLong()
                    mp.stop()
                }
                mp.reset()
                mp.release()
            }
        }
        nativePlayer = null
    }

    private fun requestAudioFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = audioFocusRequest ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                .setOnAudioFocusChangeListener { change ->
                    if (change == AudioManager.AUDIOFOCUS_LOSS ||
                        change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
                    ) {
                        handlePauseCommand()
                    }
                }
                .build()
                .also { audioFocusRequest = it }
            audioManager.requestAudioFocus(req)
        } else {
            @Suppress("DEPRECATION")
            audioManager.requestAudioFocus(
                null,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN
            )
        }
    }

    private fun sendCommandToUi(command: String, extra: String) {
        val intent = Intent(ACTION_NATIVE_COMMAND_BROADCAST).apply {
            setPackage(packageName)
            putExtra(EXTRA_COMMAND, command)
            putExtra(EXTRA_POSITION_MS, extra)
        }
        sendBroadcast(intent)
    }

    private fun repeatDrawableRes(): Int {
        return when (repeatMode) {
            "one" -> R.drawable.ic_media_repeat_one
            "all" -> R.drawable.ic_media_repeat_all
            else -> R.drawable.ic_media_repeat_off
        }
    }

    private fun repeatLabel(): String {
        return when (repeatMode) {
            "one" -> "Repeat One"
            "all" -> "Repeat All"
            else -> "Repeat"
        }
    }

    private fun buildPlaybackState(): PlaybackState {
        val state = if (isPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED
        val actions = PlaybackState.ACTION_PLAY or
            PlaybackState.ACTION_PAUSE or
            PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_SKIP_TO_NEXT or
            PlaybackState.ACTION_SKIP_TO_PREVIOUS or
            PlaybackState.ACTION_SEEK_TO

        val activePosMs = effectivePlaybackPositionMs().let { pos ->
            if (currentDurationMs > 0L) pos.coerceIn(0L, currentDurationMs) else pos.coerceAtLeast(0L)
        }
        val playbackSpeed = if (isPlaying) 1.0f else 0.0f

        return PlaybackState.Builder()
            .setActions(actions)
            .setState(state, activePosMs, playbackSpeed)
            .addCustomAction(CUSTOM_ACTION_REPEAT, repeatLabel(), repeatDrawableRes())
            .build()
    }

    private fun updatePlaybackStateOnly() {
        runCatching {
            mediaSession.setPlaybackState(buildPlaybackState())
        }
    }

    private fun updateMediaSessionAndNotification() {
        val displayArtist = if (isPlaying && currentLockLyric.isNotBlank()) {
            "♪ $currentLockLyric"
        } else {
            currentArtist
        }

        runCatching {
            mediaSession.setPlaybackState(buildPlaybackState())
        }

        val metaBuilder = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, displayArtist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs.coerceAtLeast(0L))

        val effectiveArtwork = cachedArtworkBitmap
            ?: LowervibeArtworkCache.loadCachedOnly(
                this,
                currentArtworkUrl,
                currentTrackId,
                allowAnyLastCover = currentTrackId.isNotBlank() && cachedArtworkKey.isEmpty()
            )?.also {
                cachedArtworkBitmap = it
            }

        val artworkApplied = effectiveArtwork?.let { bmp ->
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, bmp)
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, bmp)
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON, bmp)
            true
        } ?: false

        runCatching {
            mediaSession.setMetadata(metaBuilder.build())
        }.onFailure {
            if (artworkApplied) {
                runCatching {
                    val safeMeta = MediaMetadata.Builder()
                        .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                        .putString(MediaMetadata.METADATA_KEY_ARTIST, displayArtist)
                        .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
                        .putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs.coerceAtLeast(0L))
                        .build()
                    mediaSession.setMetadata(safeMeta)
                }
            }
        }

        val notification = buildStickyNotification(displayArtist)
        val startedForeground = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            true
        }.getOrDefault(false)

        if (!startedForeground) {
            runCatching {
                val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.notify(NOTIFICATION_ID, notification)
            }
        }
        broadcastLockScreenState()
        val widgetSig = "$currentTrackId|$currentTitle|$currentArtist|$isPlaying|$isLiked|$repeatMode|$currentLockLyric|$cachedArtworkKey"
        if (widgetSig != lastWidgetSignature) {
            lastWidgetSignature = widgetSig
            runCatching { LowervibeWidgetUpdater.updateAll(this, currentLockLyric) }
        }
    }

    private fun buildStickyNotification(displayArtist: String): Notification {
        val activePosSec = (effectivePlaybackPositionMs() / 1000L).coerceAtLeast(0L)
        val resumeUriBuilder = Uri.parse("https://lowervibemusic.web.app/?pwa=main").buildUpon()
        if (!isPlaying && currentTrackId.isNotBlank()) {
            resumeUriBuilder
                .appendQueryParameter("lv_resume", "play")
                .appendQueryParameter("trackId", currentTrackId)
                .appendQueryParameter("pos", activePosSec.toString())
        }
        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        val isDeviceLocked = km?.isKeyguardLocked == true
        val openAppIntent = if (isDeviceLocked) {
            Intent(this, LockScreenPlayerActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
        } else {
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("resumeTrackId", currentTrackId)
                putExtra("resumeUrl", resumeUriBuilder.build().toString())
            }
        }
        val contentPendingIntent = PendingIntent.getActivity(
            this,
            if (isDeviceLocked) 11 else 10,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val repeatAction = Notification.Action.Builder(
            Icon.createWithResource(this, repeatDrawableRes()),
            repeatLabel(),
            serviceActionPendingIntent(ACTION_CMD_REPEAT, 16)
        ).build()

        val playPauseAction = if (isPlaying) {
            Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_media_pause),
                "Pause",
                serviceActionPendingIntent(ACTION_CMD_PAUSE, 12)
            ).build()
        } else {
            Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_media_play),
                "Play",
                serviceActionPendingIntent(ACTION_CMD_PLAY, 13)
            ).build()
        }

        val nextAction = Notification.Action.Builder(
            Icon.createWithResource(this, R.drawable.ic_media_next),
            "Next",
            serviceActionPendingIntent(ACTION_CMD_NEXT, 14)
        ).build()

        val fallbackIcon = LowervibeArtworkCache.getFallbackIcon(this)
        val notifArt = cachedArtworkBitmap
            ?: LowervibeArtworkCache.loadCachedOnly(this, currentArtworkUrl, currentTrackId, allowAnyLastCover = true)
            ?: fallbackIcon

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        return builder
            .setContentTitle(currentTitle)
            .setContentText(displayArtist)
            .setSubText(if (isPlaying) "Playing" else "Tap Play to resume")
            .setSmallIcon(R.drawable.ic_stat_lowervibe)
            .setColor(0xFFC6FF3D.toInt())
            .setLargeIcon(notifArt)
            .setContentIntent(contentPendingIntent)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(repeatAction)
            .addAction(playPauseAction)
            .addAction(nextAction)
            .setStyle(
                Notification.MediaStyle()
                    .setMediaSession(mediaSession.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .build()
    }

    private fun serviceActionPendingIntent(action: String, reqCode: Int): PendingIntent {
        val intent = Intent(this, LowervibeMediaService::class.java).apply {
            this.action = action
        }
        return PendingIntent.getService(
            this,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.notification_channel_desc)
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            nm.createNotificationChannel(channel)

            val lockChannel = NotificationChannel(
                LOCK_SCREEN_CHANNEL_ID,
                "LOWERVIBE Lock-Screen Player",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Full-screen lock-screen music player with synced lyrics"
                setShowBadge(false)
                setSound(null, null)
                enableVibration(false)
                enableLights(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            nm.createNotificationChannel(lockChannel)
        }
    }

    private fun fetchArtworkAsyncIfNeeded(url: String) {
        val targetKey = LowervibeArtworkCache.keyFor(url, currentTrackId)
        val trackIdSnapshot = currentTrackId

        // 1. Always resolve from memory or persistent disk cache immediately (survives offline mode)
        LowervibeArtworkCache.loadCachedOnly(this, url, trackIdSnapshot, allowAnyLastCover = false)?.let { diskBmp ->
            cachedArtworkKey = targetKey
            cachedArtworkBitmap = diskBmp
            return
        }

        // 2. If URL is blank or invalid, keep existing artwork for same track or fall back gracefully
        val cleanUrl = url.trim()
        if (cleanUrl.isEmpty() || targetKey.isEmpty()) return
        if (targetKey == cachedArtworkKey && cachedArtworkBitmap != null) return
        if (targetKey == artworkFetchInFlightKey) return

        artworkFetchInFlightKey = targetKey
        ioExecutor.execute {
            val bmp = LowervibeArtworkCache.fetchAndCache(applicationContext, cleanUrl, trackIdSnapshot)
            mainHandler.post {
                if (artworkFetchInFlightKey == targetKey) {
                    artworkFetchInFlightKey = ""
                }
                if (bmp != null) {
                    val activeKey = LowervibeArtworkCache.keyFor(currentArtworkUrl, currentTrackId)
                    if (activeKey == targetKey || currentTrackId == trackIdSnapshot) {
                        cachedArtworkKey = targetKey
                        cachedArtworkBitmap = bmp
                        updateMediaSessionAndNotification()
                    }
                }
            }
        }
    }

    private fun savePrefs() {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString("trackId", currentTrackId)
            .putString("title", currentTitle)
            .putString("artist", currentArtist)
            .putString("album", currentAlbum)
            .putString("artworkUrl", currentArtworkUrl)
            .putString("audioUrl", currentAudioUrl)
            .putLong("positionMs", currentPositionMs)
            .putLong("positionAnchorTrackMs", positionAnchorTrackMs)
            .putLong("positionAnchorElapsedMs", positionAnchorElapsedMs)
            .putLong("durationMs", currentDurationMs)
            .putBoolean("isPlaying", isPlaying)
            .putBoolean("isLiked", isLiked)
            .putString("repeatMode", repeatMode)
            .putString("currentLyric", currentLockLyric)
            .putString("lyricsJson", lyricsJson)
            .putString("queueJson", queueJson)
            .putString("playlistsJson", playlistsJson)
            .apply()
    }

    private fun restoreRecentTrackFromPrefs() {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (currentTrackId.isBlank()) {
            currentTrackId = prefs.getString("trackId", "").orEmpty()
            currentTitle = prefs.getString("title", "LOWERVIBE").orEmpty().ifBlank { "LOWERVIBE" }
            currentArtist = prefs.getString("artist", "LOWERVIBE Music").orEmpty().ifBlank { "LOWERVIBE Music" }
            currentAlbum = prefs.getString("album", "LOWERVIBE").orEmpty().ifBlank { "LOWERVIBE" }
            currentArtworkUrl = prefs.getString("artworkUrl", "").orEmpty()
            currentAudioUrl = prefs.getString("audioUrl", "").orEmpty()
            currentPositionMs = prefs.getLong("positionMs", 0L)
            positionAnchorTrackMs = prefs.getLong("positionAnchorTrackMs", currentPositionMs)
            positionAnchorElapsedMs = prefs.getLong("positionAnchorElapsedMs", 0L)
            currentDurationMs = prefs.getLong("durationMs", 0L)
            isLiked = prefs.getBoolean("isLiked", false)
            repeatMode = prefs.getString("repeatMode", "off").orEmpty().ifBlank { "off" }
            currentLockLyric = prefs.getString("currentLyric", "").orEmpty()
            lyricsJson = prefs.getString("lyricsJson", "[]").orEmpty().ifBlank { "[]" }
            queueJson = prefs.getString("queueJson", "[]").orEmpty().ifBlank { "[]" }
            playlistsJson = prefs.getString("playlistsJson", "[]").orEmpty().ifBlank { "[]" }
            LowervibeArtworkCache.loadCachedOnly(this, currentArtworkUrl, currentTrackId, allowAnyLastCover = true)?.let { bmp ->
                cachedArtworkKey = LowervibeArtworkCache.keyFor(currentArtworkUrl, currentTrackId)
                cachedArtworkBitmap = bmp
            }
            runCatching {
                val arr = org.json.JSONArray(lyricsJson)
                val parsedLines = ArrayList<NativeLyricLine>(arr.length())
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val tMs = obj.optLong("t", -1L)
                    val text = obj.optString("l", "").trim()
                    if (tMs >= 0L && text.isNotEmpty()) {
                        parsedLines.add(NativeLyricLine(tMs, text))
                    }
                }
                lyricsTimeline = parsedLines.sortedBy { it.timeMs }
            }
        }
    }
}
