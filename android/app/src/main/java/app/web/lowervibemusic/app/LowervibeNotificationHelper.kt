package app.web.lowervibemusic.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors

object LowervibeNotificationHelper {

    const val CHANNEL_ID = "lowervibe_alerts_v1"
    const val CHANNEL_NAME = "LOWERVIBE Releases & Admin Alerts"
    const val PREFS_NAME = "lowervibe_notif_sync_prefs"

    const val JOB_ID_PERIODIC = 7071
    const val JOB_ID_NETWORK_RECOVERY = 7072
    const val UPDATE_AVAILABLE_NOTIFICATION_ID = 2012

    private const val DEFAULT_PROJECT_ID = "lowervibemusic"
    private const val DEFAULT_DATABASE_ID = "ai-studio-lowervibe-b2e45d28-38e1-4e03-bbe9-11eddd11a756"
    private const val DEFAULT_ORIGIN = "https://lowervibemusic.web.app"
    private const val UPDATE_MANIFEST_URL = "$DEFAULT_ORIGIN/downloads/lowervibe-v2.manifest.json"
    private const val FALLBACK_VERSION_NAME = "2.4.1"
    private const val FALLBACK_VERSION_CODE = 8

    private const val KEY_PROJECT_ID = "project_id"
    private const val KEY_API_KEY = "api_key"
    private const val KEY_DATABASE_ID = "database_id"
    private const val KEY_USER_ID = "user_id"
    private const val KEY_USER_EMAIL = "user_email"
    private const val KEY_ID_TOKEN = "id_token"
    private const val KEY_REFRESH_TOKEN = "refresh_token"
    private const val KEY_IS_SIGNED_IN = "is_signed_in"
    private const val KEY_PRODUCT_NEWS_PUSH = "product_news_push"
    private const val KEY_NEW_RELEASES_PUSH = "new_releases_push"
    private const val KEY_PAYOUT_UPDATES_PUSH = "payout_updates_push"
    private const val KEY_LAST_SEEN_MS = "last_seen_ms"
    private const val KEY_INSTALL_BASELINE_MS = "install_baseline_ms"
    private const val KEY_DELIVERED_IDS_JSON = "delivered_ids_json"
    private const val KEY_DELIVERED_SIGNATURES_JSON = "delivered_sigs_json"
    private const val KEY_NOTIFIED_UPDATE_VERSION_CODE = "notified_update_version_code"
    private const val KEY_LAST_REMOTE_UPDATE_CODE = "last_remote_update_code"

    private val bgExecutor = Executors.newCachedThreadPool()

