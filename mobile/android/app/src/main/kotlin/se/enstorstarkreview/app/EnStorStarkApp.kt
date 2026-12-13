package se.enstorstarkreview.app

import android.app.Application
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import kotlinx.coroutines.MainScope
import okhttp3.Cache
import okhttp3.OkHttpClient
import se.enstorstarkreview.app.model.ApiClient
import se.enstorstarkreview.app.model.AppModel
import se.enstorstarkreview.app.model.KeystoreStorage
import se.enstorstarkreview.app.model.LegacySession
import se.enstorstarkreview.app.model.PreferencesStorage
import se.enstorstarkreview.app.model.isTestLabDevice

class EnStorStarkApp : Application(), SingletonImageLoader.Factory {
    val model: AppModel by lazy {
        val http = OkHttpClient.Builder().cache(Cache(cacheDir.resolve("http"), 50L * 1024 * 1024)).build()
        AppModel(
            ApiClient(BuildConfig.DEFAULT_SERVER, http), KeystoreStorage(this), MainScope(), java.io.File(noBackupFilesDir, "unsaved-review"),
            PreferencesStorage(this), pushDevice, isTestLabDevice(this),
        )
    }

    /** Starts Firebase and the "Nya recensioner" channel when the build has a Firebase project. */
    private val pushDevice by lazy { FirebasePushDevice(this) }

    override fun onCreate() {
        super.onCreate()
        LegacySession.remove(this)
        // Before any Firebase service runs.
        pushDevice.isConfigured
    }

    /** Photos load through the API client: drafts need the token. */
    override fun newImageLoader(context: PlatformContext): ImageLoader = ImageLoader.Builder(context)
        .components { add(OkHttpNetworkFetcherFactory(callFactory = { model.api.http })) }
        .build()
}
