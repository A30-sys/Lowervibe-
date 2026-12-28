-keepclassmembers class app.web.lowervibemusic.app.LowervibeJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep public class app.web.lowervibemusic.app.MainActivity
-keep public class app.web.lowervibemusic.app.LockScreenPlayerActivity
-keep public class app.web.lowervibemusic.app.LowervibePermissionsActivity
-keep public class app.web.lowervibemusic.app.LowervibeMediaService
-keep public class app.web.lowervibemusic.app.LowervibeNotifSyncJobService
-keep public class app.web.lowervibemusic.app.LowervibeUpdateProvider
-keep public class app.web.lowervibemusic.app.LowervibeUpdateReceiver
-keep public class app.web.lowervibemusic.app.LowervibeReminderReceiver
-dontwarn android.webkit.**
