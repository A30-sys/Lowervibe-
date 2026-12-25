package app.web.lowervibemusic.app

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

class LowervibeUpdateProvider : ContentProvider() {

    companion object {
        private const val UPDATE_FILE_NAME = "LOWERVIBE-update.apk"

        fun getAuthority(context: android.content.Context): String {
            return "${context.packageName}.apkprovider"
        }

        fun getUpdateFile(context: android.content.Context): File {
            val dir = File(context.filesDir, "updates")
            if (!dir.exists()) dir.mkdirs()
            return File(dir, UPDATE_FILE_NAME)
        }

        fun getUpdateContentUri(context: android.content.Context): Uri {
            return Uri.parse("content://${getAuthority(context)}/updates/$UPDATE_FILE_NAME")
        }
    }

    override fun onCreate(): Boolean = true

    override fun getType(uri: Uri): String = "application/vnd.android.package-archive"

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?
    ): Cursor? {
        val ctx = context ?: return null
        val file = getUpdateFile(ctx)
        val cols = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val cursor = MatrixCursor(cols)
        val row = Array<Any?>(cols.size) { null }
        for (i in cols.indices) {
            when (cols[i]) {
                OpenableColumns.DISPLAY_NAME -> row[i] = UPDATE_FILE_NAME
                OpenableColumns.SIZE -> row[i] = if (file.exists()) file.length() else 0L
            }
        }
        cursor.addRow(row)
        return cursor
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val ctx = context ?: throw FileNotFoundException("Context unavailable")
        val file = getUpdateFile(ctx)
        if (!file.exists() || file.length() <= 0L) {
            throw FileNotFoundException("Update APK not found")
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

    override fun update(
        uri: Uri,
        values: ContentValues?,
        selection: String?,
        selectionArgs: Array<out String>?
    ): Int = 0
}
