package app.web.lowervibemusic.app

import android.Manifest
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.provider.MediaStore
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.animation.AccelerateDecelerateInterpolator
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.io.FilterInputStream
import java.io.InputStream
import java.util.concurrent.Executors

class MainActivity : Activity() {

    companion object {
        @Volatile
        var isUiAlive: Boolean = false
        private const val DEVICE_AUDIO_PATH_PREFIX = "/__lv_device_audio/"
        private const val REQ_NOTIF_PERM = 101
        private const val REQ_PICK_AUDIO_PERM = 102
        private const val REQ_SCAN_AUDIO_PERM = 103
        private const val REQ_FILE_CHOOSER = 104
        private const val REQ_STARTUP_ALL_PERMS = 105
        private const val REQ_LOCATION_PERM = 106
        private const val REQ_MEDIA_UPLOAD_PERM = 107
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private var splashOverlay: FrameLayout? = null
    private var splashAnimSet: AnimatorSet? = null
    private var splashDismissed = false
    private var startupPermsRequestedThisLaunch = false
    @Volatile
    private var permissionRequestInFlight = false
    private var pendingFileAcceptTypes: Array<String> = emptyArray()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var authPopupDialog: Dialog? = null
    private var authPopupWebView: WebView? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val scanExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    private var activeOrigin: String = "https://lowervibemusic.web.app"
    private var retriedOfflineCache: Boolean = false

    @Volatile
    private var offlineBundleMode: Boolean = false
    private var offlineReloadAttempts: Int = 0
    private var networkCallbackRegistered: Boolean = false

    @Volatile
    private var pendingGoogleAuthResultJson: String? = null

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            offlineBundleMode = false
            offlineReloadAttempts = 0
            retriedOfflineCache = false
            LowervibeNotificationHelper.triggerImmediateSyncAsync(applicationContext)
            mainHandler.post {
                if (::webView.isInitialized && isUiAlive && !isFinishing && !isDestroyed) {
                    runCatching { webView.settings.cacheMode = WebSettings.LOAD_DEFAULT }
                    safeEvalJs("window.__lvOnNativeNetworkOnline && window.__lvOnNativeNetworkOnline();")
                }
            }
        }

