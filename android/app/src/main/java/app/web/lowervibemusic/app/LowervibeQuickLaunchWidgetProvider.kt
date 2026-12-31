package app.web.lowervibemusic.app

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/**
 * 4x1 LOWERVIBE Quick Launch Dock widget (Discover, Search, Offline Library, Top Charts).
 */
class LowervibeQuickLaunchWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        LowervibeWidgetUpdater.updateAll(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            AppWidgetManager.ACTION_APPWIDGET_UPDATE,
            Intent.ACTION_MY_PACKAGE_REPLACED -> {
                LowervibeWidgetUpdater.updateAll(context)
            }
        }
    }
}