    fun getInstalledVersionCode(context: Context): Int {
        return runCatching {
            val info = context.packageManager.getPackageInfo(context.packageName, 0)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                info.versionCode
            }
        }.getOrDefault(FALLBACK_VERSION_CODE).coerceAtLeast(1)
    }

    fun getInstalledVersionName(context: Context): String {
        return runCatching {
            val info = context.packageManager.getPackageInfo(context.packageName, 0)
            info.versionName?.trim().takeIf { !it.isNullOrEmpty() } ?: FALLBACK_VERSION_NAME
        }.getOrDefault(FALLBACK_VERSION_NAME)
    }

    fun cancelObsoleteUpdateNotifications(
        context: Context,
        installedVersionCode: Int = getInstalledVersionCode(context)
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val lastRemote = prefs.getInt(KEY_LAST_REMOTE_UPDATE_CODE, 0)
        val lastNotified = prefs.getInt(KEY_NOTIFIED_UPDATE_VERSION_CODE, 0)

        // Cancel only when installed APK is genuinely up to date (or right after package replacement before next check)
        val isUpToDate =
            (lastRemote > 0 && installedVersionCode >= lastRemote) ||
                (lastRemote <= 0 && (lastNotified <= 0 || installedVersionCode >= lastNotified))
        if (isUpToDate) {
            runCatching {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.cancel(UPDATE_AVAILABLE_NOTIFICATION_ID)
                if (installedVersionCode >= lastRemote && lastRemote > 0) {
                    nm.cancel(LowervibeUpdateManager.NOTIFICATION_ID)
                }
            }
            if (lastNotified > 0 && installedVersionCode >= lastNotified) {
                prefs.edit()
                    .putInt(KEY_NOTIFIED_UPDATE_VERSION_CODE, 0)
                    .putInt(KEY_LAST_REMOTE_UPDATE_CODE, 0)
                    .apply()
            }
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }

    fun ensureAlertsChannel(context: Context): NotificationManager {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val existing = nm.getNotificationChannel(CHANNEL_ID)
            if (existing == null) {
                val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                val audioAttr = AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build()
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Instant notifications from LOWERVIBE administrators, new drops, and account alerts"
                    enableLights(true)
                    lightColor = 0xFFC6FF3D.toInt()
                    enableVibration(true)
                    vibrationPattern = longArrayOf(0, 140, 60, 140)
                    setShowBadge(true)
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                    setSound(soundUri, audioAttr)
                }
                nm.createNotificationChannel(channel)
            }
        }
        return nm
    }

    fun sanitizeRoute(raw: String?): String {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return "/"
        return when {
            trimmed.startsWith("/") -> trimmed
            trimmed.startsWith("https://lowervibemusic.web.app") -> {
                trimmed.removePrefix("https://lowervibemusic.web.app").ifBlank { "/" }
            }
            else -> "/"
        }
    }

    private fun isDeviceConnected(context: Context): Boolean {
        return runCatching {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return false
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

    @Synchronized
    private fun markIdDelivered(context: Context, id: String, signature: String? = null): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val rawIds = prefs.getString(KEY_DELIVERED_IDS_JSON, "[]") ?: "[]"
        val idsArr = runCatching { JSONArray(rawIds) }.getOrNull() ?: JSONArray()
        val idsList = ArrayList<String>(idsArr.length() + 1)
        for (i in 0 until idsArr.length()) {
            val v = idsArr.optString(i)
            if (v.isNotBlank()) idsList.add(v)
        }
        if (idsList.contains(id)) return false

        val sigList = ArrayList<String>()
        if (!signature.isNullOrBlank()) {
            val rawSigs = prefs.getString(KEY_DELIVERED_SIGNATURES_JSON, "[]") ?: "[]"
            val sigArr = runCatching { JSONArray(rawSigs) }.getOrNull() ?: JSONArray()
            for (i in 0 until sigArr.length()) {
                val s = sigArr.optString(i)
                if (s.isNotBlank()) sigList.add(s)
            }
            if (sigList.contains(signature)) {
                return false
            }
            sigList.add(signature)
        }

        idsList.add(id)
        val trimmedIds = if (idsList.size > 250) idsList.takeLast(250) else idsList
        val nextIdsJson = JSONArray().apply { trimmedIds.forEach { put(it) } }.toString()

        val editor = prefs.edit().putString(KEY_DELIVERED_IDS_JSON, nextIdsJson)
        if (!signature.isNullOrBlank()) {
            val trimmedSigs = if (sigList.size > 150) sigList.takeLast(150) else sigList
            editor.putString(
                KEY_DELIVERED_SIGNATURES_JSON,
                JSONArray().apply { trimmedSigs.forEach { put(it) } }.toString()
            )
        }
        editor.apply()
        return true
    }

    @Synchronized
    private fun wasIdDelivered(context: Context, id: String, signature: String? = null): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val rawIds = prefs.getString(KEY_DELIVERED_IDS_JSON, "[]") ?: "[]"
        val idsArr = runCatching { JSONArray(rawIds) }.getOrNull() ?: JSONArray()
        for (i in 0 until idsArr.length()) {
            if (idsArr.optString(i) == id) return true
        }
        if (!signature.isNullOrBlank()) {
            val rawSigs = prefs.getString(KEY_DELIVERED_SIGNATURES_JSON, "[]") ?: "[]"
            val sigArr = runCatching { JSONArray(rawSigs) }.getOrNull() ?: JSONArray()
            for (i in 0 until sigArr.length()) {
                if (sigArr.optString(i) == signature) return true
            }
        }
        return false
    }

    private fun downloadArtworkBitmap(rawUrl: String?): Bitmap? {
        val clean = rawUrl?.trim().orEmpty()
        if (!clean.startsWith("https://")) return null
        var conn: HttpURLConnection? = null
        return runCatching {
            val connection = (URL(clean).openConnection() as HttpURLConnection).apply {
                connectTimeout = 3500
                readTimeout = 4000
                instanceFollowRedirects = true
                requestMethod = "GET"
            }
            conn = connection
            connection.inputStream.use { stream ->
                val raw = BitmapFactory.decodeStream(stream) ?: return null
                val maxDim = 512
                if (raw.width > maxDim || raw.height > maxDim) {
                    val scale = minOf(maxDim.toFloat() / raw.width, maxDim.toFloat() / raw.height)
                    Bitmap.createScaledBitmap(
                        raw,
                        (raw.width * scale).toInt().coerceAtLeast(1),
                        (raw.height * scale).toInt().coerceAtLeast(1),
                        true
                    )
                } else {
                    raw
                }
            }
        }.getOrNull().also {
            runCatching { conn?.disconnect() }
        }
    }

    fun showNotificationFromJs(context: Context, payloadJson: String) {
        bgExecutor.execute {
            runCatching {
                val obj = JSONObject(payloadJson)
                val id = obj.optString("id").ifBlank { "lv-${System.currentTimeMillis()}" }
                val title = obj.optString("title").ifBlank { "LOWERVIBE" }
                val body = obj.optString("body").ifBlank { "New update waiting in LOWERVIBE." }
                val route = sanitizeRoute(obj.optString("route"))
                val imageUrl = obj.optString("imageUrl").ifBlank { null }

                if (id.startsWith("apk-update-v")) {
                    val targetCode = id.removePrefix("apk-update-v").toIntOrNull() ?: 0
                    val installedCode = getInstalledVersionCode(context)
                    if (targetCode > 0 && installedCode >= targetCode) {
                        cancelObsoleteUpdateNotifications(context, installedCode)
                        return@runCatching
                    }
                    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    val alreadyNotified = prefs.getInt(KEY_NOTIFIED_UPDATE_VERSION_CODE, 0)
                    if (targetCode > 0 && targetCode <= alreadyNotified) {
                        return@runCatching
                    }
                    if (targetCode > 0) {
                        prefs.edit()
                            .putInt(KEY_NOTIFIED_UPDATE_VERSION_CODE, targetCode)
                            .putInt(KEY_LAST_REMOTE_UPDATE_CODE, targetCode)
                            .apply()
                    }
                    postAndroidNotification(
                        context = context,
                        notifId = id,
                        title = title,
                        body = body,
                        route = if (route == "/") "/?checkUpdate=1" else route,
                        imageUrl = imageUrl,
                        fixedAndroidId = UPDATE_AVAILABLE_NOTIFICATION_ID
                    )
                    return@runCatching
                }

                val sig = "${title.trim().lowercase()}|${body.trim().lowercase()}"
                markIdDelivered(context, id, sig)
                postAndroidNotification(context, id, title, body, route, imageUrl)
            }
        }
    }

    fun postAndroidNotification(
        context: Context,
        notifId: String,
        title: String,
        body: String,
        route: String = "/",
        imageUrl: String? = null,
        fixedAndroidId: Int? = null
    ) {
        if (!hasNotificationPermission(context)) return
        val nm = ensureAlertsChannel(context)
        val cleanRoute = sanitizeRoute(route)
        val fullUrl = "$DEFAULT_ORIGIN$cleanRoute"

        val openIntent = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse(fullUrl)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("resumeUrl", fullUrl)
        }

        val reqCode = fixedAndroidId ?: (notifId.hashCode() and 0x7FFFFFFF).coerceAtLeast(3000)
        val pendingIntent = PendingIntent.getActivity(
            context,
            reqCode,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val artwork = downloadArtworkBitmap(imageUrl)

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(context, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(context)
        }

        builder
            .setSmallIcon(R.drawable.ic_stat_lowervibe)
            .setColor(0xFFC6FF3D.toInt())
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true)
            .setContentIntent(pendingIntent)

        if (artwork != null) {
            builder.setLargeIcon(artwork)
            builder.style = Notification.BigPictureStyle()
                .bigPicture(artwork)
                .bigLargeIcon(null as Bitmap?)
                .setBigContentTitle(title)
                .setSummaryText(body)
        } else {
            builder.style = Notification.BigTextStyle()
                .setBigContentTitle(title)
                .bigText(body)
        }

        val androidNotifId = fixedAndroidId ?: (10000 + (notifId.hashCode() and 0x0FFFFFFF))
        runCatching { nm.notify(androidNotifId, builder.build()) }
    }

    fun saveSyncConfig(context: Context, configJson: String) {
        runCatching {
            val obj = JSONObject(configJson)
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val nowMs = System.currentTimeMillis()
            val existingBaseline = prefs.getLong(KEY_INSTALL_BASELINE_MS, 0L)
            val incomingLastSeen = obj.optLong("lastSeenMs", 0L)
            val prevLastSeen = prefs.getLong(KEY_LAST_SEEN_MS, 0L)
            val effectiveLastSeen = maxOf(prevLastSeen, incomingLastSeen)

            prefs.edit().apply {
                putString(KEY_PROJECT_ID, obj.optString("projectId").ifBlank { DEFAULT_PROJECT_ID })
                putString(KEY_API_KEY, obj.optString("apiKey"))
                putString(KEY_DATABASE_ID, obj.optString("databaseId").ifBlank { DEFAULT_DATABASE_ID })
                putString(KEY_USER_ID, obj.optString("userId"))
                putString(KEY_USER_EMAIL, obj.optString("userEmail"))
                val token = obj.optString("idToken")
                if (token.isNotBlank()) putString(KEY_ID_TOKEN, token)
                val refresh = obj.optString("refreshToken")
                if (refresh.isNotBlank()) putString(KEY_REFRESH_TOKEN, refresh)
                putBoolean(KEY_IS_SIGNED_IN, obj.optBoolean("isSignedIn", false))
                putBoolean(KEY_PRODUCT_NEWS_PUSH, obj.optBoolean("productNewsPush", true))
                putBoolean(KEY_NEW_RELEASES_PUSH, obj.optBoolean("newReleasesPush", true))
                putBoolean(KEY_PAYOUT_UPDATES_PUSH, obj.optBoolean("payoutUpdatesPush", true))
                if (existingBaseline <= 0L) {
                    putLong(KEY_INSTALL_BASELINE_MS, nowMs - 60_000L)
                }
                if (effectiveLastSeen > 0L) {
                    putLong(KEY_LAST_SEEN_MS, effectiveLastSeen)
                }
            }.apply()

            scheduleBackgroundSync(context, immediateOnNetwork = true)
        }
    }

    fun scheduleBackgroundSync(context: Context, immediateOnNetwork: Boolean = false) {
        val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
        val component = ComponentName(context, LowervibeNotifSyncJobService::class.java)

        val existingPeriodic = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            scheduler.getPendingJob(JOB_ID_PERIODIC)
        } else {
            scheduler.allPendingJobs.firstOrNull { it.id == JOB_ID_PERIODIC }
        }
        if (existingPeriodic == null) {
            val periodic = JobInfo.Builder(JOB_ID_PERIODIC, component)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build()
            runCatching { scheduler.schedule(periodic) }
        }

        if (immediateOnNetwork) {
            // Fires immediately once internet connectivity is available (even after hours offline & app closed)
            val recovery = JobInfo.Builder(JOB_ID_NETWORK_RECOVERY, component)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setMinimumLatency(1500L)
                .setPersisted(true)
                .build()
            runCatching { scheduler.schedule(recovery) }
        }
    }

    fun triggerImmediateSyncAsync(context: Context) {
        val appCtx = context.applicationContext
        bgExecutor.execute {
            runCatching { fetchAndDeliverMissedNotifications(appCtx) }
        }
    }

    fun checkAndNotifyAppUpdate(context: Context): Boolean {
        if (!isDeviceConnected(context)) return false
        var conn: HttpURLConnection? = null
        return try {
            val installedCode = getInstalledVersionCode(context)
            val url = URL("$UPDATE_MANIFEST_URL?t=${System.currentTimeMillis()}")
            val connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 5000
                readTimeout = 7000
                instanceFollowRedirects = true
                useCaches = false
                setRequestProperty("Cache-Control", "no-cache")
            }
            conn = connection
            if (connection.responseCode !in 200..299) return false
            val raw = BufferedReader(InputStreamReader(connection.inputStream)).use { it.readText() }
            val manifest = JSONObject(raw)
            val remoteCode = manifest.optInt("versionCode", 0)
            if (remoteCode <= 0) return false
            val remoteName = manifest.optString("versionName", FALLBACK_VERSION_NAME).ifBlank { FALLBACK_VERSION_NAME }
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().putInt(KEY_LAST_REMOTE_UPDATE_CODE, remoteCode).apply()

            if (installedCode >= remoteCode) {
                cancelObsoleteUpdateNotifications(context, installedCode)
                return true
            }

            if (!hasNotificationPermission(context)) return true
            val alreadyNotified = prefs.getInt(KEY_NOTIFIED_UPDATE_VERSION_CODE, 0)
            if (remoteCode > alreadyNotified) {
                val notesArr = manifest.optJSONArray("releaseNotes")
                val firstNote = if (notesArr != null && notesArr.length() > 0) {
                    notesArr.optString(0).trim()
                } else {
                    ""
                }
                val body = if (firstNote.isNotEmpty()) {
                    "New version ready — $firstNote Tap to install."
                } else {
                    "A new LOWERVIBE v$remoteName update is ready. Tap to install now."
                }
                prefs.edit().putInt(KEY_NOTIFIED_UPDATE_VERSION_CODE, remoteCode).apply()
                postAndroidNotification(
                    context = context,
                    notifId = "apk-update-v$remoteCode",
                    title = "LOWERVIBE v$remoteName Update Available",
                    body = body,
                    route = "/?checkUpdate=1",
                    imageUrl = null,
                    fixedAndroidId = UPDATE_AVAILABLE_NOTIFICATION_ID
                )
            }
            true
        } catch (_: Exception) {
            false
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    private fun refreshFirebaseIdToken(apiKey: String, refreshToken: String): Pair<String, String>? {
        if (apiKey.isBlank() || refreshToken.isBlank()) return null
        var conn: HttpURLConnection? = null
        return runCatching {
            val url = URL("https://securetoken.googleapis.com/v1/token?key=$apiKey")
            val connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 5000
                readTimeout = 6000
                doOutput = true
                setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
            }
            conn = connection
            val body = "grant_type=refresh_token&refresh_token=${Uri.encode(refreshToken)}"
            OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { it.write(body) }
            if (connection.responseCode !in 200..299) return null
            val resp = BufferedReader(InputStreamReader(connection.inputStream)).use { it.readText() }
            val json = JSONObject(resp)
            val nextId = json.optString("id_token")
            val nextRefresh = json.optString("refresh_token").ifBlank { refreshToken }
            if (nextId.isBlank()) null else (nextId to nextRefresh)
        }.getOrNull().also {
            runCatching { conn?.disconnect() }
        }
    }

    private fun parseIsoToMs(raw: String?): Long {
        if (raw.isNullOrBlank()) return 0L
        var normalized = raw.trim()
        // Trim micro/nano seconds to milliseconds and normalize +00:00 -> Z for older Android APIs (API 23)
        normalized = normalized.replace(Regex("(\\.\\d{3})\\d+"), "$1")
        if (normalized.endsWith("+00:00")) {
            normalized = normalized.removeSuffix("+00:00") + "Z"
        }
        val formats = arrayOf(
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'"
        )
        for (pattern in formats) {
            val parsed = runCatching {
                SimpleDateFormat(pattern, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }.parse(normalized)?.time
            }.getOrNull()
            if (parsed != null && parsed > 0L) return parsed
        }
        return 0L
    }

    private fun fsString(fields: JSONObject?, key: String): String {
        val obj = fields?.optJSONObject(key) ?: return ""
        return obj.optString("stringValue", "")
    }

    private fun fsBoolean(fields: JSONObject?, key: String, fallback: Boolean = false): Boolean {
        val obj = fields?.optJSONObject(key) ?: return fallback
        return if (obj.has("booleanValue")) obj.optBoolean("booleanValue", fallback) else fallback
    }

    private fun fsReadByContains(fields: JSONObject?, userId: String): Boolean {
        if (userId.isBlank()) return false
        val arr = fields?.optJSONObject("readBy")
            ?.optJSONObject("arrayValue")
            ?.optJSONArray("values") ?: return false
        for (i in 0 until arr.length()) {
            if (arr.optJSONObject(i)?.optString("stringValue") == userId) return true
        }
        return false
    }

    private data class PendingAlertRecord(
        val id: String,
        val title: String,
        val body: String,
        val type: String,
        val category: String,
        val route: String,
        val artworkUrl: String?,
        val createdAtMs: Long,
        val signature: String
    )

    private fun runFirestoreQuery(
        projectId: String,
        databaseId: String,
        bearerToken: String?,
        structuredQuery: JSONObject
    ): Pair<Int, JSONArray> {
        val encodedDb = Uri.encode(databaseId)
        val endpoint = "https://firestore.googleapis.com/v1/projects/$projectId/databases/$encodedDb/documents:runQuery"
        var conn: HttpURLConnection? = null
        return try {
            val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 5000
                readTimeout = 7000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                if (!bearerToken.isNullOrBlank()) {
                    setRequestProperty("Authorization", "Bearer $bearerToken")
                }
            }
            conn = connection
            val payload = JSONObject().put("structuredQuery", structuredQuery).toString()
            OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { it.write(payload) }
            val status = connection.responseCode
            val stream = if (status in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream ?: return status to JSONArray()
            }
            val raw = BufferedReader(InputStreamReader(stream)).use { it.readText() }
            val arr = runCatching { JSONArray(raw) }.getOrNull() ?: JSONArray()
            status to arr
        } finally {
            runCatching { conn?.disconnect() }
        }
    }

    private fun buildNotificationsQuery(field: String, value: String, maxDocs: Int): JSONObject {
        return JSONObject()
            .put("from", JSONArray().put(JSONObject().put("collectionId", "notifications")))
            .put(
                "where",
                JSONObject().put(
                    "fieldFilter",
                    JSONObject()
                        .put("field", JSONObject().put("fieldPath", field))
                        .put("op", "EQUAL")
                        .put("value", JSONObject().put("stringValue", value))
                )
            )
            .put("limit", maxDocs)
    }

    private fun parseRunQueryDocs(arr: JSONArray, uidToCheckRead: String): List<PendingAlertRecord> {
        val list = ArrayList<PendingAlertRecord>()
        for (i in 0 until arr.length()) {
            val row = arr.optJSONObject(i) ?: continue
            val doc = row.optJSONObject("document") ?: continue
            val fields = doc.optJSONObject("fields") ?: continue
            val docId = fsString(fields, "id").ifBlank {
                doc.optString("name").substringAfterLast('/')
            }
            if (docId.isBlank()) continue
            if (uidToCheckRead.isNotBlank() && fsReadByContains(fields, uidToCheckRead)) continue

            val title = fsString(fields, "title").trim()
            val message = fsString(fields, "message").trim()
            if (title.isBlank() || message.isBlank()) continue

            val type = fsString(fields, "type").ifBlank { "platform_announcement" }
            val category = fsString(fields, "category")
            val route = sanitizeRoute(fsString(fields, "actionRoute"))
            val artwork = fsString(fields, "artworkUrl").trim().takeIf { it.startsWith("https://") }
            val createdMs = parseIsoToMs(fsString(fields, "createdAt"))

            list.add(
                PendingAlertRecord(
                    id = docId,
                    title = title,
                    body = message,
                    type = type,
                    category = category,
                    route = route,
                    artworkUrl = artwork,
                    createdAtMs = createdMs,
                    signature = "${title.lowercase()}|${message.lowercase()}"
                )
            )
        }
        return list
    }

    fun fetchAndDeliverMissedNotifications(context: Context): Boolean {
        if (!isDeviceConnected(context)) return false
        // Always check for new app updates & auto-cancel obsolete update alerts once installed
        runCatching { checkAndNotifyAppUpdate(context) }
        if (!hasNotificationPermission(context)) return true

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val projectId = prefs.getString(KEY_PROJECT_ID, DEFAULT_PROJECT_ID)?.ifBlank { DEFAULT_PROJECT_ID }
            ?: DEFAULT_PROJECT_ID
        val databaseId = prefs.getString(KEY_DATABASE_ID, DEFAULT_DATABASE_ID)?.ifBlank { DEFAULT_DATABASE_ID }
            ?: DEFAULT_DATABASE_ID
        val apiKey = prefs.getString(KEY_API_KEY, "").orEmpty()
        val userId = prefs.getString(KEY_USER_ID, "").orEmpty()
        var idToken = prefs.getString(KEY_ID_TOKEN, "").orEmpty()
        var refreshToken = prefs.getString(KEY_REFRESH_TOKEN, "").orEmpty()
        val allowProductNews = prefs.getBoolean(KEY_PRODUCT_NEWS_PUSH, true)
        val allowNewReleases = prefs.getBoolean(KEY_NEW_RELEASES_PUSH, true)
        val allowPayouts = prefs.getBoolean(KEY_PAYOUT_UPDATES_PUSH, true)

        var baseline = prefs.getLong(KEY_INSTALL_BASELINE_MS, 0L)
        if (baseline <= 0L) {
            baseline = System.currentTimeMillis() - 60_000L
            prefs.edit().putLong(KEY_INSTALL_BASELINE_MS, baseline).apply()
        }
        val lastSeenMs = prefs.getLong(KEY_LAST_SEEN_MS, 0L)
        val cutoffMs = maxOf(lastSeenMs, baseline)

        val candidates = LinkedHashMap<String, PendingAlertRecord>()

        // 1. If signed in (or holding refresh token), query private + broadcast notifications first
        if (userId.isNotBlank() && (idToken.isNotBlank() || (refreshToken.isNotBlank() && apiKey.isNotBlank()))) {
            if (idToken.isBlank() && refreshToken.isNotBlank() && apiKey.isNotBlank()) {
                refreshFirebaseIdToken(apiKey, refreshToken)?.let { (newId, newRefresh) ->
                    idToken = newId
                    refreshToken = newRefresh
                    prefs.edit().putString(KEY_ID_TOKEN, newId).putString(KEY_REFRESH_TOKEN, newRefresh).apply()
                }
            }

            if (idToken.isNotBlank()) {
                var (statusAll, arrAll) = runFirestoreQuery(
                    projectId,
                    databaseId,
                    idToken,
                    buildNotificationsQuery("userId", "all", 40)
                )
                if ((statusAll == 401 || statusAll == 403) && refreshToken.isNotBlank() && apiKey.isNotBlank()) {
                    refreshFirebaseIdToken(apiKey, refreshToken)?.let { (newId, newRefresh) ->
                        idToken = newId
                        refreshToken = newRefresh
                        prefs.edit().putString(KEY_ID_TOKEN, newId).putString(KEY_REFRESH_TOKEN, newRefresh).apply()
                        val retried = runFirestoreQuery(
                            projectId,
                            databaseId,
                            idToken,
                            buildNotificationsQuery("userId", "all", 40)
                        )
                        statusAll = retried.first
                        arrAll = retried.second
                    }
                }
                if (statusAll in 200..299) {
                    parseRunQueryDocs(arrAll, userId).forEach { candidates[it.id] = it }
                }

                val (statusUser, arrUser) = runFirestoreQuery(
                    projectId,
                    databaseId,
                    idToken,
                    buildNotificationsQuery("userId", userId, 30)
                )
                if (statusUser in 200..299) {
                    parseRunQueryDocs(arrUser, userId).forEach { candidates[it.id] = it }
                }
            }
        }

        // 2. Always query public active Admin banners (works cleanly even offline -> online for guest APK users!)
        val bannersQuery = JSONObject()
            .put("from", JSONArray().put(JSONObject().put("collectionId", "banners")))
            .put(
                "where",
                JSONObject().put(
                    "fieldFilter",
                    JSONObject()
                        .put("field", JSONObject().put("fieldPath", "active"))
                        .put("op", "EQUAL")
                        .put("value", JSONObject().put("booleanValue", true))
                )
            )
            .put("limit", 15)

        val (bannerStatus, bannerArr) = runFirestoreQuery(projectId, databaseId, null, bannersQuery)
        if (bannerStatus in 200..299) {
            val nowMs = System.currentTimeMillis()
            for (i in 0 until bannerArr.length()) {
                val doc = bannerArr.optJSONObject(i)?.optJSONObject("document") ?: continue
                val fields = doc.optJSONObject("fields") ?: continue
                if (!fsBoolean(fields, "active", true)) continue
                val expiresMs = parseIsoToMs(fsString(fields, "expiresAt"))
                if (expiresMs > 0L && expiresMs <= nowMs) continue

                val bannerId = fsString(fields, "id").ifBlank { doc.optString("name").substringAfterLast('/') }
                val title = fsString(fields, "title").trim()
                val body = fsString(fields, "message").trim()
                if (bannerId.isBlank() || title.isBlank() || body.isBlank()) continue

                val key = "banner:$bannerId"
                candidates[key] = PendingAlertRecord(
                    id = key,
                    title = title,
                    body = body,
                    type = fsString(fields, "type").ifBlank { "platform_announcement" },
                    category = fsString(fields, "category"),
                    route = sanitizeRoute(fsString(fields, "actionRoute")),
                    artworkUrl = fsString(fields, "artworkUrl").trim().takeIf { it.startsWith("https://") },
                    createdAtMs = parseIsoToMs(fsString(fields, "createdAt")),
                    signature = "${title.lowercase()}|${body.lowercase()}"
                )
            }
        }

        // Filter to new unseen alerts (respecting preferences & deduplicating banner+notification duplicates)
        val seenSignatures = HashSet<String>()
        val toDeliver = candidates.values
            .filter { item ->
                val isEssential = item.category == "essential" ||
                    item.type in setOf("account_security", "maintenance", "artist_approved", "withdrawal_status", "system")
                if (!isEssential) {
                    if (item.type == "new_release" && !allowNewReleases) return@filter false
                    if (item.type in setOf("news", "platform_announcement", "new_feature") && !allowProductNews) {
                        return@filter false
                    }
                } else if (!allowPayouts && item.type == "withdrawal_status") {
                    return@filter false
                }

                if (item.createdAtMs > 0L && item.createdAtMs <= cutoffMs) return@filter false
                if (wasIdDelivered(context, item.id, item.signature)) return@filter false
                if (!seenSignatures.add(item.signature)) return@filter false
                true
            }
            .sortedBy { it.createdAtMs }
            .takeLast(4)

        var newestDeliveredMs = lastSeenMs
        for (item in toDeliver) {
            if (markIdDelivered(context, item.id, item.signature)) {
                postAndroidNotification(
                    context = context,
                    notifId = item.id,
                    title = item.title,
                    body = item.body,
                    route = item.route,
                    imageUrl = item.artworkUrl
                )
                if (item.createdAtMs > newestDeliveredMs) {
                    newestDeliveredMs = item.createdAtMs
                }
            }
        }

        if (newestDeliveredMs > lastSeenMs) {
            prefs.edit().putLong(KEY_LAST_SEEN_MS, newestDeliveredMs).apply()
        }
        return true
    }
}
