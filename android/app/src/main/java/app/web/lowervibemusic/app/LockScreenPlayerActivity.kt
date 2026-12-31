package app.web.lowervibemusic.app

import android.app.Activity
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextUtils
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import org.json.JSONArray
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * Full-Screen LOWERVIBE Lock-Screen Player Activity.
 * - Locked strictly to portrait orientation so the screen never rotates while locked.
 * - Uses monotonic SystemClock.elapsedRealtime() anchors so duration & seekbar stay smooth
 *   and never jump backwards or crush on smaller screens.
 * - Scrollable synced Lyric Pad with cached active highlight, sorted timestamps, and
 *   post-layout auto-centering.
 * - Real playback controls (Prev, Play/Pause, Next, Repeat, Like, Queue/Playlists, Unlock)
 *   with instant optimistic visual feedback.
 */
class LockScreenPlayerActivity : Activity() {

    companion object {
        const val EXTRA_WAKE_SCREEN = "wake_screen"
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private lateinit var clockText: TextView
    private lateinit var dateText: TextView
    private lateinit var artworkView: ImageView
    private lateinit var titleText: TextView
    private lateinit var artistText: TextView
    private lateinit var seekBar: SeekBar
    private lateinit var posTimeText: TextView
    private lateinit var durTimeText: TextView
    private lateinit var playPauseBtn: ImageButton
    private lateinit var repeatBtn: ImageButton
    private lateinit var likeBtn: ImageButton
    private lateinit var lyricStatusText: TextView
    private lateinit var lyricsContainer: LinearLayout
    private lateinit var lyricsScroll: ScrollView
    private lateinit var syncLyricsBtn: TextView
    private lateinit var lockPermBanner: TextView
    private lateinit var explorerOverlay: FrameLayout
    private lateinit var explorerTitleText: TextView
    private lateinit var explorerListContainer: LinearLayout
    private lateinit var tabQueueBtn: TextView
    private lateinit var tabPlaylistsBtn: TextView

    private lateinit var activeLyricBg: GradientDrawable

    private var currentTrackId: String = ""
    private var currentArtworkUrl: String = ""
    private var lastLoadedArtworkKey: String = ""
    @Volatile
    private var artworkFetchInFlightKey: String = ""
    private var isPlaying: Boolean = false
    private var isLiked: Boolean = false
    private var repeatMode: String = "off"
    private var positionMs: Long = 0L
    private var durationMs: Long = 0L
    private var anchorPositionMs: Long = 0L
    private var anchorElapsedMs: Long = 0L
    private var isUserSeeking: Boolean = false
    private var pendingSeekTargetMs: Long = -1L
    private var lastOptimisticControlAtMs: Long = 0L
    private var explorerTab: String = "queue"
    private var manualScrollPaused: Boolean = false
    private var needsInitialLyricScroll: Boolean = false

    private val resumeAutoScrollRunnable = Runnable {
        manualScrollPaused = false
        syncLyricsBtn.visibility = View.GONE
        scrollToActiveLyric(lastHighlightedLyricIdx)
    }

    private data class LyricEntry(val timeMs: Long, val text: String)
    private var lyricEntries: List<LyricEntry> = emptyList()
    private var lastHighlightedLyricIdx: Int = -2
    private var lastRenderedWordStep: Int = -1
    private var lastClockMinute: String = ""
    private var queueJson: String = "[]"
    private var playlistsJson: String = "[]"

    private val stateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                LowervibeMediaService.ACTION_LOCK_SCREEN_STATE_BROADCAST -> refreshFromPrefs()
                LowervibeMediaService.ACTION_CLOSE_LOCK_SCREEN_BROADCAST -> finish()
            }
        }
    }

    private val unlockReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == Intent.ACTION_USER_PRESENT) {
                finish()
            }
        }
    }

    private val uiTicker = object : Runnable {
        override fun run() {
            updateClock()
            if (!isUserSeeking) {
                if (isPlaying) {
                    positionMs = computeLivePositionMs()
                }
                syncProgressUi()
                highlightActiveLyric(forceScroll = false)
            }
            mainHandler.postDelayed(this, 250L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        configureLockScreenWindow()
        activeLyricBg = roundedBg("#EBF3FF", 18, "#8060A5FA", 1)
        buildLayout()
        refreshFromPrefs(forceFullSync = true)
        updateClock()
    }

    override fun onResume() {
        super.onResume()
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        val internalFilter = IntentFilter().apply {
            addAction(LowervibeMediaService.ACTION_LOCK_SCREEN_STATE_BROADCAST)
            addAction(LowervibeMediaService.ACTION_CLOSE_LOCK_SCREEN_BROADCAST)
        }
        val unlockFilter = IntentFilter(Intent.ACTION_USER_PRESENT)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(stateReceiver, internalFilter, Context.RECEIVER_NOT_EXPORTED)
            registerReceiver(unlockReceiver, unlockFilter, Context.RECEIVER_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(stateReceiver, internalFilter)
            @Suppress("DEPRECATION")
            registerReceiver(unlockReceiver, unlockFilter)
        }
        // Only close if the screen is actively ON and already unlocked (avoids racing ACTION_SCREEN_OFF)
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val isInteractive = pm?.isInteractive ?: true
        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        if (isInteractive && km != null && !km.isKeyguardLocked) {
            finish()
            return
        }
        updateLockPermissionBanner()
        refreshFromPrefs(forceFullSync = true)
        mainHandler.removeCallbacks(uiTicker)
        mainHandler.post(uiTicker)
    }

    override fun onPause() {
        mainHandler.removeCallbacks(uiTicker)
        mainHandler.removeCallbacks(resumeAutoScrollRunnable)
        runCatching { unregisterReceiver(stateReceiver) }
        runCatching { unregisterReceiver(unlockReceiver) }
        super.onPause()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // Stay locked to portrait without tearing down the layout or resetting lyrics scroll
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        if (!manualScrollPaused && lastHighlightedLyricIdx >= 0) {
            scrollToActiveLyric(lastHighlightedLyricIdx)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (::explorerOverlay.isInitialized && explorerOverlay.visibility == View.VISIBLE) {
            explorerOverlay.visibility = View.GONE
            return
        }
        requestUnlockAndClose()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(uiTicker)
        mainHandler.removeCallbacks(resumeAutoScrollRunnable)
        runCatching {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(LowervibeMediaService.LOCK_SCREEN_NOTIFICATION_ID)
        }
        runCatching { ioExecutor.shutdownNow() }
        super.onDestroy()
    }

    private fun configureLockScreenWindow() {
        val shouldWake = intent?.getBooleanExtra(EXTRA_WAKE_SCREEN, false) == true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(shouldWake)
        } else {
            @Suppress("DEPRECATION")
            val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                if (shouldWake) WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON else 0
            window.addFlags(flags)
        }
        window.statusBarColor = Color.parseColor("#070807")
        window.navigationBarColor = Color.parseColor("#070807")
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
    }

    private fun requestUnlockAndClose() {
        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && km != null && km.isKeyguardLocked) {
            km.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() {
                    finish()
                }

                override fun onDismissCancelled() {
                    // Keep lock-screen player active if unlock was cancelled
                }

                override fun onDismissError() {
                    finish()
                }
            })
        } else {
            finish()
        }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    private fun roundedBg(fillHex: String, radiusDp: Int, strokeHex: String? = null, strokeDp: Int = 1): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(Color.parseColor(fillHex))
            if (strokeHex != null) {
                setStroke(dp(strokeDp), Color.parseColor(strokeHex))
            }
        }
    }

    private fun buildLayout() {
        val screenHeightPx = resources.displayMetrics.heightPixels.coerceAtLeast(1)
        val screenHeightDp = (screenHeightPx / resources.displayMetrics.density).toInt()
        val artSizeDp = when {
            screenHeightDp < 640 -> 130
            screenHeightDp < 740 -> 152
            else -> 174
        }
        val artSize = dp(artSizeDp)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#070807"))
        }

        val bgGlow = View(this).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(
                    Color.parseColor("#2A1D4D"),
                    Color.parseColor("#0A0B0A"),
                    Color.parseColor("#111709")
                )
            )
        }
        root.addView(
            bgGlow,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        val statusResId = resources.getIdentifier("status_bar_height", "dimen", "android")
        val statusBarPx = if (statusResId > 0) resources.getDimensionPixelSize(statusResId) else dp(24)
        val navResId = resources.getIdentifier("navigation_bar_height", "dimen", "android")
        val navBarPx = if (navResId > 0) resources.getDimensionPixelSize(navResId) else dp(12)

        val mainCol = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            setPadding(dp(18), statusBarPx + dp(10), dp(18), navBarPx + dp(16))
        }

        // Top Bar: Clock + LOWERVIBE badge + Playlist Explorer icon + Unlock icon
        val topBar = LinearLayout(this).apply {
            this.orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val clockCol = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        clockText = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 27f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            fontFeatureSettings = "tnum"
            maxLines = 1
            text = "12:00"
        }
        dateText = TextView(this).apply {
            setTextColor(Color.parseColor("#A8AEA2"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            text = "LOWERVIBE"
        }
        clockCol.addView(clockText)
        clockCol.addView(dateText)
        topBar.addView(clockCol)

        val playlistTopBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_media_playlist)
            setColorFilter(Color.parseColor("#C6FF3D"))
            background = roundedBg("#1FFFFFFF", 24, "#33C6FF3D")
            contentDescription = "Open Playlist Explorer"
            setPadding(dp(12), dp(12), dp(12), dp(12))
            layoutParams = LinearLayout.LayoutParams(dp(46), dp(46)).apply {
                rightMargin = dp(8)
            }
            setOnClickListener { openExplorer("queue") }
        }
        topBar.addView(playlistTopBtn)

        val unlockBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_media_lock_open)
            setColorFilter(Color.WHITE)
            background = roundedBg("#1FFFFFFF", 24, "#29FFFFFF")
            contentDescription = "Unlock and close lock-screen player"
            setPadding(dp(12), dp(12), dp(12), dp(12))
            layoutParams = LinearLayout.LayoutParams(dp(46), dp(46))
            setOnClickListener { requestUnlockAndClose() }
        }
        topBar.addView(unlockBtn)
        mainCol.addView(
            topBar,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        // Optional 1-tap permission banner if real lock-screen display permissions are missing
        lockPermBanner = TextView(this).apply {
            text = "Tap to allow full-screen display over your lock screen"
            setTextColor(Color.parseColor("#0A0B0A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundedBg("#C6FF3D", 14)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            visibility = View.GONE
            setOnClickListener { openLockScreenPermissionSettings() }
        }
        mainCol.addView(
            lockPermBanner,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(8)
            }
        )

        // Main Stage: Artwork + Platform-Matched #F4F5F3 Lyric Pad (strict portrait stack)
        val stageCol = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f).apply {
                topMargin = dp(10)
                bottomMargin = dp(8)
            }
        }

        val artStage = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(12)
            }
        }

        artworkView = ImageView(this).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            background = roundedBg("#141614", 24, "#2EFFFFFF", 1)
            clipToOutline = true
            setImageResource(R.drawable.ic_launcher)
            layoutParams = LinearLayout.LayoutParams(artSize, artSize).apply {
                bottomMargin = dp(10)
            }
        }
        artStage.addView(artworkView)

        titleText = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            text = "LOWERVIBE"
        }
        artStage.addView(
            titleText,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        artistText = TextView(this).apply {
            setTextColor(Color.parseColor("#B5BCB0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            text = "LOWERVIBE Music"
            setPadding(0, dp(2), 0, 0)
        }
        artStage.addView(
            artistText,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )
        stageCol.addView(artStage)

        // Platform-Matched Lyric Pad (#F4F5F3 light card with dark #0A0B0A text & blue active sweep)
        val lyricPadShell = FrameLayout(this).apply {
            background = roundedBg("#F4F5F3", 24, "#26000000", 1)
            clipToOutline = true
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        }

        val lyricPadInner = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(8))
        }

        val lyricHeader = LinearLayout(this).apply {
            this.orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(2), 0, dp(2), dp(8))
        }
        val lyricTitle = TextView(this).apply {
            setTextColor(Color.parseColor("#000000"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            maxLines = 1
            text = "≡  Synced Lyrics"
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        lyricStatusText = TextView(this).apply {
            setTextColor(Color.parseColor("#8A0A0B0A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            maxLines = 1
            text = "READY"
        }
        lyricHeader.addView(lyricTitle)
        lyricHeader.addView(lyricStatusText)
        lyricPadInner.addView(lyricHeader)

        val divider = View(this).apply {
            setBackgroundColor(Color.parseColor("#1A000000"))
        }
        lyricPadInner.addView(
            divider,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)).apply {
                bottomMargin = dp(6)
            }
        )

        lyricsScroll = ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            isVerticalScrollBarEnabled = false
            isFillViewport = false
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
            setOnTouchListener { view, ev ->
                when (ev.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        view.parent?.requestDisallowInterceptTouchEvent(true)
                        if (lyricEntries.isNotEmpty()) {
                            mainHandler.removeCallbacks(resumeAutoScrollRunnable)
                        }
                    }
                    MotionEvent.ACTION_MOVE -> {
                        if (lyricEntries.isNotEmpty()) {
                            manualScrollPaused = true
                            if (syncLyricsBtn.visibility != View.VISIBLE) {
                                syncLyricsBtn.visibility = View.VISIBLE
                            }
                            mainHandler.removeCallbacks(resumeAutoScrollRunnable)
                            mainHandler.postDelayed(resumeAutoScrollRunnable, 3400L)
                        }
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        view.parent?.requestDisallowInterceptTouchEvent(false)
                        if (manualScrollPaused && lyricEntries.isNotEmpty()) {
                            mainHandler.removeCallbacks(resumeAutoScrollRunnable)
                            mainHandler.postDelayed(resumeAutoScrollRunnable, 3400L)
                        }
                    }
                }
                false
            }
        }
        lyricsContainer = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            setPadding(0, dp(18), 0, dp(72))
        }
        lyricsScroll.addView(lyricsContainer)
        lyricPadInner.addView(lyricsScroll)
        lyricPadShell.addView(
            lyricPadInner,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        syncLyricsBtn = TextView(this).apply {
            text = "Sync to current line"
            setTextColor(Color.parseColor("#0A0B0A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = roundedBg("#C6FF3D", 14, "#1F000000", 1)
            setPadding(dp(16), dp(9), dp(16), dp(9))
            elevation = dp(6).toFloat()
            visibility = View.GONE
            setOnClickListener {
                mainHandler.removeCallbacks(resumeAutoScrollRunnable)
                manualScrollPaused = false
                visibility = View.GONE
                scrollToActiveLyric(lastHighlightedLyricIdx)
            }
        }
        lyricPadShell.addView(
            syncLyricsBtn,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply {
                bottomMargin = dp(12)
            }
        )

        stageCol.addView(lyricPadShell)
        mainCol.addView(stageCol)

        // Scrubber & Duration Row (fixed non-crushing layout with tabular numerals)
        seekBar = SeekBar(this).apply {
            max = 1000
            progress = 0
            isEnabled = false
            minimumHeight = dp(32)
            setPadding(dp(10), dp(4), dp(10), dp(4))
            progressTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#C6FF3D"))
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#40FFFFFF"))
            thumbTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#C6FF3D"))
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (fromUser && durationMs > 0L) {
                        val previewMs = ((durationMs.toDouble() * progress.coerceIn(0, 1000)) / 1000.0).toLong()
                        posTimeText.text = formatMs(previewMs)
                    }
                }

                override fun onStartTrackingTouch(sb: SeekBar?) {
                    isUserSeeking = true
                }

                override fun onStopTrackingTouch(sb: SeekBar?) {
                    isUserSeeking = false
                    if (durationMs > 0L && sb != null) {
                        val targetMs = ((durationMs.toDouble() * sb.progress.coerceIn(0, 1000)) / 1000.0)
                            .toLong()
                            .coerceIn(0L, durationMs)
                        applyOptimisticSeek(targetMs)
                    }
                }
            })
        }
        mainCol.addView(
            seekBar,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        val timeRow = LinearLayout(this).apply {
            this.orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(6), 0, dp(6), dp(8))
        }
        posTimeText = TextView(this).apply {
            setTextColor(Color.parseColor("#B0B6AA"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            typeface = Typeface.MONOSPACE
            fontFeatureSettings = "tnum"
            maxLines = 1
            includeFontPadding = false
            minWidth = dp(44)
            text = "0:00"
        }
        val timeSpacer = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(0, 1, 1f)
        }
        durTimeText = TextView(this).apply {
            setTextColor(Color.parseColor("#B0B6AA"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            typeface = Typeface.MONOSPACE
            fontFeatureSettings = "tnum"
            gravity = Gravity.END
            maxLines = 1
            includeFontPadding = false
            minWidth = dp(44)
            text = "--:--"
        }
        timeRow.addView(posTimeText)
        timeRow.addView(timeSpacer)
        timeRow.addView(durTimeText)
        mainCol.addView(
            timeRow,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        // Bottom Transport Controls Row (instant optimistic feedback + real service commands)
        val controlsRow = LinearLayout(this).apply {
            this.orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, dp(2), 0, dp(2))
        }

        likeBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_media_heart_outline)
            setColorFilter(Color.WHITE)
            background = roundedBg("#18FFFFFF", 28)
            contentDescription = "Like track"
            layoutParams = LinearLayout.LayoutParams(dp(48), dp(48)).apply { rightMargin = dp(10) }
            setOnClickListener {
                isLiked = !isLiked
                lastOptimisticControlAtMs = SystemClock.elapsedRealtime()
                renderControlStates()
                sendServiceCommand(LowervibeMediaService.ACTION_CMD_LIKE)
            }
        }
        controlsRow.addView(likeBtn)

        val prevBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_media_prev)
            setColorFilter(Color.WHITE)
            background = roundedBg("#18FFFFFF", 28)
            contentDescription = "Previous track"
            layoutParams = LinearLayout.LayoutParams(dp(52), dp(52)).apply { rightMargin = dp(12) }
            setOnClickListener {
                sendServiceCommand(LowervibeMediaService.ACTION_CMD_PREV)
            }
        }
        controlsRow.addView(prevBtn)

        playPauseBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_media_play)
            setColorFilter(Color.parseColor("#0A0B0A"))
            background = roundedBg("#C6FF3D", 34)
            contentDescription = "Play or Pause"
            layoutParams = LinearLayout.LayoutParams(dp(66), dp(66)).apply { rightMargin = dp(12) }
            setOnClickListener {
                val nowPlaying = !isPlaying
                val currentLive = computeLivePositionMs()
                isPlaying = nowPlaying
                positionMs = currentLive
                anchorPositionMs = currentLive
                anchorElapsedMs = if (nowPlaying) SystemClock.elapsedRealtime() else 0L
                lastOptimisticControlAtMs = SystemClock.elapsedRealtime()
                renderControlStates()
                sendServiceCommand(
                    if (nowPlaying) LowervibeMediaService.ACTION_CMD_PLAY
                    else LowervibeMediaService.ACTION_CMD_PAUSE
                )
            }
        }
        controlsRow.addView(playPauseBtn)

        val nextBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_media_next)
            setColorFilter(Color.WHITE)
            background = roundedBg("#18FFFFFF", 28)
            contentDescription = "Next track"
            layoutParams = LinearLayout.LayoutParams(dp(52), dp(52)).apply { rightMargin = dp(10) }
            setOnClickListener {
                sendServiceCommand(LowervibeMediaService.ACTION_CMD_NEXT)
            }
        }
        controlsRow.addView(nextBtn)

        repeatBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_media_repeat_off)
            setColorFilter(Color.WHITE)
            background = roundedBg("#18FFFFFF", 28)
            contentDescription = "Cycle repeat mode"
            layoutParams = LinearLayout.LayoutParams(dp(48), dp(48))
            setOnClickListener {
                repeatMode = when (repeatMode) {
                    "off" -> "all"
                    "all" -> "one"
                    else -> "off"
                }
                lastOptimisticControlAtMs = SystemClock.elapsedRealtime()
                renderControlStates()
                sendServiceCommand(LowervibeMediaService.ACTION_CMD_REPEAT)
            }
        }
        controlsRow.addView(repeatBtn)

        mainCol.addView(
            controlsRow,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )
        root.addView(
            mainCol,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        // Playlist & Queue Explorer Overlay Drawer
        explorerOverlay = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#CC000000"))
            visibility = View.GONE
            setOnClickListener { visibility = View.GONE }
        }
        val sheet = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            background = roundedBg("#101210", 26, "#2AFFFFFF", 1)
            setPadding(dp(18), dp(18), dp(18), dp(18))
            isClickable = true
        }
        val sheetHeader = LinearLayout(this).apply {
            this.orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(10))
        }
        explorerTitleText = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            text = "Lock-Screen Explorer"
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val closeSheetBtn = TextView(this).apply {
            setTextColor(Color.parseColor("#C6FF3D"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            text = "Close"
            setPadding(dp(12), dp(8), dp(6), dp(8))
            setOnClickListener { explorerOverlay.visibility = View.GONE }
        }
        sheetHeader.addView(explorerTitleText)
        sheetHeader.addView(closeSheetBtn)
        sheet.addView(sheetHeader)

        val tabsRow = LinearLayout(this).apply {
            this.orientation = LinearLayout.HORIZONTAL
            setPadding(0, 0, 0, dp(10))
        }
        tabQueueBtn = TextView(this).apply {
            text = "Queue"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                rightMargin = dp(8)
            }
            setOnClickListener {
                explorerTab = "queue"
                renderExplorerContent()
            }
        }
        tabPlaylistsBtn = TextView(this).apply {
            text = "Playlists"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            setOnClickListener {
                explorerTab = "playlists"
                renderExplorerContent()
            }
        }
        tabsRow.addView(tabQueueBtn)
        tabsRow.addView(tabPlaylistsBtn)
        sheet.addView(tabsRow)

        val listScroll = ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        }
        explorerListContainer = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
        }
        listScroll.addView(explorerListContainer)
        sheet.addView(listScroll)

        val sheetHeightPx = (resources.displayMetrics.heightPixels * 0.56f)
            .toInt()
            .coerceIn(dp(300), dp(460))
        explorerOverlay.addView(
            sheet,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, sheetHeightPx, Gravity.BOTTOM).apply {
                setMargins(dp(12), dp(12), dp(12), navBarPx + dp(14))
            }
        )
        root.addView(
            explorerOverlay,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        setContentView(root)
    }

    private fun computeLivePositionMs(): Long {
        if (!isPlaying || anchorElapsedMs <= 0L) {
            return if (durationMs > 0L) positionMs.coerceIn(0L, durationMs) else positionMs.coerceAtLeast(0L)
        }
        val delta = (SystemClock.elapsedRealtime() - anchorElapsedMs).coerceAtLeast(0L)
        val est = anchorPositionMs + delta
        return if (durationMs > 0L) est.coerceIn(0L, durationMs) else est.coerceAtLeast(0L)
    }

    private fun applyOptimisticSeek(targetMs: Long) {
        val clamped = if (durationMs > 0L) targetMs.coerceIn(0L, durationMs) else targetMs.coerceAtLeast(0L)
        positionMs = clamped
        anchorPositionMs = clamped
        anchorElapsedMs = if (isPlaying) SystemClock.elapsedRealtime() else 0L
        pendingSeekTargetMs = clamped
        lastOptimisticControlAtMs = SystemClock.elapsedRealtime()
        syncProgressUi()
        highlightActiveLyric(forceScroll = true)
        sendServiceCommand(LowervibeMediaService.ACTION_CMD_SEEK, clamped)
    }

    private fun renderControlStates() {
        playPauseBtn.setImageResource(if (isPlaying) R.drawable.ic_media_pause else R.drawable.ic_media_play)
        likeBtn.setImageResource(if (isLiked) R.drawable.ic_media_heart_filled else R.drawable.ic_media_heart_outline)
        likeBtn.setColorFilter(Color.parseColor(if (isLiked) "#FF5C75" else "#FFFFFF"))
        repeatBtn.setImageResource(
            when (repeatMode) {
                "one" -> R.drawable.ic_media_repeat_one
                "all" -> R.drawable.ic_media_repeat_all
                else -> R.drawable.ic_media_repeat_off
            }
        )
        repeatBtn.setColorFilter(Color.parseColor(if (repeatMode == "off") "#FFFFFF" else "#C6FF3D"))
    }

    private fun openExplorer(tab: String) {
        explorerTab = tab
        renderExplorerContent()
        explorerOverlay.visibility = View.VISIBLE
    }

    private fun renderExplorerContent() {
        val queueActive = explorerTab == "queue"
        tabQueueBtn.background = roundedBg(if (queueActive) "#C6FF3D" else "#18FFFFFF", 18)
        tabQueueBtn.setTextColor(Color.parseColor(if (queueActive) "#0A0B0A" else "#FFFFFF"))
        tabPlaylistsBtn.background = roundedBg(if (!queueActive) "#C6FF3D" else "#18FFFFFF", 18)
        tabPlaylistsBtn.setTextColor(Color.parseColor(if (!queueActive) "#0A0B0A" else "#FFFFFF"))
        explorerListContainer.removeAllViews()

        if (queueActive) {
            explorerTitleText.text = "Up Next Queue"
            val arr = runCatching { JSONArray(queueJson) }.getOrNull() ?: JSONArray()
            if (arr.length() == 0) {
                addEmptyMessage("No queued songs yet.")
                return
            }
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id")
                val title = obj.optString("title", "Untitled")
                val artist = obj.optString("artist", "LOWERVIBE")
                addExplorerRow(title, artist, id.isNotBlank() && id == currentTrackId) {
                    if (id.isNotBlank()) {
                        sendServiceCommand(LowervibeMediaService.ACTION_CMD_PLAY_TRACK_ID, trackId = id)
                        explorerOverlay.visibility = View.GONE
                    }
                }
            }
        } else {
            explorerTitleText.text = "Your Playlists"
            val arr = runCatching { JSONArray(playlistsJson) }.getOrNull() ?: JSONArray()
            if (arr.length() == 0) {
                addEmptyMessage("No playlists synced yet.")
                return
            }
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val name = obj.optString("name", "Playlist")
                val count = obj.optInt("trackCount", 0)
                val trackIds = obj.optJSONArray("trackIds")
                val firstTrackId = if (trackIds != null && trackIds.length() > 0) trackIds.optString(0) else ""
                val isCurrentPlaylist = firstTrackId.isNotBlank() && firstTrackId == currentTrackId
                addExplorerRow(name, "$count ${if (count == 1) "song" else "songs"}", isCurrentPlaylist) {
                    if (firstTrackId.isNotBlank()) {
                        sendServiceCommand(LowervibeMediaService.ACTION_CMD_PLAY_TRACK_ID, trackId = firstTrackId)
                        explorerOverlay.visibility = View.GONE
                    }
                }
            }
        }
    }

    private fun addEmptyMessage(msg: String) {
        val tv = TextView(this).apply {
            text = msg
            setTextColor(Color.parseColor("#8F9689"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(28), dp(12), dp(28))
        }
        explorerListContainer.addView(tv)
    }

    private fun addExplorerRow(title: String, subtitle: String, active: Boolean, onClick: () -> Unit) {
        val row = LinearLayout(this).apply {
            this.orientation = LinearLayout.VERTICAL
            background = roundedBg(
                if (active) "#24C6FF3D" else "#12FFFFFF",
                16,
                if (active) "#66C6FF3D" else null
            )
            setPadding(dp(14), dp(12), dp(14), dp(12))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(8)
            }
            setOnClickListener { onClick() }
        }
        val t = TextView(this).apply {
            text = title
            setTextColor(Color.parseColor(if (active) "#C6FF3D" else "#FFFFFF"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        val s = TextView(this).apply {
            text = subtitle
            setTextColor(Color.parseColor("#9DA397"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        row.addView(t)
        row.addView(s)
        explorerListContainer.addView(row)
    }

    private fun refreshFromPrefs(forceFullSync: Boolean = false) {
        val prefs = getSharedPreferences(LowervibeMediaService.PREFS_NAME, Context.MODE_PRIVATE)
        val nextTrackId = prefs.getString("trackId", "").orEmpty()
        val trackChanged = nextTrackId != currentTrackId
        val withinOptimisticWindow =
            !forceFullSync && !trackChanged && (SystemClock.elapsedRealtime() - lastOptimisticControlAtMs) < 900L

        currentTrackId = nextTrackId
        titleText.text = prefs.getString("title", "LOWERVIBE").orEmpty().ifBlank { "LOWERVIBE" }
        artistText.text = prefs.getString("artist", "LOWERVIBE Music").orEmpty().ifBlank { "LOWERVIBE Music" }
        currentArtworkUrl = prefs.getString("artworkUrl", "").orEmpty()
        queueJson = prefs.getString("queueJson", "[]").orEmpty()
        playlistsJson = prefs.getString("playlistsJson", "[]").orEmpty()

        if (!withinOptimisticWindow) {
            isPlaying = prefs.getBoolean("isPlaying", false)
            isLiked = prefs.getBoolean("isLiked", false)
            repeatMode = prefs.getString("repeatMode", "off").orEmpty().ifBlank { "off" }
        }

        val nextDurationMs = prefs.getLong("durationMs", 0L).coerceAtLeast(0L)
        if (nextDurationMs > 0L || trackChanged) {
            durationMs = nextDurationMs
        }

        // Only update anchor/position when user isn't dragging seekBar and it's not a stale lyric-only ping
        if (!isUserSeeking) {
            val savedPosMs = prefs.getLong("positionMs", 0L).coerceAtLeast(0L)
            val savedAnchorPosMs = prefs.getLong("positionAnchorTrackMs", savedPosMs).coerceAtLeast(0L)
            val savedAnchorElapsedMs = prefs.getLong("positionAnchorElapsedMs", 0L).coerceAtLeast(0L)
            val nowElapsed = SystemClock.elapsedRealtime()

            val effectiveIncomingPos = if (isPlaying && savedAnchorElapsedMs > 0L && savedAnchorElapsedMs <= nowElapsed) {
                val est = savedAnchorPosMs + (nowElapsed - savedAnchorElapsedMs)
                if (durationMs > 0L) est.coerceIn(0L, durationMs) else est.coerceAtLeast(0L)
            } else {
                if (durationMs > 0L) savedPosMs.coerceIn(0L, durationMs) else savedPosMs.coerceAtLeast(0L)
            }

            if (trackChanged || forceFullSync || !isPlaying) {
                positionMs = effectiveIncomingPos
                anchorPositionMs = if (isPlaying && savedAnchorElapsedMs > 0L) savedAnchorPosMs else effectiveIncomingPos
                anchorElapsedMs = if (isPlaying) {
                    if (savedAnchorElapsedMs in 1..nowElapsed) savedAnchorElapsedMs else nowElapsed
                } else {
                    0L
                }
                pendingSeekTargetMs = -1L
            } else if (!withinOptimisticWindow) {
                val localLive = computeLivePositionMs()
                val diffMs = kotlin.math.abs(effectiveIncomingPos - localLive)
                // Accept large corrections (real seek / track buffer) immediately, ignore minor stale jitter
                if (diffMs > 1800L) {
                    positionMs = effectiveIncomingPos
                    anchorPositionMs = effectiveIncomingPos
                    anchorElapsedMs = nowElapsed
                    pendingSeekTargetMs = -1L
                } else if (pendingSeekTargetMs >= 0L && kotlin.math.abs(effectiveIncomingPos - pendingSeekTargetMs) < 1200L) {
                    pendingSeekTargetMs = -1L
                }
            }
        }

        val rawLyrics = prefs.getString("lyricsJson", "[]").orEmpty()
        val parsed = ArrayList<LyricEntry>()
        runCatching {
            val arr = JSONArray(rawLyrics)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val tMs = obj.optLong("t", -1L)
                val lText = obj.optString("l", "").trim()
                if (tMs >= 0L && lText.isNotEmpty()) {
                    parsed.add(LyricEntry(tMs, lText))
                }
            }
        }
        val sortedLyrics = parsed.sortedBy { it.timeMs }

        if (trackChanged) {
            manualScrollPaused = false
            syncLyricsBtn.visibility = View.GONE
            mainHandler.removeCallbacks(resumeAutoScrollRunnable)
            lastHighlightedLyricIdx = -2
            lastRenderedWordStep = -1
        }

        if (sortedLyrics != lyricEntries || trackChanged || lyricsContainer.childCount == 0) {
            lyricEntries = sortedLyrics
            lastHighlightedLyricIdx = -2
            lastRenderedWordStep = -1
            needsInitialLyricScroll = true
            rebuildLyricsView()
        }

        renderControlStates()
        syncProgressUi()
        highlightActiveLyric(forceScroll = needsInitialLyricScroll)
        loadArtworkIfNeeded(currentArtworkUrl)
        if (explorerOverlay.visibility == View.VISIBLE) {
            renderExplorerContent()
        }
    }

    private fun updateLockPermissionBanner() {
        val overlayOk = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)
        val fsiOk = if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.canUseFullScreenIntent() == true
        } else {
            true
        }
        lockPermBanner.visibility = if (overlayOk || fsiOk) View.GONE else View.VISIBLE
    }

    private fun openLockScreenPermissionSettings() {
        val permsIntent = Intent(this, LowervibePermissionsActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        if (runCatching { startActivity(permsIntent) }.isSuccess) return
        if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            if (nm != null && !nm.canUseFullScreenIntent()) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:$packageName")
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                if (runCatching { startActivity(intent) }.isSuccess) return
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
            runCatching { startActivity(intent) }
        }
    }

    private fun rebuildLyricsView() {
        lyricsContainer.removeAllViews()
        lastRenderedWordStep = -1
        if (lyricEntries.isEmpty()) {
            lyricStatusText.text = "READY"
            val empty = TextView(this).apply {
                text = "Lyrics not added yet.\n\nOnly verified time-synced lyrics appear here automatically when available."
                setTextColor(Color.parseColor("#B30A0B0A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                gravity = Gravity.CENTER
                setPadding(dp(16), dp(24), dp(16), dp(16))
            }
            lyricsContainer.addView(empty)
            return
        }
        lyricStatusText.text = "SYNCED · ${lyricEntries.size}"
        lyricEntries.forEachIndexed { idx, entry ->
            val tv = TextView(this).apply {
                tag = idx
                text = entry.text
                setTextColor(Color.parseColor("#000000"))
                alpha = 0.55f
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                setLineSpacing(dp(2).toFloat(), 1.15f)
                setPadding(dp(14), dp(10), dp(14), dp(10))
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    bottomMargin = dp(6)
                }
                setOnClickListener {
                    manualScrollPaused = false
                    syncLyricsBtn.visibility = View.GONE
                    mainHandler.removeCallbacks(resumeAutoScrollRunnable)
                    applyOptimisticSeek(entry.timeMs)
                }
            }
            lyricsContainer.addView(tv)
        }
    }

    private fun scrollToActiveLyric(activeIdx: Int) {
        if (activeIdx < 0 || activeIdx >= lyricsContainer.childCount) return
        lyricsScroll.post {
            val tv = lyricsContainer.getChildAt(activeIdx) ?: return@post
            val scrollHeight = lyricsScroll.height
            if (scrollHeight <= 0) {
                lyricsContainer.postDelayed({ scrollToActiveLyric(activeIdx) }, 60L)
                return@post
            }
            val focalY = (tv.top - (scrollHeight * 0.36f).toInt()).coerceAtLeast(0)
            lyricsScroll.smoothScrollTo(0, focalY)
            needsInitialLyricScroll = false
        }
    }

    private fun highlightActiveLyric(forceScroll: Boolean = false) {
        if (lyricEntries.isEmpty()) return
        val livePos = computeLivePositionMs()
        val target = livePos + 80L
        var activeIdx = -1
        for (i in lyricEntries.indices) {
            if (lyricEntries[i].timeMs <= target) activeIdx = i else break
        }
        if (activeIdx < 0) activeIdx = 0

        // Compute word-by-word highlight step inside active line
        var wordStep = 0
        val line = lyricEntries.getOrNull(activeIdx)
        if (line != null) {
            val nextTime = if (activeIdx + 1 < lyricEntries.size) {
                lyricEntries[activeIdx + 1].timeMs
            } else {
                maxOf(durationMs, line.timeMs + 4500L)
            }
            val span = (nextTime - line.timeMs).coerceIn(1200L, 18000L)
            val progress = ((livePos - line.timeMs).toFloat() / span.toFloat()).coerceIn(0f, 1f)
            val words = line.text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
            wordStep = if (words.isEmpty()) 0 else (progress * words.size).toInt().coerceIn(0, words.size)
        }

        if (!forceScroll && activeIdx == lastHighlightedLyricIdx && wordStep == lastRenderedWordStep) return
        val lineChanged = activeIdx != lastHighlightedLyricIdx
        lastHighlightedLyricIdx = activeIdx
        lastRenderedWordStep = wordStep

        val boldTypeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        for (i in 0 until lyricsContainer.childCount) {
            val tv = lyricsContainer.getChildAt(i) as? TextView ?: continue
            val entry = lyricEntries.getOrNull(i) ?: continue
            val isActive = i == activeIdx
            val dist = kotlin.math.abs(i - activeIdx)

            if (isActive) {
                val words = entry.text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
                if (words.isNotEmpty()) {
                    val ssb = SpannableStringBuilder()
                    var cursor = 0
                    words.forEachIndexed { wIdx, word ->
                        if (wIdx > 0) {
                            ssb.append(' ')
                            cursor += 1
                        }
                        ssb.append(word)
                        val color = if (wIdx <= wordStep) Color.parseColor("#000000") else Color.parseColor("#8F0A0B0A")
                        ssb.setSpan(
                            ForegroundColorSpan(color),
                            cursor,
                            cursor + word.length,
                            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
                        )
                        if (wIdx <= wordStep) {
                            ssb.setSpan(
                                StyleSpan(Typeface.BOLD),
                                cursor,
                                cursor + word.length,
                                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
                            )
                        }
                        cursor += word.length
                    }
                    tv.text = ssb
                } else {
                    tv.text = "♪"
                }
                tv.typeface = boldTypeface
                tv.alpha = 1f
                tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16.5f)
                tv.background = activeLyricBg
                if ((lineChanged || forceScroll) && !manualScrollPaused) {
                    scrollToActiveLyric(i)
                }
            } else {
                tv.text = entry.text
                tv.typeface = boldTypeface
                tv.setTextColor(Color.parseColor("#000000"))
                tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, if (dist == 1) 15f else 14f)
                tv.alpha = when {
                    i < activeIdx -> when (dist) {
                        1 -> 0.44f
                        2 -> 0.28f
                        else -> 0.18f
                    }
                    else -> when (dist) {
                        1 -> 0.72f
                        2 -> 0.46f
                        else -> 0.28f
                    }
                }
                tv.background = null
            }
        }
    }

    private fun syncProgressUi() {
        val hasValidDuration = durationMs > 0L
        seekBar.isEnabled = hasValidDuration
        if (!isUserSeeking) {
            if (hasValidDuration) {
                val safePos = positionMs.coerceIn(0L, durationMs)
                val progress = ((safePos.toDouble() / durationMs.toDouble()) * 1000.0)
                    .toInt()
                    .coerceIn(0, 1000)
                seekBar.progress = progress
                posTimeText.text = formatMs(safePos)
                durTimeText.text = formatMs(durationMs)
            } else {
                seekBar.progress = 0
                posTimeText.text = formatMs(positionMs.coerceAtLeast(0L))
                durTimeText.text = "--:--"
            }
        }
    }

    private fun updateClock() {
        val now = Date()
        val timeLabel = SimpleDateFormat("HH:mm", Locale.getDefault()).format(now)
        if (timeLabel != lastClockMinute) {
            lastClockMinute = timeLabel
            clockText.text = timeLabel
            dateText.text = "${SimpleDateFormat("EEE, MMM d", Locale.getDefault()).format(now).uppercase()} · LOWERVIBE"
        }
    }

    private fun formatMs(ms: Long): String {
        val totalSec = (ms / 1000L).coerceAtLeast(0L)
        val mins = totalSec / 60L
        val secs = totalSec % 60L
        return String.format(Locale.US, "%d:%02d", mins, secs)
    }

    private fun loadArtworkIfNeeded(url: String) {
        val trackIdSnapshot = currentTrackId
        val targetKey = LowervibeArtworkCache.keyFor(url, trackIdSnapshot)

        // 1. Instant offline load from memory or disk cache
        val cached = LowervibeArtworkCache.loadCachedOnly(
            this,
            url,
            trackIdSnapshot,
            allowAnyLastCover = url.isBlank() && trackIdSnapshot.isBlank()
        )
        if (cached != null) {
            if (lastLoadedArtworkKey != targetKey) {
                lastLoadedArtworkKey = targetKey
                artworkView.setImageBitmap(cached)
            }
            return
        }

        // 2. If truly no URL or cached file exists yet, show launcher icon only if nothing is loaded for this track
        if (url.isBlank()) {
            if (lastLoadedArtworkKey.isEmpty()) {
                artworkView.setImageResource(R.drawable.ic_launcher)
            }
            return
        }

        if (targetKey == lastLoadedArtworkKey || targetKey == artworkFetchInFlightKey) return
        artworkFetchInFlightKey = targetKey
        ioExecutor.execute {
            val bmp = LowervibeArtworkCache.fetchAndCache(applicationContext, url, trackIdSnapshot)
            mainHandler.post {
                if (artworkFetchInFlightKey == targetKey) {
                    artworkFetchInFlightKey = ""
                }
                if (bmp != null && (url == currentArtworkUrl || trackIdSnapshot == currentTrackId)) {
                    lastLoadedArtworkKey = targetKey
                    artworkView.setImageBitmap(bmp)
                }
            }
        }
    }

    private fun sendServiceCommand(action: String, seekMs: Long? = null, trackId: String? = null) {
        val intent = Intent(this, LowervibeMediaService::class.java).apply {
            this.action = action
            if (seekMs != null) putExtra(LowervibeMediaService.EXTRA_POSITION_MS, seekMs.toString())
            if (trackId != null) putExtra(LowervibeMediaService.EXTRA_TRACK_ID, trackId)
        }
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        }.onFailure {
            runCatching { startService(intent) }
        }
    }
}
