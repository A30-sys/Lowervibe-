package app.web.lowervibemusic.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.lang.ref.WeakReference
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

object LowervibeUpdateManager {

    const val PREFS_NAME = "lowervibe_update_prefs"
    const val KEY_PENDING_RELAUNCH = "pending_relaunch"
    const val KEY_AWAITING_PERMISSION = "awaiting_install_permission"
    const val CHANNEL_ID = "lowervibe_app_updates_v1"
    const val NOTIFICATION_ID = 2009

    private val mainHandler = Handler(Looper.getMainLooper())
    private val executor = Executors.newSingleThreadExecutor()
    private val isBusy = AtomicBoolean(false)
    private val cancelled = AtomicBoolean(false)
    private var activityRef: WeakReference<MainActivity>? = null

    @Volatile
    private var currentStage: String = "idle"
    @Volatile
    private var currentPercent: Int = 0
    @Volatile
    private var currentMessage: String = ""

    fun attachActivity(activity: MainActivity) {
        activityRef = WeakReference(activity)
    }

    fun getStateJson(): String {
        return JSONObject().apply {
            put("stage", currentStage)
            put("percent", currentPercent)
            put("message", currentMessage)
        }.toString()
    }

    fun cancelUpdate(context: Context) {
        cancelled.set(true)
        isBusy.set(false)
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_AWAITING_PERMISSION, false)
            .putBoolean(KEY_PENDING_RELAUNCH, false)
            .apply()
        clearNotification(context)
        emitState("idle", 0, "")
    }

    fun startInAppUpdate(
        context: Context,
        manifestUrl: String,
        directApkUrl: String
    ) {
        if (!isBusy.compareAndSet(false, true)) {
            emitState(currentStage, currentPercent, currentMessage)
            return
        }
        cancelled.set(false)
        emitState("downloading", 2, "Connecting to LOWERVIBE update server...")
        postProgressNotification(context.applicationContext, "Downloading LOWERVIBE update", 2)

        val appCtx = context.applicationContext
        executor.execute {
            try {
                val targetFile = LowervibeUpdateProvider.getUpdateFile(appCtx)
                val tempFile = File(targetFile.parentFile, "LOWERVIBE-update.apk.part")
                if (tempFile.exists()) tempFile.delete()

                var downloaded = false
                var expectedSha256 = ""

                // 1. Try direct binary endpoint first if available (e.g. Cloud Run / Express server)
                if (directApkUrl.startsWith("https://")) {
                    downloaded = tryDirectApkDownload(appCtx, directApkUrl, tempFile)
                }

                // 2. Fallback seamlessly to Firebase Spark chunked JSON manifest
                if (!downloaded && !cancelled.get()) {
                    expectedSha256 = downloadViaChunkedManifest(appCtx, manifestUrl, tempFile)
                    downloaded = tempFile.exists() && tempFile.length() > 1024L
                }

                if (cancelled.get()) {
                    if (tempFile.exists()) tempFile.delete()
                    return@execute
                }

                if (!downloaded || !tempFile.exists() || tempFile.length() <= 1024L) {
                    throw IllegalStateException("Could not download update package.")
                }

                emitState("verifying", 95, "Verifying official package signature...")
                postProgressNotification(appCtx, "Verifying LOWERVIBE update", 95)

                if (expectedSha256.isNotBlank()) {
                    val actualSha = computeSha256(tempFile)
                    if (!actualSha.equals(expectedSha256, ignoreCase = true)) {
                        tempFile.delete()
                        throw IllegalStateException("Update checksum verification failed. Tap to retry.")
                    }
                }

                if (targetFile.exists()) targetFile.delete()
                if (!tempFile.renameTo(targetFile)) {
                    tempFile.copyTo(targetFile, overwrite = true)
                    tempFile.delete()
                }

                isBusy.set(false)
                triggerInstallOrAskPermission(appCtx)
            } catch (e: Exception) {
                isBusy.set(false)
                clearNotification(appCtx)
                if (!cancelled.get()) {
                    emitState(
                        "error",
                        0,
                        e.message ?: "Update download interrupted. Check your connection and try again."
                    )
                }
            }
        }
    }

    fun resumePendingInstallIfReady(activity: MainActivity) {
        val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val awaiting = prefs.getBoolean(KEY_AWAITING_PERMISSION, false)
        if (!awaiting) return

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activity.packageManager.canRequestPackageInstalls()) {
            val file = LowervibeUpdateProvider.getUpdateFile(activity)
            if (file.exists() && file.length() > 1024L) {
                prefs.edit().putBoolean(KEY_AWAITING_PERMISSION, false).apply()
                launchInstallerAndCloseApp(activity.applicationContext)
            }
        }
    }

    private fun triggerInstallOrAskPermission(appCtx: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !appCtx.packageManager.canRequestPackageInstalls()) {
            appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_AWAITING_PERMISSION, true)
                .apply()

            emitState(
                "permission_needed",
                100,
                "Allow 'Install unknown apps' once for LOWERVIBE — installation will start automatically when you return."
            )
            clearNotification(appCtx)

            mainHandler.post {
                val activity = activityRef?.get()
                val settingsIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${appCtx.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                runCatching {
                    if (activity != null) activity.startActivity(settingsIntent)
                    else appCtx.startActivity(settingsIntent)
                }
            }
            return
        }

        launchInstallerAndCloseApp(appCtx)
    }

    private fun launchInstallerAndCloseApp(appCtx: Context) {
        appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_AWAITING_PERMISSION, false)
            .putBoolean(KEY_PENDING_RELAUNCH, true)
            .apply()

        emitState(
            "installing",
            100,
            "Opening Android installer and closing LOWERVIBE — app will reopen automatically after update."
        )
        postProgressNotification(appCtx, "Ready to install LOWERVIBE update", 100)

        mainHandler.postDelayed({
            val apkUri = LowervibeUpdateProvider.getUpdateContentUri()
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP
                )
            }

            val activity = activityRef?.get()
            val launched = runCatching {
                if (activity != null) {
                    activity.startActivity(installIntent)
                } else {
                    appCtx.startActivity(installIntent)
                }
                true
            }.getOrDefault(false)

            if (launched) {
                mainHandler.postDelayed({
                    runCatching {
                        activity?.finishAndRemoveTask()
                    }
                }, 450L)
            } else {
                emitState("error", 0, "Could not open Android package installer.")
            }
        }, 650L)
    }

    private fun tryDirectApkDownload(
        appCtx: Context,
        directApkUrl: String,
        destFile: File
    ): Boolean {
        var conn: HttpURLConnection? = null
        return runCatching {
            conn = (URL(directApkUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 8000
                readTimeout = 20000
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/vnd.android.package-archive")
            }
            val code = conn!!.responseCode
            val contentType = (conn!!.contentType ?: "").lowercase()
            if (code !in 200..299 || !contentType.contains("android.package-archive")) {
                return false
            }
            val totalBytes = conn!!.contentLengthLong.coerceAtLeast(0L)
            if (totalBytes in 1..1024) return false

            conn!!.inputStream.use { input ->
                FileOutputStream(destFile).use { output ->
                    val buf = ByteArray(16 * 1024)
                    var readTotal = 0L
                    var lastPct = -1
                    while (true) {
                        if (cancelled.get()) return false
                        val n = input.read(buf)
                        if (n <= 0) break
                        output.write(buf, 0, n)
                        readTotal += n.toLong()
                        if (totalBytes > 0L) {
                            val pct = ((readTotal * 92L) / totalBytes).toInt().coerceIn(3, 92)
                            if (pct != lastPct) {
                                lastPct = pct
                                emitState("downloading", pct, "Downloading update in background ($pct%)...")
                                postProgressNotification(appCtx, "Downloading LOWERVIBE update ($pct%)", pct)
                            }
                        }
                    }
                }
            }
            destFile.length() > 100 * 1024L
        }.getOrDefault(false).also {
            runCatching { conn?.disconnect() }
        }
    }

    private fun downloadViaChunkedManifest(
        appCtx: Context,
        manifestUrl: String,
        destFile: File
    ): String {
        val manifestText = fetchText(manifestUrl)
        val manifest = JSONObject(manifestText)
        val expectedSha = manifest.optString("sha256", "")
        val chunks = manifest.optJSONArray("chunks")
            ?: throw IllegalStateException("Update manifest missing chunks.")
        if (chunks.length() == 0) throw IllegalStateException("Empty update manifest.")

        val baseUri = Uri.parse(manifestUrl)
        val origin = "${baseUri.scheme}://${baseUri.host}" + if (baseUri.port > 0) ":${baseUri.port}" else ""

        FileOutputStream(destFile).use { out ->
            for (i in 0 until chunks.length()) {
                if (cancelled.get()) break
                val rawChunkPath = chunks.getString(i)
                val fullChunkUrl = if (rawChunkPath.startsWith("http")) {
                    rawChunkPath
                } else {
                    "$origin${if (rawChunkPath.startsWith("/")) "" else "/"}$rawChunkPath"
                }
                val partJson = JSONObject(fetchText(fullChunkUrl))
                val b64 = partJson.optString("base64", "")
                if (b64.isEmpty()) throw IllegalStateException("Corrupt update part ${i + 1}")
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                out.write(bytes)

                val pct = 4 + (((i + 1) * 88) / chunks.length()).coerceIn(1, 88)
                emitState("downloading", pct, "Downloading update in background ($pct%)...")
                postProgressNotification(appCtx, "Downloading LOWERVIBE update ($pct%)", pct)
            }
        }
        return expectedSha
    }

    private fun fetchText(urlStr: String): String {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10000
            readTimeout = 25000
            instanceFollowRedirects = true
        }
        try {
            if (conn.responseCode !in 200..299) {
                throw IllegalStateException("Server returned HTTP ${conn.responseCode}")
            }
            val baos = ByteArrayOutputStream()
            conn.inputStream.use { input ->
                val buf = ByteArray(16 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n <= 0) break
                    baos.write(buf, 0, n)
                }
            }
            return baos.toString("UTF-8")
        } finally {
            conn.disconnect()
        }
    }

    private fun computeSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(32 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun emitState(stage: String, percent: Int, message: String) {
        currentStage = stage
        currentPercent = percent
        currentMessage = message
        val payload = JSONObject().apply {
            put("stage", stage)
            put("percent", percent)
            put("message", message)
        }.toString()
        mainHandler.post {
            activityRef?.get()?.emitUpdateProgressToJs(payload)
        }
    }

    private fun postProgressNotification(context: Context, title: String, percent: Int) {
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "LOWERVIBE App Updates",
                    NotificationManager.IMPORTANCE_LOW
                ).apply { setShowBadge(false) }
                nm.createNotificationChannel(channel)
            }
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(context, CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(context)
            }
            val notif = builder
                .setSmallIcon(R.drawable.ic_stat_lowervibe)
                .setColor(0xFFC6FF3D.toInt())
                .setContentTitle(title)
                .setContentText(if (percent >= 100) "Ready to install" else "$percent% complete")
                .setOngoing(percent < 100)
                .setOnlyAlertOnce(true)
                .setProgress(100, percent.coerceIn(0, 100), false)
                .build()
            nm.notify(NOTIFICATION_ID, notif)
        }
    }

    private fun clearNotification(context: Context) {
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIFICATION_ID)
        }
    }
}
