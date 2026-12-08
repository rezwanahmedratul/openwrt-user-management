package io.github.rezwanahmedratul.openwrtmanager.data

import io.github.rezwanahmedratul.openwrtmanager.domain.DashboardResponse
import io.github.rezwanahmedratul.openwrtmanager.domain.DraftStateSummary
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class SwrCacheStoreTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun `write and read respects freshTtlMs and recovers cleanly from corrupt JSON`() = runTest {
        val dir = tempFolder.newFolder("swr")
        val store = SwrCacheStore(dir)
        val payload = DashboardResponse(
            draftState = DraftStateSummary(latestPublishedVersion = 7, allowAllMode = true),
        )

        store.write(SwrCacheStore.Keys.DASHBOARD, DashboardResponse.serializer(), payload)

        val fresh = store.read(
            SwrCacheStore.Keys.DASHBOARD,
            DashboardResponse.serializer(),
            freshTtlMs = 60_000L,
            maxStaleMs = 300_000L,
        )
        assertNotNull(fresh)
        assertTrue(fresh!!.isFresh)
        assertEquals(7, fresh.data.draftState.latestPublishedVersion)

        // Freshness TTL = -1ms forces stale read while still within maxStaleMs
        val stale = store.read(
            SwrCacheStore.Keys.DASHBOARD,
            DashboardResponse.serializer(),
            freshTtlMs = -1L,
            maxStaleMs = 300_000L,
        )
        assertNotNull(stale)
        assertFalse(stale!!.isFresh)

        // Corrupt JSON file is deleted and returns null without crashing
        val file = File(dir, "${SwrCacheStore.Keys.DASHBOARD}.json")
        file.writeText("{not valid json")
        val corrupted = store.read(
            SwrCacheStore.Keys.DASHBOARD,
            DashboardResponse.serializer(),
            freshTtlMs = 60_000L,
        )
        assertNull(corrupted)
        assertFalse(file.exists())
    }
}
