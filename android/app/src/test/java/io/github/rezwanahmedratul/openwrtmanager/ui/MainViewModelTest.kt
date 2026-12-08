package io.github.rezwanahmedratul.openwrtmanager.ui

import io.github.rezwanahmedratul.openwrtmanager.data.FakeCacheStorage
import io.github.rezwanahmedratul.openwrtmanager.data.FakeOpenWrtApi
import io.github.rezwanahmedratul.openwrtmanager.data.FakeSessionStorage
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.StoredCredentials
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.Instant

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
    fun localDraft_stagesMutationsInMemoryAndUploadsOnlyOnPublish() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val group = Group(id = "grp_1", name = "Family", enabled = true)
        val device = Device(id = "dev_1", mac = "AA:BB:CC:DD:EE:FF", name = "Phone", enabled = false, groupId = "grp_1")
        val publishedOpsLog = mutableListOf<List<ClientPublishOp>>()

        val api = object : FakeOpenWrtApi() {
            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(devices = listOf(device), groups = listOf(group), draftState = DraftStateSummary(latestPublishedVersion = 1))

            override suspend fun publishDraft(
                serverUrl: String,
                token: String,
                operations: List<ClientPublishOp>,
            ): PublishResponse {
                publishedOpsLog.add(operations)
                return PublishResponse(
                    published = PublishedConfig(version = 2, hash = "newhash"),
                    draftState = DraftStateSummary(latestPublishedVersion = 2),
                )
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo)
        advanceUntilIdle()

        vm.loadDevices(forceRefresh = true)
        advanceUntilIdle()

        // Toggle device locally -> zero server calls, instant UI update, Publish becomes available
        vm.toggleDevice(device, true)
        assertEquals(0, publishedOpsLog.size)
        assertTrue(vm.devices.value.devices.first().enabled)
        assertTrue(vm.effectiveDraftState.value.hasUnpublishedChanges)
        assertTrue(vm.effectiveDraftState.value.canUndo)

        // Undo locally
        vm.undoDraft()
        assertFalse(vm.devices.value.devices.first().enabled)
        assertFalse(vm.effectiveDraftState.value.hasUnpublishedChanges)
        assertTrue(vm.effectiveDraftState.value.canRedo)

        // Redo and Publish
        vm.redoDraft()
        assertTrue(vm.devices.value.devices.first().enabled)
        assertTrue(vm.effectiveDraftState.value.hasUnpublishedChanges)

        vm.publishDraft()
        advanceUntilIdle()

        assertEquals(1, publishedOpsLog.size)
        assertEquals(1, publishedOpsLog.first().size)
        assertFalse(vm.hasAnyLocalEdits.value)
        assertFalse(vm.effectiveDraftState.value.hasUnpublishedChanges)
    }

    @Test
    fun localDraft_emptyGroupKeepsPublishHiddenUntilConfigChanges() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val api = object : FakeOpenWrtApi() {
            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(devices = emptyList(), groups = emptyList(), draftState = DraftStateSummary(latestPublishedVersion = 1))
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo)
        advanceUntilIdle()

        vm.loadDevices(forceRefresh = true)
        advanceUntilIdle()

        val groupRes = vm.saveGroup(null, "EmptyGroup", "", true, null, null, null, null, emptyList())
        assertTrue(groupRes.isSuccess)
        assertTrue(vm.hasAnyLocalEdits.value)
        assertFalse(vm.effectiveDraftState.value.hasUnpublishedChanges)

        val grpId = groupRes.getOrThrow().id
        val devRes = vm.saveDevice(null, "AA:BB:CC:DD:EE:01", "Laptop", true, grpId)
        assertTrue(devRes.isSuccess)
        assertTrue(vm.effectiveDraftState.value.hasUnpublishedChanges)

        vm.discardDraft()
        assertFalse(vm.hasAnyLocalEdits.value)
        assertEquals(0, vm.devices.value.groups.size)
    }
}
