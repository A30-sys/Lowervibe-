package app.web.lowervibemusic.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.view.KeyEvent
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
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
    }

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val scanExecutor = Executors.newSingleThreadExecutor()
    @Volatile
    private var activeOrigin: String = "https://lowervibemusic.web.app"
    private var retriedOfflineCache: Boolean = false

    private fun isAllowedLowervibeHost(host: String): Boolean {
        return host == "lowervibemusic.web.app" ||
            host == "lowervibemusic.firebaseapp.com" ||
            host.endsWith(".web.app") ||
            host.endsWith(".firebaseapp.com") ||
            host.endsWith(".run.app")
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
            } else {
                requestPermissions(arrayOf(perm), REQ_SCAN_AUDIO_PERM)
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        when (requestCode) {
            REQ_PICK_AUDIO_PERM -> launchAudioFilePicker()
            REQ_SCAN_AUDIO_PERM -> {
                if (granted) {
                    scanDeviceMediaStoreAudio()
                } else {
                    val js = "window.__lvOnNativeAudioScanDenied && window.__lvOnNativeAudioScanDenied('permission_denied');"
                    webView.post { webView.evaluateJavascript(js, null) }
                }
            }
        }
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
            webView.post { webView.evaluateJavascript(js, null) }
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

            var startOffset = 0L
            var contentLength = totalLength

            if (!rangeHeader.isNullOrBlank() && rangeHeader.startsWith("bytes=") && totalLength > 0L) {
                val spec = rangeHeader.removePrefix("bytes=").trim()
                val parts = spec.split("-", limit = 2)
                val parsedStart = parts.getOrNull(0)?.toLongOrNull() ?: 0L
                val parsedEnd = parts.getOrNull(1)?.toLongOrNull()
                startOffset = parsedStart.coerceIn(0L, totalLength - 1L)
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
    private fun launchAudioFilePicker() {
        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "audio/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            putExtra(
                Intent.EXTRA_MIME_TYPES,
                arrayOf("audio/mpeg", "audio/mp4", "audio/x-wav", "audio/wav", "audio/flac", "audio/aac", "audio/ogg", "audio/*")
            )
        }
        try {
            startActivityForResult(Intent.createChooser(intent, "Choose Songs"), REQ_FILE_CHOOSER)
        } catch (_: Exception) {
            filePathCallback?.onReceiveValue(null)
            filePathCallback = null
        }
    }

    private val mediaCommandReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != LowervibeMediaService.ACTION_NATIVE_COMMAND_BROADCAST) return
            val cmd = intent.getStringExtra(LowervibeMediaService.EXTRA_COMMAND).orEmpty()
            val posMs = intent.getStringExtra(LowervibeMediaService.EXTRA_POSITION_MS).orEmpty()
            if (cmd.isBlank()) return
            val js = "window.__lvOnNativeMediaCommand && window.__lvOnNativeMediaCommand(${JSONObject.quote(cmd)}, ${JSONObject.quote(posMs)});"
            webView.post {
                webView.evaluateJavascript(js, null)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled", "UnspecifiedRegisterReceiverFlag")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        isUiAlive = true

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF_PERM)
            }
        }

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString LowervibeAndroidAPK/2.0"
        }

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }

        webView.setDownloadListener { url, _, _, _, _ ->
            runCatching {
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                }
            }
        }

        webView.addJavascriptInterface(LowervibeJsBridge(this), "LowervibeAndroid")
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    Manifest.permission.READ_MEDIA_AUDIO
                } else {
                    Manifest.permission.READ_EXTERNAL_STORAGE
                }

                if (checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) {
                    launchAudioFilePicker()
                } else {
                    requestPermissions(arrayOf(perm), REQ_PICK_AUDIO_PERM)
                }
                return true
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                if (request != null) {
                    val deviceAudioResponse = interceptDeviceAudioRequest(request)
                    if (deviceAudioResponse != null) return deviceAudioResponse
                }
                return super.shouldInterceptRequest(view, request)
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
                if (url.scheme == "http" || url.scheme == "https") {
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val parsed = runCatching { Uri.parse(url.orEmpty()) }.getOrNull()
                val host = parsed?.host.orEmpty()
                if (parsed?.scheme == "https" && isAllowedLowervibeHost(host)) {
                    activeOrigin = "https://$host"
                    retriedOfflineCache = false
                    view?.settings?.cacheMode = WebSettings.LOAD_DEFAULT
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true && view != null) {
                    if (!retriedOfflineCache) {
                        retriedOfflineCache = true
                        view.settings.cacheMode = WebSettings.LOAD_CACHE_ELSE_NETWORK
                        view.reload()
                    } else {
                        val fallbackUrl = getString(R.string.lowervibe_start_url)
                        val offlineHtml = """
                            <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/>
                            <style>body{margin:0;background:#0a0b0a;color:#f4f7f2;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}
                            .card{max-width:360px;background:#141714;border:1px solid #262b26;border-radius:24px;padding:28px}
                            h2{margin:0 0 8px;font-size:20px}p{margin:0 0 20px;color:#9ea89e;font-size:14px;line-height:1.5}
                            a{display:inline-block;background:#c6ff3d;color:#0a0b0a;font-weight:800;text-decoration:none;padding:13px 22px;border-radius:14px;font-size:14px}</style></head>
                            <body><div class="card"><h2>You're Offline</h2>
                            <p>Connect to mobile data or Wi-Fi once to sync LOWERVIBE, then your saved &amp; device songs stay ready offline.</p>
                            <a href="$fallbackUrl">Retry Connection</a></div></body></html>
                        """.trimIndent()
                        view.loadDataWithBaseURL(null, offlineHtml, "text/html", "UTF-8", null)
                    }
                }
            }
        }

        val filter = IntentFilter(LowervibeMediaService.ACTION_NATIVE_COMMAND_BROADCAST)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(mediaCommandReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(mediaCommandReceiver, filter)
        }

        val initialUrl = intent?.data?.toString()
            ?: intent?.getStringExtra("resumeUrl")
            ?: getString(R.string.lowervibe_start_url)
        webView.loadUrl(initialUrl)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (::webView.isInitialized && webView.canGoBack()) {
                webView.goBack()
            } else {
                moveTaskToBack(true)
            }
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val uri: Uri? = intent.data
        if (uri != null) {
            webView.loadUrl(uri.toString())
        }
    }

    override fun onDestroy() {
        isUiAlive = false
        runCatching { unregisterReceiver(mediaCommandReceiver) }
        runCatching { scanExecutor.shutdownNow() }
        webView.destroy()
        super.onDestroy()
    }
}