        override fun onLost(network: Network) {
            if (!isNetworkConnected() && hasBundledOfflineWebAssets()) {
                offlineBundleMode = true
            }
        }
    }

    private fun isNetworkConnected(): Boolean {
        return runCatching {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val net = cm.activeNetwork ?: return false
                val caps = cm.getNetworkCapabilities(net) ?: return false
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            } else {
                @Suppress("DEPRECATION")
                cm.activeNetworkInfo?.isConnected == true
            }
        }.getOrDefault(false)
    }

    private fun safeEvalJs(js: String) {
        if (!::webView.isInitialized || !isUiAlive || isFinishing || isDestroyed) return
        runCatching {
            webView.post {
                if (::webView.isInitialized && isUiAlive && !isFinishing && !isDestroyed) {
                    runCatching { webView.evaluateJavascript(js, null) }
                }
            }
        }
    }

    private fun isAllowedLowervibeHost(host: String): Boolean {
        return host == "lowervibemusic.web.app" ||
            host == "lowervibemusic.firebaseapp.com" ||
            host.endsWith(".web.app") ||
            host.endsWith(".firebaseapp.com") ||
            host.endsWith(".run.app")
    }

    private fun isTrustedGoogleAuthHost(host: String): Boolean {
        return isAllowedLowervibeHost(host) ||
            host == "accounts.google.com" ||
            host == "accounts.youtube.com" ||
            host == "oauthaccountmanager.googleapis.com" ||
            host == "apis.google.com" ||
            host == "myaccount.google.com" ||
            host.endsWith(".google.com") ||
            host.endsWith(".gstatic.com") ||
            host.endsWith(".googleusercontent.com") ||
            host.endsWith(".googleapis.com")
    }

    private fun buildCleanMobileChromeUserAgent(rawUa: String, includeAppSuffix: Boolean = true): String {
        val stripped = rawUa
            .replace("; wv)", ")")
            .replace("; wv;", ";")
            .replace("; wv", "")
            .replace(Regex("\\bVersion/\\d+\\.\\d+\\s*"), "")
            .replace(Regex("\\s{2,}"), " ")
            .trim()
        return if (includeAppSuffix) "$stripped LowervibeAndroidAPK/${BuildConfig.VERSION_NAME}" else stripped
    }

    private fun resolveExternalBrowserPackage(): String? {
        val probeIntent = Intent(Intent.ACTION_VIEW, Uri.parse("https://lowervibemusic.web.app/auth/apk-google")).apply {
            addCategory(Intent.CATEGORY_BROWSABLE)
        }
        val candidates = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            packageManager.queryIntentActivities(
                probeIntent,
                PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong())
            )
        } else {
            @Suppress("DEPRECATION")
            packageManager.queryIntentActivities(probeIntent, PackageManager.MATCH_DEFAULT_ONLY)
        }
        val availablePackages = candidates
            .mapNotNull { it.activityInfo?.packageName }
            .filter { it.isNotBlank() && it != packageName }
            .distinct()

        val preferredOrder = listOf(
            "com.android.chrome",
            "com.chrome.beta",
            "com.chrome.dev",
            "com.chrome.canary",
            "com.sec.android.app.sbrowser",
            "org.mozilla.firefox",
            "com.microsoft.emmx",
            "com.brave.browser",
            "com.opera.browser",
            "com.opera.mini.native"
        )
        for (pkg in preferredOrder) {
            if (availablePackages.contains(pkg)) return pkg
        }
        return availablePackages.firstOrNull()
    }

    fun startNativeGoogleLogin(originUrl: String, nonce: String, isAdminHint: Boolean) {
        val cleanOrigin = originUrl.trim().trimEnd('/').let { raw ->
            if (raw.startsWith("https://") || raw.startsWith("http://")) raw else activeOrigin.trimEnd('/')
        }
        val authUrl = buildString {
            append(cleanOrigin)
            append("/auth/apk-google?nonce=")
            append(Uri.encode(nonce))
            append("&pkg=")
            append(Uri.encode(packageName))
            if (isAdminHint) {
                append("&admin=1")
            }
        }
        runOnUiThread {
            val viewIntent = Intent(Intent.ACTION_VIEW, Uri.parse(authUrl)).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                putExtra("com.android.browser.application_id", packageName)
                putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.parseColor("#0A0B0A"))
                putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 1)
                putExtra("android.support.customtabs.extra.ENABLE_URLBAR_HIDING", false)
            }
            val browserPkg = resolveExternalBrowserPackage()
            if (browserPkg != null) {
                viewIntent.setPackage(browserPkg)
            }
            val launched = runCatching {
                startActivity(viewIntent)
                true
            }.getOrElse {
                if (browserPkg != null) {
                    viewIntent.setPackage(null)
                    runCatching {
                        startActivity(viewIntent)
                        true
                    }.getOrDefault(false)
                } else {
                    false
                }
            }
            if (!launched) {
                val errJson = JSONObject().apply {
                    put("nonce", nonce)
                    put("error", "No external browser found to complete Google Sign-In. Please install Google Chrome.")
                }.toString()
                pendingGoogleAuthResultJson = errJson
                dispatchPendingGoogleAuthToJs()
            }
        }
    }

    fun consumePendingGoogleAuthResult(): String {
        val current = pendingGoogleAuthResultJson ?: ""
        pendingGoogleAuthResultJson = null
        return current
    }

    private fun handleIntentIfGoogleCallback(incoming: Intent?): Boolean {
        val uri = incoming?.data ?: return false
        val isCustomSchemeCallback = uri.scheme.equals("lowervibe", ignoreCase = true) &&
            uri.host.equals("auth-callback", ignoreCase = true)
        val isHttpsAppLinkCallback = uri.scheme.equals("https", ignoreCase = true) &&
            uri.host.equals("lowervibemusic.web.app", ignoreCase = true) &&
            uri.path?.startsWith("/auth/apk-callback") == true
        if (!isCustomSchemeCallback && !isHttpsAppLinkCallback) {
            return false
        }
        val payload = JSONObject().apply {
            put("nonce", uri.getQueryParameter("nonce").orEmpty())
            put("idToken", uri.getQueryParameter("idToken").orEmpty())
            put("accessToken", uri.getQueryParameter("accessToken").orEmpty())
            put("error", uri.getQueryParameter("error").orEmpty())
        }.toString()
        pendingGoogleAuthResultJson = payload
        dispatchPendingGoogleAuthToJs()
        return true
    }

    private fun dispatchPendingGoogleAuthToJs() {
        val payload = pendingGoogleAuthResultJson ?: return
        val js = "window.__lvOnNativeGoogleAuthResult && window.__lvOnNativeGoogleAuthResult(${JSONObject.quote(payload)});"
        safeEvalJs(js)
    }

    fun requestNotificationPermissionIfNeeded() {
        if (!startupPermsRequestedThisLaunch) {
            requestAllStartupPermissions()
            return
        }
        runOnUiThread {
            if (permissionRequestInFlight) return@runOnUiThread
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                runCatching {
                    if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED
                    ) {
                        permissionRequestInFlight = true
                        LowervibePermissionsActivity.markPermissionRequested(this, Manifest.permission.POST_NOTIFICATIONS)
                        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF_PERM)
                    }
                }.onFailure {
                    permissionRequestInFlight = false
                }
            }
        }
    }

    private fun hasLocationPermission(): Boolean {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    }

    fun getPermissionStatusJson(): String {
        val notifOk = LowervibeNotificationHelper.hasNotificationPermission(applicationContext)
        val locOk = hasLocationPermission()
        val audioOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) == PackageManager.PERMISSION_GRANTED
        } else {
            checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
        val visualSelectedOk = Build.VERSION.SDK_INT >= 34 &&
            checkSelfPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) == PackageManager.PERMISSION_GRANTED
        val imagesOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            checkSelfPermission(Manifest.permission.READ_MEDIA_IMAGES) == PackageManager.PERMISSION_GRANTED || visualSelectedOk
        } else {
            checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
        val videoOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            checkSelfPermission(Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED || visualSelectedOk
        } else {
            checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
        val overlayOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(this)
        } else {
            true
        }
        val fullScreenIntentOk = if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.canUseFullScreenIntent() == true
        } else {
            true
        }
        return JSONObject().apply {
            put("notifications", notifOk)
            put("location", locOk)
            put("audio", audioOk)
            put("images", imagesOk)
            put("video", videoOk)
            put("overlay", overlayOk)
            put("fullScreenIntent", fullScreenIntentOk)
            put("lockScreenReady", overlayOk || fullScreenIntentOk)
            put("isCreatorApp", BuildConfig.IS_CREATOR_APP)
        }.toString()
    }

    fun dispatchPermissionStatusToJs() {
        val statusJson = getPermissionStatusJson()
        safeEvalJs("window.__lvOnNativePermissionsChanged && window.__lvOnNativePermissionsChanged(${JSONObject.quote(statusJson)});")
    }

    fun openPermissionsSettings() {
        runOnUiThread {
            val intent = Intent(this, LowervibePermissionsActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            runCatching { startActivity(intent) }.onFailure { openSystemAppInfo() }
        }
    }

    fun openSystemAppInfo() {
        runOnUiThread {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:$packageName")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { startActivity(intent) }
        }
    }

    private fun promptOverlayOnceAfterInstall() {
        val prefs = getSharedPreferences("lowervibe_perms_prefs", Context.MODE_PRIVATE)
        if (prefs.getBoolean("overlay_onboarding_shown_v1", false)) return
        val needsOverlay = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)
        val needsFsi = if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm != null && !nm.canUseFullScreenIntent()
        } else {
            false
        }
        if (needsOverlay || needsFsi) {
            prefs.edit().putBoolean("overlay_onboarding_shown_v1", true).apply()
            mainHandler.postDelayed({
                if (isUiAlive && !isFinishing && !isDestroyed) {
                    openPermissionsSettings()
                }
            }, 600L)
        }
    }

    fun requestLockScreenPermissions() {
        runOnUiThread {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) {
                runCatching { requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF_PERM) }
            }
            val needsOverlay = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)
            val needsFsi = if (Build.VERSION.SDK_INT >= 34) {
                val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                nm != null && !nm.canUseFullScreenIntent()
            } else {
                false
            }
            if (needsOverlay || needsFsi) {
                // Open interactive native APK permissions screen so user can toggle BOTH Display Over Other Apps and Full-Screen Alerts
                openPermissionsSettings()
            }
        }
    }

    fun requestFullScreenIntentPermission() {
        runOnUiThread {
            if (Build.VERSION.SDK_INT >= 34) {
                val withPkg = Intent(
                    Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:$packageName")
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                val launched = runCatching {
                    startActivity(withPkg)
                    true
                }.getOrDefault(false)
                if (!launched) {
                    val generic = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
                        .apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                    runCatching { startActivity(generic) }.onFailure { requestOverlayPermission() }
                }
            } else {
                requestOverlayPermission()
            }
        }
    }

    fun requestOverlayPermission() {
        runOnUiThread {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
                val withPkg = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                val launched = runCatching {
                    startActivity(withPkg)
                    true
                }.getOrDefault(false)
                if (!launched) {
                    val generic = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)
                        .apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                    runCatching { startActivity(generic) }.onFailure { openSystemAppInfo() }
                }
            }
        }
    }

    fun requestAllStartupPermissions() {
        runOnUiThread {
            if (startupPermsRequestedThisLaunch || permissionRequestInFlight) return@runOnUiThread
            val missing = ArrayList<String>()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(Manifest.permission.POST_NOTIFICATIONS)
                }
                if (checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(Manifest.permission.READ_MEDIA_AUDIO)
                }
                if (checkSelfPermission(Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(Manifest.permission.READ_MEDIA_IMAGES)
                }
                if (checkSelfPermission(Manifest.permission.READ_MEDIA_VIDEO) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(Manifest.permission.READ_MEDIA_VIDEO)
                }
            } else {
                if (checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(Manifest.permission.READ_EXTERNAL_STORAGE)
                }
            }
            if (!hasLocationPermission()) {
                missing.add(Manifest.permission.ACCESS_COARSE_LOCATION)
                missing.add(Manifest.permission.ACCESS_FINE_LOCATION)
            }
            if (missing.isNotEmpty()) {
                startupPermsRequestedThisLaunch = true
                permissionRequestInFlight = true
                val distinctMissing = missing.distinct()
                distinctMissing.forEach { LowervibePermissionsActivity.markPermissionRequested(this, it) }
                runCatching { requestPermissions(distinctMissing.toTypedArray(), REQ_STARTUP_ALL_PERMS) }
                    .onFailure { permissionRequestInFlight = false }
            } else {
                startupPermsRequestedThisLaunch = true
                promptOverlayOnceAfterInstall()
            }
        }
    }

    fun requestLocationPermission() {
        runOnUiThread {
            if (hasLocationPermission()) {
                requestDeviceLocation()
                return@runOnUiThread
            }
            if (permissionRequestInFlight) return@runOnUiThread
            val locPerms = arrayOf(
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION
            )
            permissionRequestInFlight = true
            locPerms.forEach { LowervibePermissionsActivity.markPermissionRequested(this, it) }
            runCatching { requestPermissions(locPerms, REQ_LOCATION_PERM) }
                .onFailure { permissionRequestInFlight = false }
        }
    }

    fun requestMediaUploadPermissions(kind: String = "all") {
        runOnUiThread {
            if (permissionRequestInFlight) return@runOnUiThread
            val missing = ArrayList<String>()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                when (kind.lowercase()) {
                    "images" -> missing.add(Manifest.permission.READ_MEDIA_IMAGES)
                    "video" -> missing.add(Manifest.permission.READ_MEDIA_VIDEO)
                    "audio" -> missing.add(Manifest.permission.READ_MEDIA_AUDIO)
                    else -> {
                        missing.add(Manifest.permission.READ_MEDIA_IMAGES)
                        missing.add(Manifest.permission.READ_MEDIA_VIDEO)
                        missing.add(Manifest.permission.READ_MEDIA_AUDIO)
                    }
                }
            } else {
                missing.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
            val toRequest = missing.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
            if (toRequest.isNotEmpty()) {
                permissionRequestInFlight = true
                toRequest.forEach { LowervibePermissionsActivity.markPermissionRequested(this, it) }
                runCatching { requestPermissions(toRequest.toTypedArray(), REQ_MEDIA_UPLOAD_PERM) }
                    .onFailure { permissionRequestInFlight = false }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun findBestLastKnownLocation(): Location? {
        if (!hasLocationPermission()) return null
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
        var best: Location? = null
        val providers = runCatching { lm.getProviders(true) }.getOrDefault(emptyList())
        for (provider in providers) {
            val loc = runCatching { lm.getLastKnownLocation(provider) }.getOrNull() ?: continue
            if (best == null || loc.accuracy < best.accuracy || loc.time > best.time + 10 * 60 * 1000L) {
                best = loc
            }
        }
        return best
    }

    private fun locationToJson(loc: Location): String {
        return JSONObject().apply {
            put("latitude", loc.latitude)
            put("longitude", loc.longitude)
            put("accuracy", loc.accuracy.toDouble())
            put("provider", loc.provider.orEmpty())
            put("timestampMs", loc.time)
        }.toString()
    }

    fun getLastKnownLocationJson(): String {
        return findBestLastKnownLocation()?.let { locationToJson(it) } ?: ""
    }

    @SuppressLint("MissingPermission")
    fun requestDeviceLocation() {
        runOnUiThread {
            if (!hasLocationPermission()) {
                safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation('{}');")
                return@runOnUiThread
            }
            val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return@runOnUiThread
            val last = findBestLastKnownLocation()
            val ageMs = last?.let { System.currentTimeMillis() - it.time } ?: Long.MAX_VALUE
            if (last != null && ageMs < 3 * 60 * 1000L && last.accuracy <= 150f) {
                val payload = locationToJson(last)
                safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation(${JSONObject.quote(payload)});")
                return@runOnUiThread
            }

            val provider = when {
                runCatching { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false) ->
                    LocationManager.GPS_PROVIDER
                runCatching { lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false) ->
                    LocationManager.NETWORK_PROVIDER
                else -> LocationManager.PASSIVE_PROVIDER
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                runCatching {
                    lm.getCurrentLocation(provider, null, mainExecutor) { loc ->
                        val resolved = loc ?: findBestLastKnownLocation()
                        val payload = resolved?.let { locationToJson(it) } ?: "{}"
                        safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation(${JSONObject.quote(payload)});")
                    }
                }.onFailure {
                    val payload = last?.let { locationToJson(it) } ?: "{}"
                    safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation(${JSONObject.quote(payload)});")
                }
            } else {
                var delivered = false
                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        if (delivered) return
                        delivered = true
                        runCatching { lm.removeUpdates(this) }
                        val payload = locationToJson(location)
                        safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation(${JSONObject.quote(payload)});")
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }
                runCatching {
                    lm.requestSingleUpdate(provider, listener, Looper.getMainLooper())
                    mainHandler.postDelayed({
                        if (!delivered) {
                            delivered = true
                            runCatching { lm.removeUpdates(listener) }
                            val payload = findBestLastKnownLocation()?.let { locationToJson(it) } ?: "{}"
                            safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation(${JSONObject.quote(payload)});")
                        }
                    }, 6000L)
                }.onFailure {
                    val payload = last?.let { locationToJson(it) } ?: "{}"
                    safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation(${JSONObject.quote(payload)});")
                }
            }
        }
    }

    fun requestAndScanDeviceAudio() {
        runOnUiThread {
            val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Manifest.permission.READ_MEDIA_AUDIO
            } else {
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
            if (checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) {
                scanDeviceMediaStoreAudio()
            } else if (!permissionRequestInFlight) {
                permissionRequestInFlight = true
                LowervibePermissionsActivity.markPermissionRequested(this, perm)
                runCatching { requestPermissions(arrayOf(perm), REQ_SCAN_AUDIO_PERM) }
                    .onFailure { permissionRequestInFlight = false }
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        permissionRequestInFlight = false
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        when (requestCode) {
            REQ_PICK_AUDIO_PERM -> launchSmartFilePicker(pendingFileAcceptTypes)
            REQ_NOTIF_PERM -> {
                if (granted) {
                    LowervibeNotificationHelper.ensureAlertsChannel(applicationContext)
                    LowervibeNotificationHelper.scheduleBackgroundSync(applicationContext, immediateOnNetwork = true)
                    LowervibeNotificationHelper.triggerImmediateSyncAsync(applicationContext)
                }
            }
            REQ_SCAN_AUDIO_PERM -> {
                if (granted) {
                    scanDeviceMediaStoreAudio()
                } else {
                    val js = "window.__lvOnNativeAudioScanDenied && window.__lvOnNativeAudioScanDenied('permission_denied');"
                    safeEvalJs(js)
                }
            }
            REQ_LOCATION_PERM -> {
                if (hasLocationPermission()) {
                    requestDeviceLocation()
                } else {
                    safeEvalJs("window.__lvOnNativeLocation && window.__lvOnNativeLocation('{}');")
                }
            }
            REQ_STARTUP_ALL_PERMS -> {
                if (LowervibeNotificationHelper.hasNotificationPermission(applicationContext)) {
                    LowervibeNotificationHelper.ensureAlertsChannel(applicationContext)
                    LowervibeNotificationHelper.scheduleBackgroundSync(applicationContext, immediateOnNetwork = true)
                    LowervibeNotificationHelper.triggerImmediateSyncAsync(applicationContext)
                }
                if (hasLocationPermission()) {
                    requestDeviceLocation()
                }
                promptOverlayOnceAfterInstall()
            }
        }
        dispatchPermissionStatusToJs()
    }

    @Suppress("DEPRECATION")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_FILE_CHOOSER) return
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return

        var uris: Array<Uri>? = null
        if (resultCode == RESULT_OK && data != null) {
            val clipData = data.clipData
            if (clipData != null && clipData.itemCount > 0) {
                uris = Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
            } else if (data.data != null) {
                uris = arrayOf(data.data!!)
            }
        }
        callback.onReceiveValue(uris)
    }

    private fun scanDeviceMediaStoreAudio() {
        scanExecutor.execute {
            val results = JSONArray()
            val projection = arrayOf(
                MediaStore.Audio.Media._ID,
                MediaStore.Audio.Media.TITLE,
                MediaStore.Audio.Media.ARTIST,
                MediaStore.Audio.Media.DURATION,
                MediaStore.Audio.Media.MIME_TYPE,
                MediaStore.Audio.Media.SIZE,
                MediaStore.Audio.Media.DISPLAY_NAME,
                MediaStore.Audio.Media.IS_MUSIC
            )
            val selection = "${MediaStore.Audio.Media.IS_MUSIC} != 0 OR ${MediaStore.Audio.Media.MIME_TYPE} LIKE 'audio/%'"
            val sortOrder = "${MediaStore.Audio.Media.DATE_ADDED} DESC"

            runCatching {
                contentResolver.query(
                    MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                    projection,
                    selection,
                    null,
                    sortOrder
                )?.use { cursor ->
                    val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                    val titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
                    val artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
                    val durCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
                    val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE)
                    val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE)
                    val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME)
                    val musicCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.IS_MUSIC)

                    while (cursor.moveToNext() && results.length() < 1500) {
                        val id = cursor.getLong(idCol)
                        val isMusic = cursor.getInt(musicCol) != 0
                        val durationMs = cursor.getLong(durCol).coerceAtLeast(0L)
                        val sizeBytes = cursor.getLong(sizeCol).coerceAtLeast(0L)
                        if (sizeBytes <= 0L) continue
                        if (!isMusic && durationMs < 15000L) continue

                        val fileName = cursor.getString(nameCol).orEmpty()
                        val rawTitle = cursor.getString(titleCol).orEmpty().trim()
                        val rawArtist = cursor.getString(artistCol).orEmpty().trim()
                        val title = when {
                            rawTitle.isNotEmpty() -> rawTitle
                            fileName.isNotEmpty() -> fileName.replace(Regex("\\.[^.]+$"), "")
                            else -> "Device Song"
                        }
                        val artistName = if (rawArtist.isNotEmpty() && !rawArtist.equals("<unknown>", ignoreCase = true)) {
                            rawArtist
                        } else {
                            "Device Library"
                        }
                        val mimeType = cursor.getString(mimeCol).orEmpty().ifBlank { "audio/mpeg" }
                        val durationSec = ((durationMs / 1000L).toInt()).coerceAtLeast(1)

                        val obj = JSONObject().apply {
                            put("id", id.toString())
                            put("title", title)
                            put("artistName", artistName)
                            put("durationSeconds", durationSec)
                            put("mimeType", mimeType)
                            put("sizeBytes", sizeBytes)
                            put("fileName", fileName)
                            put("playbackUrl", "${activeOrigin.trimEnd('/')}$DEVICE_AUDIO_PATH_PREFIX$id")
                        }
                        results.put(obj)
                    }
                }
            }

            val js = "window.__lvOnNativeAudioScanResult && window.__lvOnNativeAudioScanResult(${JSONObject.quote(results.toString())});"
            safeEvalJs(js)
        }
    }

    private fun interceptDeviceAudioRequest(request: WebResourceRequest): WebResourceResponse? {
        val url = request.url ?: return null
        val host = url.host.orEmpty()
        if (!isAllowedLowervibeHost(host)) return null
        val path = url.path ?: return null
        if (!path.startsWith(DEVICE_AUDIO_PATH_PREFIX)) return null

        val idStr = path.removePrefix(DEVICE_AUDIO_PATH_PREFIX).substringBefore('/')
        val mediaId = idStr.toLongOrNull() ?: return WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
        val contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId)
        val mimeType = runCatching { contentResolver.getType(contentUri) }.getOrNull().orEmpty().ifBlank { "audio/mpeg" }

        return runCatching {
            val afd = contentResolver.openAssetFileDescriptor(contentUri, "r")
                ?: return WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
            val totalLength = afd.length
            val rangeHeader = request.requestHeaders?.entries
                ?.firstOrNull { it.key.equals("Range", ignoreCase = true) }
                ?.value

            val baseStream = afd.createInputStream()
            var statusCode = 200
            var reasonPhrase = "OK"
            val headers = HashMap<String, String>()
            headers["Accept-Ranges"] = "bytes"
            headers["Access-Control-Allow-Origin"] = "https://${url.host}"

            var contentLength = totalLength

            if (!rangeHeader.isNullOrBlank() && rangeHeader.startsWith("bytes=") && totalLength > 0L) {
                val spec = rangeHeader.removePrefix("bytes=").trim()
                val parts = spec.split("-", limit = 2)
                val parsedStart = parts.getOrNull(0)?.toLongOrNull() ?: 0L
                val parsedEnd = parts.getOrNull(1)?.toLongOrNull()
                val startOffset = parsedStart.coerceIn(0L, totalLength - 1L)
                val endOffset = (parsedEnd ?: (totalLength - 1L)).coerceIn(startOffset, totalLength - 1L)
                contentLength = (endOffset - startOffset) + 1L

                var skipped = 0L
                while (skipped < startOffset) {
                    val step = baseStream.skip(startOffset - skipped)
                    if (step <= 0L) {
                        if (baseStream.read() == -1) break
                        skipped += 1L
                    } else {
                        skipped += step
                    }
                }
                statusCode = 206
                reasonPhrase = "Partial Content"
                headers["Content-Range"] = "bytes $startOffset-$endOffset/$totalLength"
            }

            if (contentLength > 0L) {
                headers["Content-Length"] = contentLength.toString()
            }

            val wrappedStream: InputStream = object : FilterInputStream(baseStream) {
                private var remaining = if (statusCode == 206 && contentLength > 0L) contentLength else Long.MAX_VALUE

                override fun read(): Int {
                    if (remaining <= 0L) return -1
                    val b = super.read()
                    if (b != -1 && remaining != Long.MAX_VALUE) remaining -= 1L
                    return b
                }

                override fun read(b: ByteArray, off: Int, len: Int): Int {
                    if (remaining <= 0L) return -1
                    val toRead = if (remaining == Long.MAX_VALUE) len else minOf(len.toLong(), remaining).toInt()
                    val n = super.read(b, off, toRead)
                    if (n > 0 && remaining != Long.MAX_VALUE) remaining -= n.toLong()
                    return n
                }

                override fun close() {
                    runCatching { super.close() }
                    runCatching { afd.close() }
                }
            }

            WebResourceResponse(mimeType, null, statusCode, reasonPhrase, headers, wrappedStream)
        }.getOrElse {
            WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
        }
    }

    @Suppress("DEPRECATION")
    private fun launchSmartFilePicker(acceptTypes: Array<String>) {
        val cleaned = acceptTypes.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
        val wantsImage = cleaned.any { it.contains("image") }
        val wantsVideo = cleaned.any { it.contains("video") }
        val wantsAudio = cleaned.any { it.contains("audio") || it.contains("mp3") || it.contains("wav") || it.contains("m4a") || it.contains("flac") }

        val primaryType = when {
            wantsImage && !wantsAudio && !wantsVideo -> "image/*"
            wantsVideo && !wantsAudio && !wantsImage -> "video/*"
            wantsAudio && !wantsImage && !wantsVideo -> "audio/*"
            else -> "*/*"
        }
        val chooserTitle = when (primaryType) {
            "image/*" -> "Choose Photo"
            "video/*" -> "Choose Video"
            "audio/*" -> "Choose Songs"
            else -> "Choose File"
        }

        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = primaryType
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, primaryType == "audio/*")
            if (primaryType == "audio/*") {
                putExtra(
                    Intent.EXTRA_MIME_TYPES,
                    arrayOf("audio/mpeg", "audio/mp4", "audio/x-wav", "audio/wav", "audio/flac", "audio/aac", "audio/ogg", "audio/*")
                )
            } else if (primaryType == "image/*") {
                putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/jpeg", "image/png", "image/webp", "image/*"))
            }
        }
        try {
            startActivityForResult(Intent.createChooser(intent, chooserTitle), REQ_FILE_CHOOSER)
        } catch (_: Exception) {
            filePathCallback?.onReceiveValue(null)
            filePathCallback = null
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    private fun buildAnimatedLaunchOverlay(): FrameLayout {
        val overlay = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#080A08"))
            isClickable = true
            isFocusable = true
            clipChildren = false
            clipToPadding = false
        }

        val centerStack = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            clipChildren = false
            clipToPadding = false
            setPadding(dp(28), dp(24), dp(28), dp(24))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        }

        val emblemBox = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(118), dp(118)).apply {
                bottomMargin = dp(22)
            }
        }

        val outerHalo = View(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.TRANSPARENT)
                setStroke(dp(3), Color.parseColor("#FFC6FF3D"))
            }
            layoutParams = FrameLayout.LayoutParams(dp(118), dp(118), Gravity.CENTER)
        }

        val innerDisc = FrameLayout(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#111611"))
                setStroke(dp(1), Color.parseColor("#33C6FF3D"))
            }
            layoutParams = FrameLayout.LayoutParams(dp(96), dp(96), Gravity.CENTER)
        }

        val barsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        }

        val barHeights = listOf(22, 36, 46, 34, 20)
        val barColors = listOf("#FFFFFFFF", "#FFC6FF3D", "#FFFFFFFF", "#FFC6FF3D", "#FFFFFFFF")
        val barAnimators = ArrayList<ObjectAnimator>()

        barHeights.forEachIndexed { index, hDp ->
            val bar = View(this).apply {
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = dp(4).toFloat()
                    setColor(Color.parseColor(barColors[index]))
                }
                layoutParams = LinearLayout.LayoutParams(dp(6), dp(hDp)).apply {
                    marginStart = dp(3)
                    marginEnd = dp(3)
                }
            }
            barsRow.addView(bar)
            val anim = ObjectAnimator.ofFloat(bar, View.SCALE_Y, 0.55f, 1.18f).apply {
                duration = 560L + (index * 85L)
                repeatCount = ValueAnimator.INFINITE
                repeatMode = ValueAnimator.REVERSE
                interpolator = AccelerateDecelerateInterpolator()
                startDelay = index * 90L
            }
            barAnimators.add(anim)
        }

        innerDisc.addView(barsRow)
        emblemBox.addView(outerHalo)
        emblemBox.addView(innerDisc)

        val pulseX = ObjectAnimator.ofFloat(outerHalo, View.SCALE_X, 0.94f, 1.07f).apply {
            duration = 960L
            repeatCount = ValueAnimator.INFINITE
            repeatMode = ValueAnimator.REVERSE
            interpolator = AccelerateDecelerateInterpolator()
        }
        val pulseY = ObjectAnimator.ofFloat(outerHalo, View.SCALE_Y, 0.94f, 1.07f).apply {
            duration = 960L
            repeatCount = ValueAnimator.INFINITE
            repeatMode = ValueAnimator.REVERSE
            interpolator = AccelerateDecelerateInterpolator()
        }

        val brandLabel = TextView(this).apply {
            text = "LOWERVIBE"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 23f)
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            letterSpacing = 0.14f
            gravity = Gravity.CENTER
            maxLines = 1
            setPadding(dp(18), 0, dp(18), 0)
            alpha = 0f
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        val subLabel = TextView(this).apply {
            text = "INDEPENDENT AFRICAN MUSIC"
            setTextColor(Color.parseColor("#FFC6FF3D"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            letterSpacing = 0.16f
            gravity = Gravity.CENTER
            maxLines = 1
            setPadding(dp(16), dp(8), dp(16), 0)
            alpha = 0f
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        val labelFade = ObjectAnimator.ofFloat(brandLabel, View.ALPHA, 0f, 1f).apply {
            duration = 460L
            interpolator = AccelerateDecelerateInterpolator()
        }
        val subFade = ObjectAnimator.ofFloat(subLabel, View.ALPHA, 0f, 1f).apply {
            duration = 540L
            startDelay = 120L
            interpolator = AccelerateDecelerateInterpolator()
        }

        val allSplashAnims = ArrayList<android.animation.Animator>().apply {
            add(pulseX)
            add(pulseY)
            add(labelFade)
            add(subFade)
            addAll(barAnimators)
        }
        splashAnimSet = AnimatorSet().apply {
            playTogether(allSplashAnims)
            start()
        }

        centerStack.addView(emblemBox)
        centerStack.addView(brandLabel)
        centerStack.addView(subLabel)
        overlay.addView(centerStack)
        return overlay
    }

    private fun dismissSplashOverlay() {
        if (splashDismissed) return
        splashDismissed = true
        val overlay = splashOverlay
        if (overlay == null) {
            mainHandler.postDelayed({ requestAllStartupPermissions() }, 650L)
            return
        }
        runOnUiThread {
            overlay.animate()
                .alpha(0f)
                .setDuration(320L)
                .withEndAction {
                    runCatching { splashAnimSet?.cancel() }
                    runCatching { rootContainer.removeView(overlay) }
                    splashOverlay = null
                    mainHandler.postDelayed({ requestAllStartupPermissions() }, 650L)
                }
                .start()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun openInAppGoogleAuthDialog(resultMsg: Message?): Boolean {
        val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false

        closeInAppAuthDialog()

        val popup = WebView(this).apply {
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                javaScriptCanOpenWindowsAutomatically = true
                setSupportMultipleWindows(true)
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                userAgentString = buildCleanMobileChromeUserAgent(userAgentString, includeAppSuffix = false)
            }
        }

        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(popup, true)

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0A0B0A"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#121512"))
            setPadding(dp(16), dp(12), dp(12), dp(12))
        }

        val titleView = TextView(this).apply {
            text = "LOWERVIBE · Google Sign-In"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        val closeBtn = TextView(this).apply {
            text = "Close"
            setTextColor(Color.parseColor("#FFC6FF3D"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setOnClickListener { closeInAppAuthDialog() }
        }

        topBar.addView(titleView)
        topBar.addView(closeBtn)
        container.addView(topBar)
        container.addView(
            popup,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        )

        val dialog = Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen).apply {
            requestWindowFeature(Window.FEATURE_NO_TITLE)
            setContentView(container)
            setOnCancelListener { closeInAppAuthDialog() }
            setOnDismissListener {
                runCatching { CookieManager.getInstance().flush() }
            }
        }

        popup.webChromeClient = object : WebChromeClient() {
            override fun onCloseWindow(window: WebView?) {
                closeInAppAuthDialog()
            }
        }
        popup.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url ?: return false
                val host = url.host.orEmpty()
                if (isTrustedGoogleAuthHost(host)) {
                    return false
                }
                if (url.scheme == "http" || url.scheme == "https") {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                runCatching { CookieManager.getInstance().flush() }
            }
        }

        authPopupWebView = popup
        authPopupDialog = dialog
        transport.webView = popup
        resultMsg.sendToTarget()
        runCatching { dialog.show() }
        return true
    }

    private fun closeInAppAuthDialog() {
        runOnUiThread {
            val d = authPopupDialog
            val p = authPopupWebView
            authPopupDialog = null
            authPopupWebView = null
            runCatching { CookieManager.getInstance().flush() }
            if (d != null && d.isShowing) {
                runCatching { d.dismiss() }
            }
            if (p != null) {
                runCatching { p.stopLoading() }
                runCatching { p.destroy() }
            }
        }
    }

    private fun hasBundledOfflineWebAssets(): Boolean {
        return runCatching {
            assets.open("www/index.html").use { true }
        }.getOrDefault(false)
    }

    private fun guessMimeType(path: String): Pair<String, String?> {
        val lower = path.lowercase()
        return when {
            lower.endsWith(".html") || lower.endsWith(".htm") -> "text/html" to "UTF-8"
            lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript" to "UTF-8"
            lower.endsWith(".css") -> "text/css" to "UTF-8"
            lower.endsWith(".json") || lower.endsWith(".webmanifest") -> "application/json" to "UTF-8"
            lower.endsWith(".svg") -> "image/svg+xml" to "UTF-8"
            lower.endsWith(".txt") || lower.endsWith(".xml") -> "text/plain" to "UTF-8"
            lower.endsWith(".png") -> "image/png" to null
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg" to null
            lower.endsWith(".webp") -> "image/webp" to null
            lower.endsWith(".ico") -> "image/x-icon" to null
            lower.endsWith(".woff2") -> "font/woff2" to null
            lower.endsWith(".woff") -> "font/woff" to null
            lower.endsWith(".ttf") -> "font/ttf" to null
            lower.endsWith(".mp3") -> "audio/mpeg" to null
            lower.endsWith(".m4a") -> "audio/mp4" to null
            lower.endsWith(".wav") -> "audio/wav" to null
            else -> "application/octet-stream" to null
        }
    }

    private fun interceptOfflineAssetRequest(request: WebResourceRequest): WebResourceResponse? {
        val url = request.url ?: return null
        if (!request.method.equals("GET", ignoreCase = true)) return null
        val host = url.host.orEmpty()
        if (!isAllowedLowervibeHost(host)) return null

        val path = url.path.orEmpty()
        if (
            path.startsWith(DEVICE_AUDIO_PATH_PREFIX) ||
            path.startsWith("/api/") ||
            path.startsWith("/auth/") ||
            path.startsWith("/__/auth/") ||
            path.startsWith("/downloads/")
        ) {
            return null
        }

        val networkOnline = isNetworkConnected()
        if (networkOnline && !offlineBundleMode) return null
        if (!hasBundledOfflineWebAssets()) return null

        val relPath = path.trimStart('/')
        val safeRelPath = if (relPath.contains("..")) "" else relPath

        if (safeRelPath.isNotBlank()) {
            val directStream = runCatching { assets.open("www/$safeRelPath") }.getOrNull()
            if (directStream != null) {
                val (mime, encoding) = guessMimeType(safeRelPath)
                val headers = HashMap<String, String>().apply {
                    put("Cache-Control", "no-store")
                    put("Access-Control-Allow-Origin", "https://$host")
                }
                return WebResourceResponse(mime, encoding, 200, "OK", headers, directStream)
            }
        }

        val isRouteNavigation =
            request.isForMainFrame ||
                safeRelPath.isBlank() ||
                !safeRelPath.substringAfterLast('/').contains('.')
        if (isRouteNavigation) {
            val indexStream = runCatching { assets.open("www/index.html") }.getOrNull()
            if (indexStream != null) {
                val headers = HashMap<String, String>().apply {
                    put("Cache-Control", "no-store")
                }
                return WebResourceResponse("text/html", "UTF-8", 200, "OK", headers, indexStream)
            }
        }

        return null
    }

    private fun interceptAnyWebRequest(request: WebResourceRequest?): WebResourceResponse? {
        if (request == null) return null
        interceptDeviceAudioRequest(request)?.let { return it }
        interceptOfflineAssetRequest(request)?.let { return it }
        return null
    }

    private val mediaCommandReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != LowervibeMediaService.ACTION_NATIVE_COMMAND_BROADCAST) return
            val cmd = intent.getStringExtra(LowervibeMediaService.EXTRA_COMMAND).orEmpty()
            val posMs = intent.getStringExtra(LowervibeMediaService.EXTRA_POSITION_MS).orEmpty()
            if (cmd.isBlank()) return
            val js = "window.__lvOnNativeMediaCommand && window.__lvOnNativeMediaCommand(${JSONObject.quote(cmd)}, ${JSONObject.quote(posMs)});"
            safeEvalJs(js)
        }
    }

    fun emitUpdateProgressToJs(payloadJson: String) {
        val js = "window.__lvOnNativeUpdateState && window.__lvOnNativeUpdateState(${JSONObject.quote(payloadJson)});"
        safeEvalJs(js)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(target: WebView) {
        target.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(true)
            mediaPlaybackRequiresUserGesture = false
            cacheMode = if (!isNetworkConnected()) WebSettings.LOAD_CACHE_ELSE_NETWORK else WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = buildCleanMobileChromeUserAgent(userAgentString)
        }

        runCatching {
            CookieManager.getInstance().apply {
                setAcceptCookie(true)
                setAcceptThirdPartyCookies(target, true)
            }
        }

        target.setDownloadListener { url, _, _, _, _ ->
            runCatching {
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                }
            }
        }

        target.addJavascriptInterface(LowervibeJsBridge(this), "LowervibeAndroid")
        target.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                return openInAppGoogleAuthDialog(resultMsg)
            }

            override fun onCloseWindow(window: WebView?) {
                closeInAppAuthDialog()
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val acceptTypes = fileChooserParams?.acceptTypes ?: emptyArray()
                pendingFileAcceptTypes = acceptTypes
                val lowered = acceptTypes.joinToString(",").lowercase()
                val missing = ArrayList<String>()

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (lowered.contains("image")) {
                        if (checkSelfPermission(Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                            missing.add(Manifest.permission.READ_MEDIA_IMAGES)
                        }
                    }
                    if (lowered.contains("video")) {
                        if (checkSelfPermission(Manifest.permission.READ_MEDIA_VIDEO) != PackageManager.PERMISSION_GRANTED) {
                            missing.add(Manifest.permission.READ_MEDIA_VIDEO)
                        }
                    }
                    if (lowered.contains("audio") || missing.isEmpty()) {
                        if (!lowered.contains("image") && !lowered.contains("video")) {
                            if (checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                                missing.add(Manifest.permission.READ_MEDIA_AUDIO)
                            }
                        }
                    }
                } else {
                    if (checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                        missing.add(Manifest.permission.READ_EXTERNAL_STORAGE)
                    }
                }

                if (missing.isEmpty()) {
                    launchSmartFilePicker(acceptTypes)
                } else {
                    runCatching { requestPermissions(missing.distinct().toTypedArray(), REQ_PICK_AUDIO_PERM) }.onFailure {
                        this@MainActivity.filePathCallback?.onReceiveValue(null)
                        this@MainActivity.filePathCallback = null
                    }
                }
                return true
            }
        }

        target.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                return interceptAnyWebRequest(request) ?: super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url ?: return false
                val host = url.host.orEmpty()
                if (isAllowedLowervibeHost(host)) {
                    activeOrigin = "${url.scheme ?: "https"}://$host"
                    return false
                }
                if (isTrustedGoogleAuthHost(host)) {
                    return false
                }
                if (url.scheme == "http" || url.scheme == "https") {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                dismissSplashOverlay()
                val parsed = runCatching { Uri.parse(url.orEmpty()) }.getOrNull()
                val host = parsed?.host.orEmpty()
                if (parsed?.scheme == "https" && isAllowedLowervibeHost(host)) {
                    activeOrigin = "https://$host"
                    retriedOfflineCache = false
                    offlineReloadAttempts = 0
                    if (isNetworkConnected()) {
                        offlineBundleMode = false
                        view?.settings?.cacheMode = WebSettings.LOAD_DEFAULT
                    }
                }
                dispatchPendingGoogleAuthToJs()
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                if (!isUiAlive || isFinishing || isDestroyed) return true
                mainHandler.post {
                    runCatching {
                        val resumeUrl = view?.url?.takeIf {
                            it.startsWith("https://")
                        } ?: getString(R.string.lowervibe_start_url)
                        if (::webView.isInitialized && view === webView) {
                            rootContainer.removeView(webView)
                            runCatching { webView.destroy() }
                        }
                        if (!isNetworkConnected() && hasBundledOfflineWebAssets()) {
                            offlineBundleMode = true
                        }
                        val replacement = WebView(this@MainActivity)
                        configureWebView(replacement)
                        webView = replacement
                        rootContainer.addView(
                            replacement,
                            0,
                            FrameLayout.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                        )
                        replacement.loadUrl(resumeUrl)
                    }
                }
                return true
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame != true || view == null) return
                val failedUrl = request.url?.toString().orEmpty()
                val parsed = runCatching { Uri.parse(failedUrl) }.getOrNull()
                val host = parsed?.host.orEmpty()
                if (!isAllowedLowervibeHost(host)) return

                dismissSplashOverlay()
                val targetUrl = failedUrl.ifBlank { getString(R.string.lowervibe_start_url) }

                if (hasBundledOfflineWebAssets() && offlineReloadAttempts < 2) {
                    offlineReloadAttempts += 1
                    offlineBundleMode = true
                    view.post {
                        if (::webView.isInitialized && isUiAlive && !isFinishing && !isDestroyed) {
                            runCatching { view.loadUrl(targetUrl) }
                        }
                    }
                    return
                }

                if (!retriedOfflineCache) {
                    retriedOfflineCache = true
                    view.settings.cacheMode = WebSettings.LOAD_CACHE_ELSE_NETWORK
                    view.post {
                        if (::webView.isInitialized && isUiAlive && !isFinishing && !isDestroyed) {
                            runCatching { view.reload() }
                        }
                    }
                    return
                }

                val offlineHtml = """
                    <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/>
                    <style>body{margin:0;background:#0a0b0a;color:#f4f7f2;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}
                    .card{max-width:360px;background:#141714;border:1px solid #262b26;border-radius:24px;padding:28px}
                    h2{margin:0 0 8px;font-size:20px}p{margin:0 0 20px;color:#9ea89e;font-size:14px;line-height:1.5}
                    a{display:inline-block;background:#c6ff3d;color:#0a0b0a;font-weight:800;text-decoration:none;padding:13px 22px;border-radius:14px;font-size:14px}</style></head>
                    <body><div class="card"><h2>You're Offline</h2>
                    <p>Connect to mobile data or Wi-Fi once to sync LOWERVIBE, then your saved &amp; device songs stay ready offline.</p>
                    <a href="$targetUrl">Retry Connection</a></div></body></html>
                """.trimIndent()
                runCatching {
                    view.loadDataWithBaseURL(targetUrl, offlineHtml, "text/html", "UTF-8", null)
                }
            }
        }
    }

    override fun onPause() {
        super.onPause()
        LowervibeReminderReceiver.restoreAfterBootOrUpdate(applicationContext)
    }

    override fun onResume() {
        super.onResume()
        isUiAlive = true
        if (isNetworkConnected()) {
            offlineBundleMode = false
        } else if (hasBundledOfflineWebAssets()) {
            offlineBundleMode = true
        }
        LowervibeUpdateManager.attachActivity(this)
        LowervibeUpdateManager.resumePendingInstallIfReady(this)
        LowervibeNotificationHelper.cancelObsoleteUpdateNotifications(applicationContext)
        dispatchPendingGoogleAuthToJs()
        dispatchPermissionStatusToJs()
    }

    @SuppressLint("SetJavaScriptEnabled", "UnspecifiedRegisterReceiverFlag")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        isUiAlive = true
        LowervibeUpdateManager.attachActivity(this)
        LowervibeNotificationHelper.ensureAlertsChannel(applicationContext)
        LowervibeNotificationHelper.cancelObsoleteUpdateNotifications(applicationContext)
        LowervibeReminderReceiver.ensureReminderChannel(applicationContext)
        LowervibeReminderReceiver.restoreAfterBootOrUpdate(applicationContext)
        LowervibeNotificationHelper.scheduleBackgroundSync(applicationContext, immediateOnNetwork = true)
        if (isNetworkConnected() && LowervibeNotificationHelper.hasNotificationPermission(applicationContext)) {
            LowervibeNotificationHelper.triggerImmediateSyncAsync(applicationContext)
        }

        if (!isNetworkConnected() && hasBundledOfflineWebAssets()) {
            offlineBundleMode = true
        }

        runCatching {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            cm?.registerDefaultNetworkCallback(networkCallback)
            networkCallbackRegistered = true
        }

        runCatching {
            ServiceWorkerController.getInstance().setServiceWorkerClient(object : ServiceWorkerClient() {
                override fun shouldInterceptRequest(request: WebResourceRequest?): WebResourceResponse? {
                    return interceptAnyWebRequest(request)
                }
            })
        }

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0A0B0A"))
        }
        webView = WebView(this)
        configureWebView(webView)
        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        splashOverlay = buildAnimatedLaunchOverlay()
        rootContainer.addView(
            splashOverlay,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(rootContainer)

        mainHandler.postDelayed({ dismissSplashOverlay() }, 2400L)

        val filter = IntentFilter(LowervibeMediaService.ACTION_NATIVE_COMMAND_BROADCAST)
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(mediaCommandReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(mediaCommandReceiver, filter)
            }
        }

        val handledCallbackOnCreate = handleIntentIfGoogleCallback(intent)
        val rawDataUrl = intent?.data?.toString()
        val initialUrl = if (!handledCallbackOnCreate && rawDataUrl != null && !rawDataUrl.startsWith("lowervibe://")) {
            rawDataUrl
        } else {
            intent?.getStringExtra("resumeUrl") ?: getString(R.string.lowervibe_start_url)
        }
        runCatching { webView.loadUrl(initialUrl) }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (authPopupDialog?.isShowing == true) {
                val p = authPopupWebView
                if (p != null && p.canGoBack()) {
                    runCatching { p.goBack() }
                } else {
                    closeInAppAuthDialog()
                }
                return true
            }
            if (::webView.isInitialized && webView.canGoBack()) {
                runCatching { webView.goBack() }
            } else {
                runCatching { moveTaskToBack(true) }
            }
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (handleIntentIfGoogleCallback(intent)) {
            return
        }
        val uri: Uri? = intent.data
        if (uri != null && (uri.scheme == "https" || uri.scheme == "http")) {
            if (::webView.isInitialized) {
                runCatching { webView.loadUrl(uri.toString()) }
            }
        }
    }

    override fun onDestroy() {
        isUiAlive = false
        closeInAppAuthDialog()
        if (networkCallbackRegistered) {
            runCatching {
                val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                cm?.unregisterNetworkCallback(networkCallback)
            }
            networkCallbackRegistered = false
        }
        runCatching { splashAnimSet?.cancel() }
        runCatching { unregisterReceiver(mediaCommandReceiver) }
        runCatching { scanExecutor.shutdownNow() }
        if (::webView.isInitialized) {
            runCatching {
                webView.stopLoading()
                rootContainer.removeView(webView)
                webView.destroy()
            }
        }
        super.onDestroy()
    }
}
