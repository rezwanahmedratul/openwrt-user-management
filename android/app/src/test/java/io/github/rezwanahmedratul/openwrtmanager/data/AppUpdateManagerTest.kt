package io.github.rezwanahmedratul.openwrtmanager.data

import io.github.rezwanahmedratul.openwrtmanager.domain.AvailableAppUpdate
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.KSerializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AppUpdateManagerTest {
    private class InMemoryUpdatePrefs : UpdatePreferencesStore {
        var skippedTag: String? = null
        var lastCheckMs: Long = 0L
        override suspend fun readSkippedUpdateTag(): String? = skippedTag
        override suspend fun writeSkippedUpdateTag(tag: String?) {
            skippedTag = tag
        }
        override suspend fun readLastUpdateCheckEpochMs(): Long = lastCheckMs
        override suspend fun writeLastUpdateCheckEpochMs(epochMs: Long) {
            lastCheckMs = epochMs
        }
    }

    private class InMemoryCache : CacheStorage {
        private val entries = mutableMapOf<String, Any>()
        override suspend fun <T> read(
            key: String,
            serializer: KSerializer<T>,
            freshTtlMs: Long,
            maxStaleMs: Long,
        ): SwrCacheStore.ReadResult<T>? {
            @Suppress("UNCHECKED_CAST")
            val data = entries[key] as? T ?: return null
            return SwrCacheStore.ReadResult(data = data, isFresh = true)
        }
        override suspend fun <T> write(key: String, serializer: KSerializer<T>, value: T) {
            if (value != null) entries[key] = value
        }
        override suspend fun invalidate(vararg keys: String) {
            keys.forEach { entries.remove(it) }
        }
        override suspend fun clearAll() {
            entries.clear()
        }
    }

    @Test
    fun `checkForUpdates respects 6h cooldown and defers prompt while auth callback is active`() = runTest {
        var fetchCalls = 0
        val update = AvailableAppUpdate(
            tagName = "android-v2.0.0",
            versionName = "2.0.0",
            apkName = "app.apk",
            apkUrl = "https://example.com/app.apk",
            sha256Url = "https://example.com/app.apk.sha256",
            apkSizeBytes = 100L,
        )
        val service = object : AppUpdateService {
            override suspend fun fetchLatestUpdate(repoSlug: String, currentVersionName: String): AvailableAppUpdate? {
                fetchCalls++
                return update
            }
            override fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent> = flow {}
        }
        val prefs = InMemoryUpdatePrefs()
        val cache = InMemoryCache()
        val manager = AppUpdateManager(
            service = service,
            prefs = prefs,
            cache = cache,
            scope = this,
            installedVersionName = "1.0.0",
            githubReleaseRepo = "owner/repo",
        )

        manager.setAuthCallbackActive(true)
        manager.checkForUpdates(manual = false)
        advanceUntilIdle()
        assertEquals(1, fetchCalls)
        assertEquals(AppUpdateStatus.AVAILABLE, manager.state.value.status)
        assertFalse(manager.state.value.promptVisible)

        manager.setAuthCallbackActive(false)
        assertTrue(manager.state.value.promptVisible)

        // Second non-manual check within 6h cooldown uses cache without hitting service
        manager.checkForUpdates(manual = false)
        advanceUntilIdle()
        assertEquals(1, fetchCalls)
    }

    @Test
    fun `skipCurrentVersion persists skipped tag and suppresses future auto-prompts`() = runTest {
        val update = AvailableAppUpdate(
            tagName = "android-v2.1.0",
            versionName = "2.1.0",
            apkName = "app.apk",
            apkUrl = "https://example.com/app.apk",
            sha256Url = "https://example.com/app.apk.sha256",
            apkSizeBytes = 100L,
        )
        val service = object : AppUpdateService {
            override suspend fun fetchLatestUpdate(repoSlug: String, currentVersionName: String): AvailableAppUpdate? = update
            override fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent> = flow {}
        }
        val prefs = InMemoryUpdatePrefs()
        val cache = InMemoryCache()

        val first = AppUpdateManager(service, prefs, cache, this, "1.0.0", "owner/repo")
        first.checkForUpdates(manual = false)
        advanceUntilIdle()
        assertTrue(first.state.value.promptVisible)

        first.skipCurrentVersion()
        advanceUntilIdle()
        assertEquals("android-v2.1.0", prefs.skippedTag)
        assertFalse(first.state.value.promptVisible)

        // Reset cooldown to force network check; skipped tag still suppresses auto-prompt
        prefs.lastCheckMs = 0L
        val second = AppUpdateManager(service, prefs, cache, this, "1.0.0", "owner/repo")
        second.checkForUpdates(manual = false)
        advanceUntilIdle()
        assertEquals(AppUpdateStatus.AVAILABLE, second.state.value.status)
        assertFalse(second.state.value.promptVisible)
    }
}
