package io.github.rezwanahmedratul.openwrtmanager

import android.app.Application
import io.github.rezwanahmedratul.openwrtmanager.data.ApiClient
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateService
import io.github.rezwanahmedratul.openwrtmanager.data.GitHubAppUpdateClient
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.SecureSessionStore
import io.github.rezwanahmedratul.openwrtmanager.data.SwrCacheStore

import java.io.File

class OpenWrtApp : Application() {
    lateinit var repository: OpenWrtRepository
        private set

    lateinit var appUpdateService: AppUpdateService
        private set

    override fun onCreate() {
        super.onCreate()
        repository = OpenWrtRepository(
            secureStore = SecureSessionStore(this),
            cacheStore = SwrCacheStore(this),
            api = ApiClient(cacheDir = File(cacheDir, "http_cache")),
        )
        appUpdateService = GitHubAppUpdateClient(
            context = this,
            httpCacheDir = File(cacheDir, "github_update_http_cache"),
        )
    }
}
