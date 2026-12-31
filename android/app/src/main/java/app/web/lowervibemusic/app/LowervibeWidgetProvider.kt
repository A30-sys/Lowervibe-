package app.web.lowervibemusic.app

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/**
 * Rich resizable 4x2 LOWERVIBE home-screen music player widget with synced lyrics, Like, and Repeat.
 */
class LowervibeWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        LowervibeWidgetUpdater.updateAll(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            AppWidgetManager.ACTION_APPWIDGET_UPDATE,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            LowervibeMediaService.ACTION_LOCK_SCREEN_STATE_BROADCAST -> {
                LowervibeWidgetUpdater.updateAll(context)
            }
        }
    }
}
