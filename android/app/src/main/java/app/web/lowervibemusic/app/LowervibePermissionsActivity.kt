package app.web.lowervibemusic.app

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Native Android interactive App Permissions & Display Over Other Apps screen.
 * Allows users inside the installed APK to inspect live OS permission status and
 * grant Notifications, Location, Audio, Photos/Videos, Display Over Other Apps,
 * and Full-Screen Lock-Screen Player permissions directly.
 */
class LowervibePermissionsActivity : Activity() {

    companion object {
        private const val REQ_SINGLE_PERM = 401
        private const val REQ_ALL_MISSING = 402
    }

    private lateinit var summaryText: TextView
    private lateinit var listContainer: LinearLayout

    private data class PermItem(
        val title: String,
        val subtitle: String,
        val granted: Boolean,
        val isSpecial: Boolean,
        val onAction: () -> Unit
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.parseColor("#0A0B0A")
        window.navigationBarColor = Color.parseColor("#0A0B0A")
        buildUi()
        renderPermissions()
    }

    override fun onResume() {
        super.onResume()
        renderPermissions()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_SINGLE_PERM || requestCode == REQ_ALL_MISSING) {
            renderPermissions()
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

    private fun buildUi() {
        val statusResId = resources.getIdentifier("status_bar_height", "dimen", "android")
        val statusBarPx = if (statusResId > 0) resources.getDimensionPixelSize(statusResId) else dp(24)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0A0B0A"))
            setPadding(dp(18), statusBarPx + dp(12), dp(18), dp(20))
        }

        // Header bar
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(14))
        }

        val backBtn = TextView(this).apply {
            text = "←"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundedBg("#181C18", 14, "#2A312A")
            layoutParams = LinearLayout.LayoutParams(dp(44), dp(44)).apply {
                rightMargin = dp(12)
            }
            setOnClickListener { finish() }
        }
        header.addView(backBtn)

        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        titleCol.addView(TextView(this).apply {
            text = "App Permissions"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        })
        titleCol.addView(TextView(this).apply {
            val appLabel = if (BuildConfig.IS_CREATOR_APP) "LOWERVIBE Creator" else "LOWERVIBE"
            text = "$appLabel · v${BuildConfig.VERSION_NAME}"
            setTextColor(Color.parseColor("#9EA89E"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        })
        header.addView(titleCol)
        root.addView(header)

        summaryText = TextView(this).apply {
            setTextColor(Color.parseColor("#C6FF3D"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = roundedBg("#141911", 16, "#2E421B")
            setPadding(dp(14), dp(12), dp(14), dp(12))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(12)
            }
        }
        root.addView(summaryText)

        val scroll = ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            isVerticalScrollBarEnabled = false
        }
        listContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        scroll.addView(listContainer)
        root.addView(scroll)

        // Bottom actions
        val allowAllBtn = TextView(this).apply {
            text = "Allow Missing Runtime Permissions"
            setTextColor(Color.parseColor("#0A0B0A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundedBg("#C6FF3D", 16)
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(12)
            }
            setOnClickListener { requestAllMissingRuntimePermissions() }
        }
        root.addView(allowAllBtn)

        val appInfoBtn = TextView(this).apply {
            text = "Open Android App Info & System Permissions"
            setTextColor(Color.parseColor("#D8E0D4"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundedBg("#161A16", 14, "#2A312A")
            setPadding(dp(14), dp(12), dp(14), dp(12))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(8)
            }
            setOnClickListener { openSystemAppInfo() }
        }
        root.addView(appInfoBtn)

        setContentView(root)
    }

    private fun hasPerm(perm: String): Boolean {
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
    }

    private fun buildItems(): List<PermItem> {
        val notifGranted = LowervibeNotificationHelper.hasNotificationPermission(applicationContext)
        val locGranted = hasPerm(Manifest.permission.ACCESS_FINE_LOCATION) ||
            hasPerm(Manifest.permission.ACCESS_COARSE_LOCATION)
        val audioGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            hasPerm(Manifest.permission.READ_MEDIA_AUDIO)
        } else {
            hasPerm(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        val mediaGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            hasPerm(Manifest.permission.READ_MEDIA_IMAGES) && hasPerm(Manifest.permission.READ_MEDIA_VIDEO)
        } else {
            hasPerm(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        val overlayGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(this)
        } else {
            true
        }
        val fullScreenGranted = if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.canUseFullScreenIntent() == true
        } else {
            true
        }

        val items = mutableListOf(
            PermItem(
                title = "Display Over Other Apps",
                subtitle = "Required to show the big full-screen player over your lock screen while playing.",
                granted = overlayGranted,
                isSpecial = true,
                onAction = { openOverlaySettings() }
            ),
            PermItem(
                title = "Full-Screen Lock-Screen Alerts",
                subtitle = "Wakes the full-screen LOWERVIBE player automatically when the screen locks.",
                granted = fullScreenGranted,
                isSpecial = true,
                onAction = { openFullScreenIntentSettings() }
            ),
            PermItem(
                title = "Notifications",
                subtitle = "Shows live media controls, release alerts, and offline reminders.",
                granted = notifGranted,
                isSpecial = false,
                onAction = {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !notifGranted) {
                        runCatching {
                            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_SINGLE_PERM)
                        }
                    } else {
                        openNotificationSettings()
                    }
                }
            ),
            PermItem(
                title = "Location",
                subtitle = "Detects your real city and country for charts and regional music.",
                granted = locGranted,
                isSpecial = false,
                onAction = {
                    if (!locGranted) {
                        runCatching {
                            requestPermissions(
                                arrayOf(
                                    Manifest.permission.ACCESS_COARSE_LOCATION,
                                    Manifest.permission.ACCESS_FINE_LOCATION
                                ),
                                REQ_SINGLE_PERM
                            )
                        }
                    } else {
                        openSystemAppInfo()
                    }
                }
            ),
            PermItem(
                title = "Music & Device Audio",
                subtitle = "Lets you play offline songs saved on your phone inside Offline Playing.",
                granted = audioGranted,
                isSpecial = false,
                onAction = {
                    if (!audioGranted) {
                        val perms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            arrayOf(Manifest.permission.READ_MEDIA_AUDIO)
                        } else {
                            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
                        }
                        runCatching { requestPermissions(perms, REQ_SINGLE_PERM) }
                    } else {
                        openSystemAppInfo()
                    }
                }
            ),
            PermItem(
                title = "Photos & Videos",
                subtitle = "Used for uploading cover artwork, profile photos, and canvas clips.",
                granted = mediaGranted,
                isSpecial = false,
                onAction = {
                    if (!mediaGranted) {
                        val perms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            arrayOf(
                                Manifest.permission.READ_MEDIA_IMAGES,
                                Manifest.permission.READ_MEDIA_VIDEO
                            )
                        } else {
                            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
                        }
                        runCatching { requestPermissions(perms, REQ_SINGLE_PERM) }
                    } else {
                        openSystemAppInfo()
                    }
                }
            )
        )
        return items
    }

    private fun renderPermissions() {
        val items = buildItems()
        val grantedCount = items.count { it.granted }
        summaryText.text = if (grantedCount == items.size) {
            "All $grantedCount/${items.size} permissions are active — full background & lock-screen features enabled."
        } else {
            "$grantedCount/${items.size} permissions active · Tap any item marked Allow to turn it on."
        }

        listContainer.removeAllViews()
        for (item in items) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = roundedBg(
                    if (item.granted) "#131712" else "#151815",
                    18,
                    if (item.granted) "#2F4A1E" else "#262C26"
                )
                setPadding(dp(14), dp(14), dp(14), dp(14))
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    bottomMargin = dp(10)
                }
                setOnClickListener { item.onAction() }
            }

            val textCol = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                    rightMargin = dp(12)
                }
            }
            textCol.addView(TextView(this).apply {
                text = item.title
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            })
            textCol.addView(TextView(this).apply {
                text = item.subtitle
                setTextColor(Color.parseColor("#9AA39A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
                setPadding(0, dp(3), 0, 0)
            })
            card.addView(textCol)

            val pill = TextView(this).apply {
                text = if (item.granted) "Granted" else if (item.isSpecial) "Settings" else "Allow"
                setTextColor(if (item.granted) Color.parseColor("#C6FF3D") else Color.parseColor("#0A0B0A"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                background = roundedBg(
                    if (item.granted) "#223318" else "#C6FF3D",
                    12,
                    if (item.granted) "#3D6324" else null
                )
                setPadding(dp(12), dp(8), dp(12), dp(8))
                setOnClickListener { item.onAction() }
            }
            card.addView(pill)

            listContainer.addView(card)
        }
    }

    private fun requestAllMissingRuntimePermissions() {
        val missing = ArrayList<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!hasPerm(Manifest.permission.POST_NOTIFICATIONS)) missing.add(Manifest.permission.POST_NOTIFICATIONS)
            if (!hasPerm(Manifest.permission.READ_MEDIA_AUDIO)) missing.add(Manifest.permission.READ_MEDIA_AUDIO)
            if (!hasPerm(Manifest.permission.READ_MEDIA_IMAGES)) missing.add(Manifest.permission.READ_MEDIA_IMAGES)
            if (!hasPerm(Manifest.permission.READ_MEDIA_VIDEO)) missing.add(Manifest.permission.READ_MEDIA_VIDEO)
        } else {
            if (!hasPerm(Manifest.permission.READ_EXTERNAL_STORAGE)) missing.add(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        if (!hasPerm(Manifest.permission.ACCESS_FINE_LOCATION) && !hasPerm(Manifest.permission.ACCESS_COARSE_LOCATION)) {
            missing.add(Manifest.permission.ACCESS_COARSE_LOCATION)
            missing.add(Manifest.permission.ACCESS_FINE_LOCATION)
        }

        if (missing.isNotEmpty()) {
            runCatching { requestPermissions(missing.distinct().toTypedArray(), REQ_ALL_MISSING) }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            openOverlaySettings()
        } else if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            if (nm != null && !nm.canUseFullScreenIntent()) {
                openFullScreenIntentSettings()
            } else {
                openSystemAppInfo()
            }
        } else {
            openSystemAppInfo()
        }
    }

    private fun openOverlaySettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { startActivity(intent) }.onFailure { openSystemAppInfo() }
        }
    }

    private fun openFullScreenIntentSettings() {
        if (Build.VERSION.SDK_INT >= 34) {
            val intent = Intent(
                Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                Uri.parse("package:$packageName")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { startActivity(intent) }.onFailure { openOverlaySettings() }
        } else {
            openOverlaySettings()
        }
    }

    private fun openNotificationSettings() {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        } else {
            Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:$packageName")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }
        runCatching { startActivity(intent) }.onFailure { openSystemAppInfo() }
    }

    private fun openSystemAppInfo() {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:$packageName")
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { startActivity(intent) }
    }
}
