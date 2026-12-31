package app.web.lowervibemusic.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.util.Base64
import android.util.LruCache
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Lightweight, persistent offline artwork cache shared by:
 * - LowervibeMediaService (device top-bar notification & MediaSession metadata)
 * - LockScreenPlayerActivity (full-screen lock-screen player)
 * - Home-screen widgets (compact 4x1 & rich 4x2 player widgets)
 *
 * Keeps bitmaps on disk (max ~40 files, <= 512x512 JPEG) and in a small in-memory LRU cache
 * so song artwork never disappears when internet drops or the app restarts.
 */
object LowervibeArtworkCache {

    private const val CACHE_DIR_NAME = "artwork_cache"
    private const val CURRENT_COVER_FILE = "current_cover.jpg"
    private const val MAX_CACHE_FILES = 40
    private const val MAX_DIMENSION = 512
    private const val MAX_DOWNLOAD_BYTES = 6 * 1024 * 1024
    private const val PREF_LAST_ART_KEY = "last_cached_art_key"
    private const val PREF_LAST_ART_TRACK_ID = "last_cached_art_track_id"

    private val memoryCache = object : LruCache<String, Bitmap>(6) {
        override fun sizeOf(key: String, value: Bitmap): Int = 1
    }

    @Volatile
    private var cachedFallbackIcon: Bitmap? = null

    private fun cacheDir(context: Context): File {
        val dir = File(context.applicationContext.filesDir, CACHE_DIR_NAME)
        if (!dir.exists()) {
            runCatching { dir.mkdirs() }
        }
        return dir
    }

    private fun sha256(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        val sb = StringBuilder(digest.size * 2)
        for (b in digest) {
            sb.append(String.format("%02x", b))
        }
        return sb.toString()
    }

    fun keyFor(url: String, trackId: String): String {
        val cleanUrl = url.trim()
        if (cleanUrl.isNotEmpty()) {
            // Keep key compact even for long data:image base64 URIs
            return sha256(cleanUrl)
        }
        val cleanTrack = trackId.trim()
        if (cleanTrack.isNotEmpty()) {
            return sha256("track:$cleanTrack")
        }
        return ""
    }

    private fun fileForKey(context: Context, key: String): File {
        return File(cacheDir(context), "$key.jpg")
    }

    fun getFallbackIcon(context: Context): Bitmap {
        cachedFallbackIcon?.let { if (!it.isRecycled) return it }
        return synchronized(this) {
            cachedFallbackIcon?.let { if (!it.isRecycled) return it }
            val decoded = BitmapFactory.decodeResource(
                context.applicationContext.resources,
                R.drawable.ic_launcher
            )
            cachedFallbackIcon = decoded
            decoded
        }
    }

    fun decodeDownsampled(bytes: ByteArray, maxDim: Int = MAX_DIMENSION): Bitmap? {
        if (bytes.isEmpty()) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while ((bounds.outWidth / sample) > maxDim || (bounds.outHeight / sample) > maxDim) {
            sample *= 2
        }
        val opts = BitmapFactory.Options().apply {
            inSampleSize = sample.coerceAtLeast(1)
            inPreferredConfig = Bitmap.Config.RGB_565
        }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
    }

