package io.github.rezwanahmedratul.openwrtmanager

import android.app.Application
import io.github.rezwanahmedratul.openwrtmanager.data.ApiClient
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.SecureSessionStore
import io.github.rezwanahmedratul.openwrtmanager.data.SwrCacheStore

import java.io.File

class OpenWrtApp : Application() {
    lateinit var repository: OpenWrtRepository
        private set

    override fun onCreate() {
        super.onCreate()
        repository = OpenWrtRepository(
            secureStore = SecureSessionStore(this),
            cacheStore = SwrCacheStore(this),
            api = ApiClient(cacheDir = File(cacheDir, "http_cache")),
        )
    }
}
