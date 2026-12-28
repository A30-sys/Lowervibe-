package app.web.lowervibemusic.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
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
            val targetFile = LowervibeUpdateProvider.getUpdateFile(appCtx)
            val tempFile = File(targetFile.parentFile, "LOWERVIBE-update.apk.part")
            try {
                if (tempFile.exists()) tempFile.delete()

                var downloaded = false
                var expectedSha256 = ""

                // 1. Try direct binary endpoint first if available (e.g. Cloud Run / Express server)
                if (directApkUrl.startsWith("https://")) {
                    downloaded = tryDirectApkDownload(appCtx, directApkUrl, tempFile)
                }

                // 2. Fallback seamlessly to Firebase Spark chunked JSON manifest
                if (!downloaded && !cancelled.get()) {
                    if (tempFile.exists()) tempFile.delete()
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

                val compatResult = verifyDownloadedApkCompatibility(appCtx, tempFile)
                if (!compatResult.first) {
                    tempFile.delete()
                    isBusy.set(false)
                    clearNotification(appCtx)
                    emitState(
                        "signature_conflict",
                        100,
                        compatResult.second
                            ?: "Installed app has an older test signature. Uninstall old LOWERVIBE once, then install LOWERVIBE-v2.apk from Chrome."
                    )
                    return@execute
                }

                if (targetFile.exists()) targetFile.delete()
                if (!tempFile.renameTo(targetFile)) {
                    tempFile.copyTo(targetFile, overwrite = true)
                    tempFile.delete()
                }

                isBusy.set(false)
                triggerInstallOrAskPermission(appCtx)
            } catch (e: Exception) {
                runCatching { if (tempFile.exists()) tempFile.delete() }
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

    private fun extractSignatureSha256Set(pkgInfo: PackageInfo?): Set<String> {
        if (pkgInfo == null) return emptySet()
        @Suppress("DEPRECATION")
        val rawSigs: Array<Signature>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = pkgInfo.signingInfo
            if (signingInfo != null) {
                if (signingInfo.hasMultipleSigners()) signingInfo.apkContentsSigners
                else signingInfo.signingCertificateHistory
            } else {
                pkgInfo.signatures
            }
        } else {
            pkgInfo.signatures
        }
        if (rawSigs == null || rawSigs.isEmpty()) return emptySet()
        val out = HashSet<String>(rawSigs.size)
        val md = MessageDigest.getInstance("SHA-256")
        for (sig in rawSigs) {
            val digest = md.digest(sig.toByteArray()).joinToString("") { "%02X".format(it) }
            out.add(digest)
            md.reset()
        }
        return out
    }

    private fun verifyDownloadedApkCompatibility(appCtx: Context, apkFile: File): Pair<Boolean, String?> {
        return runCatching {
            val pm = appCtx.packageManager
            @Suppress("DEPRECATION")
            val archiveFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageManager.GET_SIGNING_CERTIFICATES
            } else {
                PackageManager.GET_SIGNATURES
            }
            @Suppress("DEPRECATION")
            val archiveInfo = pm.getPackageArchiveInfo(apkFile.absolutePath, archiveFlags)
                ?: return Pair(false, "Downloaded package could not be verified. Please retry or download from Chrome.")
            if (!archiveInfo.packageName.equals(appCtx.packageName, ignoreCase = false)) {
                return Pair(false, "Update package ID mismatch (${archiveInfo.packageName}).")
            }

            @Suppress("DEPRECATION")
            val installedInfo = pm.getPackageInfo(appCtx.packageName, archiveFlags)
            val archiveCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                archiveInfo.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                archiveInfo.versionCode.toLong()
            }
            val installedCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                installedInfo.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                installedInfo.versionCode.toLong()
            }
            if (archiveCode <= installedCode) {
                return Pair(
                    false,
                    "This APK file (v${archiveInfo.versionName}) is not newer than your installed app (v${installedInfo.versionName}). Rebuild the new APK (v${BuildConfig.VERSION_NAME}) first."
                )
            }
            val archiveCerts = extractSignatureSha256Set(archiveInfo)
            val installedCerts = extractSignatureSha256Set(installedInfo)
            if (archiveCerts.isNotEmpty() && installedCerts.isNotEmpty()) {
                val sharesSigningKey = archiveCerts.any { installedCerts.contains(it) }
                if (!sharesSigningKey) {
                    return Pair(
                        false,
                        "Package conflicts with your existing LOWERVIBE test build signature. Uninstall old LOWERVIBE once, then install the latest LOWERVIBE-v2.apk from Chrome."
                    )
                }
            }
            Pair(true, null)
        }.getOrElse {
            Pair(true, null)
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
            val apkUri = LowervibeUpdateProvider.getUpdateContentUri(appCtx)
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
        return try {
            val connection = (URL(directApkUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 8000
                readTimeout = 20000
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/vnd.android.package-archive")
            }
            conn = connection
            val code = connection.responseCode
            val contentType = (connection.contentType ?: "").lowercase()
            if (code !in 200..299 || !contentType.contains("android.package-archive")) {
                false
            } else {
                val totalBytes = connection.contentLengthLong.coerceAtLeast(0L)
                if (totalBytes in 1..1024) {
                    false
                } else {
                    var aborted = false
                    connection.inputStream.use { input ->
                        FileOutputStream(destFile).use { output ->
                            val buf = ByteArray(16 * 1024)
                            var readTotal = 0L
                            var lastPct = -1
                            while (true) {
                                if (cancelled.get()) {
                                    aborted = true
                                    break
                                }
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
                    !aborted && destFile.length() > 100 * 1024L
                }
            }
        } catch (_: Exception) {
            false
        } finally {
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
        var lastErr: Exception? = null
        for (attempt in 1..2) {
            var conn: HttpURLConnection? = null
            try {
                val connection = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10000
                    readTimeout = 25000
                    instanceFollowRedirects = true
                }
                conn = connection
                if (connection.responseCode !in 200..299) {
                    throw IllegalStateException("Server returned HTTP ${connection.responseCode}")
                }
                val baos = ByteArrayOutputStream()
                connection.inputStream.use { input ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        baos.write(buf, 0, n)
                    }
                }
                return baos.toString("UTF-8")
            } catch (e: Exception) {
                lastErr = e
                if (attempt == 1 && !cancelled.get()) {
                    runCatching { Thread.sleep(600L) }
                }
            } finally {
                runCatching { conn?.disconnect() }
            }
        }
        throw (lastErr ?: IllegalStateException("Network request failed"))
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