    private fun decodeFileDownsampled(file: File, maxDim: Int = MAX_DIMENSION): Bitmap? {
        if (!file.exists() || file.length() <= 0L) return null
        return runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            var sample = 1
            while ((bounds.outWidth / sample) > maxDim || (bounds.outHeight / sample) > maxDim) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sample.coerceAtLeast(1)
                inPreferredConfig = Bitmap.Config.RGB_565
            }
            BitmapFactory.decodeFile(file.absolutePath, opts)
        }.getOrNull()
    }

    /**
     * Loads artwork instantly from memory or disk cache without hitting the network.
     * Falls back to last_cached_cover ONLY when it belongs to the same track (or same URL).
     */
    fun loadCachedOnly(context: Context, url: String, trackId: String, allowAnyLastCover: Boolean = false): Bitmap? {
        val appCtx = context.applicationContext
        val key = keyFor(url, trackId)

        if (key.isNotEmpty()) {
            memoryCache.get(key)?.let { if (!it.isRecycled) return it }
            val diskFile = fileForKey(appCtx, key)
            decodeFileDownsampled(diskFile)?.let { bmp ->
                diskFile.setLastModified(System.currentTimeMillis())
                memoryCache.put(key, bmp)
                return bmp
            }
        }

        // Also check track-keyed alias in case URL changed slightly while offline
        val cleanTrack = trackId.trim()
        if (cleanTrack.isNotEmpty()) {
            val trackKey = sha256("track:$cleanTrack")
            memoryCache.get(trackKey)?.let { if (!it.isRecycled) return it }
            val trackFile = fileForKey(appCtx, trackKey)
            decodeFileDownsampled(trackFile)?.let { bmp ->
                trackFile.setLastModified(System.currentTimeMillis())
                memoryCache.put(trackKey, bmp)
                return bmp
            }
        }

        // Active track persistent mirror (survives service kills, offline restarts, and transient URL drops)
        val prefs = appCtx.getSharedPreferences(LowervibeMediaService.PREFS_NAME, Context.MODE_PRIVATE)
        val lastKey = prefs.getString(PREF_LAST_ART_KEY, "").orEmpty()
        val lastTrackId = prefs.getString(PREF_LAST_ART_TRACK_ID, "").orEmpty()
        val matchesTrack = cleanTrack.isNotEmpty() && lastTrackId == cleanTrack
        val matchesKey = key.isNotEmpty() && lastKey == key
        if (matchesTrack || matchesKey || allowAnyLastCover) {
            val currentFile = File(cacheDir(appCtx), CURRENT_COVER_FILE)
            decodeFileDownsampled(currentFile)?.let { bmp ->
                if (key.isNotEmpty()) memoryCache.put(key, bmp)
                return bmp
            }
        }
        return null
    }

    /**
     * Fetches artwork from disk, data: URI, content:// URI, or HTTP(S), saves it persistently
     * for offline use, and returns the decoded Bitmap. Never deletes previously cached artwork.
     */
    fun fetchAndCache(context: Context, url: String, trackId: String): Bitmap? {
        val appCtx = context.applicationContext
        val cleanUrl = url.trim()
        val key = keyFor(cleanUrl, trackId)

        // 1. Check disk/memory cache first (instant & offline-safe)
        loadCachedOnly(appCtx, cleanUrl, trackId, allowAnyLastCover = false)?.let { cached ->
            mirrorAsCurrentIfNeeded(appCtx, cached, key, trackId)
            return cached
        }

        if (cleanUrl.isEmpty()) return null

        // 2. Decode from supported source
        val decoded: Bitmap? = when {
            cleanUrl.startsWith("data:image", ignoreCase = true) -> decodeDataUri(cleanUrl)
            cleanUrl.startsWith("content://", ignoreCase = true) -> decodeContentUri(appCtx, cleanUrl)
            cleanUrl.startsWith("http://", ignoreCase = true) || cleanUrl.startsWith("https://", ignoreCase = true) ->
                downloadHttpBitmap(cleanUrl)
            else -> null
        }

        if (decoded != null) {
            saveToDisk(appCtx, decoded, key, trackId)
            if (key.isNotEmpty()) {
                memoryCache.put(key, decoded)
            }
            val cleanTrack = trackId.trim()
            if (cleanTrack.isNotEmpty()) {
                memoryCache.put(sha256("track:$cleanTrack"), decoded)
            }
        }
        return decoded
    }

    private fun decodeDataUri(dataUri: String): Bitmap? {
        return runCatching {
            val commaIdx = dataUri.indexOf(',')
            if (commaIdx < 0) return@runCatching null
            val base64Part = dataUri.substring(commaIdx + 1)
            val bytes = Base64.decode(base64Part, Base64.DEFAULT)
            if (bytes.size > MAX_DOWNLOAD_BYTES) return@runCatching null
            decodeDownsampled(bytes, MAX_DIMENSION)
        }.getOrNull()
    }

    private fun decodeContentUri(context: Context, uriStr: String): Bitmap? {
        return runCatching {
            val uri = Uri.parse(uriStr)
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val bytes = stream.readBytes()
                if (bytes.isEmpty() || bytes.size > MAX_DOWNLOAD_BYTES) return@use null
                decodeDownsampled(bytes, MAX_DIMENSION)
            }
        }.getOrNull()
    }

    private fun downloadHttpBitmap(urlStr: String): Bitmap? {
        return runCatching {
            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                connectTimeout = 6000
                readTimeout = 6000
                instanceFollowRedirects = true
                doInput = true
                setRequestProperty("User-Agent", "LOWERVIBE-Android/2.4.3")
            }
            try {
                conn.connect()
                if (conn.responseCode !in 200..299) return@runCatching null
                val bytes = conn.inputStream.use { it.readBytes() }
                if (bytes.isEmpty() || bytes.size > MAX_DOWNLOAD_BYTES) return@runCatching null
                decodeDownsampled(bytes, MAX_DIMENSION)
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    private fun saveToDisk(context: Context, bmp: Bitmap, key: String, trackId: String) {
        runCatching {
            val dir = cacheDir(context)
            if (key.isNotEmpty()) {
                val target = File(dir, "$key.jpg")
                FileOutputStream(target).use { out ->
                    bmp.compress(Bitmap.CompressFormat.JPEG, 86, out)
                }
            }
            val cleanTrack = trackId.trim()
            if (cleanTrack.isNotEmpty()) {
                val trackTarget = File(dir, "${sha256("track:$cleanTrack")}.jpg")
                FileOutputStream(trackTarget).use { out ->
                    bmp.compress(Bitmap.CompressFormat.JPEG, 86, out)
                }
            }
            mirrorAsCurrentIfNeeded(context, bmp, key, trackId)
            pruneOldFiles(dir)
        }
    }

    private fun mirrorAsCurrentIfNeeded(context: Context, bmp: Bitmap, key: String, trackId: String) {
        runCatching {
            val prefs = context.getSharedPreferences(LowervibeMediaService.PREFS_NAME, Context.MODE_PRIVATE)
            val currentFile = File(cacheDir(context), CURRENT_COVER_FILE)
            val prevKey = prefs.getString(PREF_LAST_ART_KEY, "").orEmpty()
            val prevTrack = prefs.getString(PREF_LAST_ART_TRACK_ID, "").orEmpty()
            if (!currentFile.exists() || prevKey != key || (trackId.isNotBlank() && prevTrack != trackId)) {
                FileOutputStream(currentFile).use { out ->
                    bmp.compress(Bitmap.CompressFormat.JPEG, 86, out)
                }
                prefs.edit()
                    .putString(PREF_LAST_ART_KEY, key)
                    .putString(PREF_LAST_ART_TRACK_ID, trackId.trim())
                    .apply()
            }
        }
    }

    private fun pruneOldFiles(dir: File) {
        runCatching {
            val files = dir.listFiles { f -> f.isFile && f.name != CURRENT_COVER_FILE } ?: return
            if (files.size <= MAX_CACHE_FILES) return
            files.sortBy { it.lastModified() }
            val removeCount = files.size - MAX_CACHE_FILES
            for (i in 0 until removeCount) {
                runCatching { files[i].delete() }
            }
        }
    }

    /**
     * Renders a crisp rounded-square thumbnail for RemoteViews home-screen widgets.
     */
    fun toRoundedThumbnail(source: Bitmap, sizePx: Int = 192, radiusPx: Int = 28): Bitmap {
        val safeSize = sizePx.coerceIn(64, 320)
        val scaled = if (source.width == safeSize && source.height == safeSize) {
            source
        } else {
            val minSide = minOf(source.width, source.height).coerceAtLeast(1)
            val x = ((source.width - minSide) / 2).coerceAtLeast(0)
            val y = ((source.height - minSide) / 2).coerceAtLeast(0)
            val square = Bitmap.createBitmap(source, x, y, minSide, minSide)
            Bitmap.createScaledBitmap(square, safeSize, safeSize, true)
        }
        val output = Bitmap.createBitmap(safeSize, safeSize, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        }
        val rect = RectF(0f, 0f, safeSize.toFloat(), safeSize.toFloat())
        canvas.drawRoundRect(rect, radiusPx.toFloat(), radiusPx.toFloat(), paint)
        return output
    }
}
