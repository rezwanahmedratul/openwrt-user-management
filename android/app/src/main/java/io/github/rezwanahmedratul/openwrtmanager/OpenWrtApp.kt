package io.github.rezwanahmedratul.openwrtmanager

import android.app.Application
import io.github.rezwanahmedratul.openwrtmanager.data.ApiClient
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateService
import io.github.rezwanahmedratul.openwrtmanager.data.CacheStorage
import io.github.rezwanahmedratul.openwrtmanager.data.GitHubAppUpdateClient
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.SecureSessionStore
import io.github.rezwanahmedratul.openwrtmanager.data.SwrCacheStore
import io.github.rezwanahmedratul.openwrtmanager.data.UpdatePreferencesStore
import java.io.File

class OpenWrtApp : Application() {
    lateinit var repository: OpenWrtRepository
        private set

    lateinit var appUpdateService: AppUpdateService
        private set

    lateinit var updatePreferencesStore: UpdatePreferencesStore
        private set

    lateinit var updateCacheStore: CacheStorage
        private set

    override fun onCreate() {
        super.onCreate()
        val secureStore = SecureSessionStore(this)
        val cacheStore = SwrCacheStore(this)
        updatePreferencesStore = secureStore
        updateCacheStore = cacheStore
        repository = OpenWrtRepository(
            secureStore = secureStore,
            cacheStore = cacheStore,
            api = ApiClient(cacheDir = File(cacheDir, "http_cache")),
        )
        appUpdateService = GitHubAppUpdateClient(
            context = this,
            httpCacheDir = File(cacheDir, "github_update_http_cache"),
        )
    }
}
