package io.github.rezwanahmedratul.openwrtmanager.ui

import io.github.rezwanahmedratul.openwrtmanager.data.FakeCacheStorage
import io.github.rezwanahmedratul.openwrtmanager.data.FakeOpenWrtApi
import io.github.rezwanahmedratul.openwrtmanager.data.FakeSessionStorage
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.StoredCredentials
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import java.time.Instant
import java.util.concurrent.atomic.AtomicInteger

@OptIn(ExperimentalCoroutinesApi::class)
class MainViewModelTest {
    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun navigate_blocksNonAdminFromAdminRoutes() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_member",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val member = Account(
            id = "acc_m",
            email = "member@example.com",
            name = "Member",
            role = AccountRole.MEMBER,
            status = AccountStatus.ACTIVE,
        )
        val api = object : FakeOpenWrtApi() {
            override suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse =
                SessionStatusResponse(
                    authenticated = true,
                    account = member,
                    draftState = DraftStateSummary(),
                )
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo)
        advanceUntilIdle()

        vm.navigate(AppRoute.CONFIG)
        vm.navigate(AppRoute.SETTINGS)
        vm.navigate(AppRoute.ROUTER)
        vm.navigate(AppRoute.LOGS)
        assertEquals(AppRoute.OVERVIEW, vm.activeRoute.value)

        vm.navigate(AppRoute.DEVICES)
        assertEquals(AppRoute.DEVICES, vm.activeRoute.value)
    }

    @Test
    fun toggleDevice_serializesConcurrentTapsPerEntity() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val device = Device(id = "dev_1", mac = "AA:BB:CC:DD:EE:FF", name = "Phone", enabled = false)
        val inFlight = AtomicInteger(0)
        val maxConcurrent = AtomicInteger(0)
        val recordedStates = mutableListOf<Boolean>()

        val api = object : FakeOpenWrtApi() {
            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(devices = listOf(device), groups = emptyList(), draftState = DraftStateSummary())

            override suspend fun updateDevice(
                serverUrl: String,
                token: String,
                id: String,
                mac: String?,
                name: String?,
                enabled: Boolean?,
                updateGroup: Boolean,
                groupId: String?,
            ): DeviceMutationResponse {
                val active = inFlight.incrementAndGet()
                maxConcurrent.updateAndGet { maxOf(it, active) }
                delay(50)
                if (enabled != null) recordedStates.add(enabled)
                inFlight.decrementAndGet()
                return DeviceMutationResponse(
                    device = device.copy(enabled = enabled ?: device.enabled),
                    draftState = DraftStateSummary(hasUnpublishedChanges = true),
                )
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo)
        advanceUntilIdle()

        vm.loadDevices(forceRefresh = true)
        advanceUntilIdle()

        vm.toggleDevice(device, true)
        vm.toggleDevice(device.copy(enabled = true), false)
        advanceUntilIdle()

        assertEquals(1, maxConcurrent.get())
        assertEquals(listOf(true, false), recordedStates)
        assertEquals(false, vm.devices.value.devices.first().enabled)
    }
}
