package io.github.rezwanahmedratul.openwrtmanager.ui

import io.github.rezwanahmedratul.openwrtmanager.data.ApiException
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateException
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateService
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateStatus
import io.github.rezwanahmedratul.openwrtmanager.data.DownloadEvent
import io.github.rezwanahmedratul.openwrtmanager.data.FakeCacheStorage
import io.github.rezwanahmedratul.openwrtmanager.data.FakeOpenWrtApi
import io.github.rezwanahmedratul.openwrtmanager.data.FakeSessionStorage
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.StoredCredentials
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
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

    @Test
    fun appUpdate_autoChecksOnLaunchAndRespectsSessionAndSkipSuppression() = runTest(testDispatcher) {
        val update = AvailableAppUpdate(
            tagName = "android-v1.2.0",
            versionName = "1.2.0",
            apkName = "openwrt-access-v1.2.0.apk",
            apkUrl = "https://github.com/example/openwrt-access-v1.2.0.apk",
            sha256Url = "https://github.com/example/openwrt-access-v1.2.0.apk.sha256",
            apkSizeBytes = 2048L,
        )
        val store = FakeSessionStorage()
        val updateService = object : AppUpdateService {
            override suspend fun fetchLatestUpdate(repoSlug: String, currentVersionName: String): AvailableAppUpdate = update
            override fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent> = flow {}
        }

        val cache = FakeCacheStorage()
        val repo = OpenWrtRepository(store, cache, FakeOpenWrtApi())
        val vm = MainViewModel(
            repo = repo,
            appUpdateService = updateService,
            updatePrefs = store,
            updateCache = cache,
            autoCheckUpdatesOnLaunch = true,
            installedVersionName = "1.0.0",
        )
        advanceUntilIdle()

        assertEquals(AppUpdateStatus.AVAILABLE, vm.appUpdate.value.status)
        assertTrue(vm.appUpdate.value.promptVisible)

        // "Later" dismisses for session
        vm.dismissUpdatePromptForSession()
        assertFalse(vm.appUpdate.value.promptVisible)
        assertEquals(AppUpdateStatus.AVAILABLE, vm.appUpdate.value.status)

        // "Skip this version" persists tag and suppresses next cold launch
        vm.skipCurrentUpdateVersion()
        advanceUntilIdle()
        assertEquals("android-v1.2.0", store.skippedUpdateTag)

        val vmSecondLaunch = MainViewModel(
            repo = repo,
            appUpdateService = updateService,
            updatePrefs = store,
            updateCache = cache,
            autoCheckUpdatesOnLaunch = true,
            installedVersionName = "1.0.0",
        )
        advanceUntilIdle()
        assertEquals(AppUpdateStatus.AVAILABLE, vmSecondLaunch.appUpdate.value.status)
        assertFalse(vmSecondLaunch.appUpdate.value.promptVisible)

        // Manual check still opens prompt even for a skipped version
        vmSecondLaunch.checkForUpdatesManual()
        advanceUntilIdle()
        assertTrue(vmSecondLaunch.appUpdate.value.promptVisible)
    }

    @Test
    fun appUpdate_autoCheckFailsSilentlyWhileManualCheckReportsError() = runTest(testDispatcher) {
        val updateService = object : AppUpdateService {
            override suspend fun fetchLatestUpdate(repoSlug: String, currentVersionName: String): AvailableAppUpdate? {
                throw AppUpdateException("Unable to reach GitHub.")
            }

            override fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent> = flow {}
        }

        val repo = OpenWrtRepository(FakeSessionStorage(), FakeCacheStorage(), FakeOpenWrtApi())
        val vm = MainViewModel(
            repo = repo,
            appUpdateService = updateService,
            autoCheckUpdatesOnLaunch = true,
            installedVersionName = "1.0.0",
        )
        advanceUntilIdle()

        // Silent failure on auto-check
        assertEquals(AppUpdateStatus.IDLE, vm.appUpdate.value.status)
        assertNull(vm.appUpdate.value.errorMessage)
        assertFalse(vm.appUpdate.value.promptVisible)

        // Manual check surfaces error
        vm.checkForUpdatesManual()
        advanceUntilIdle()
        assertEquals(AppUpdateStatus.ERROR, vm.appUpdate.value.status)
        assertEquals("Unable to reach GitHub.", vm.appUpdate.value.errorMessage)
    }

    @Test
    fun appUpdate_downloadAndVerifyEmitsInstallEventAndHandlesPermissionFlow() = runTest(testDispatcher) {
        val update = AvailableAppUpdate(
            tagName = "android-v1.2.0",
            versionName = "1.2.0",
            apkName = "openwrt-access-v1.2.0.apk",
            apkUrl = "https://github.com/example/openwrt-access-v1.2.0.apk",
            sha256Url = "https://github.com/example/openwrt-access-v1.2.0.apk.sha256",
            apkSizeBytes = 1024L,
        )
        val fakeApk = File.createTempFile("test_update", ".apk").apply { deleteOnExit() }
        val updateService = object : AppUpdateService {
            override suspend fun fetchLatestUpdate(repoSlug: String, currentVersionName: String): AvailableAppUpdate = update
            override fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent> = flow {
                emit(DownloadEvent.Downloading(512L, 1024L))
                emit(DownloadEvent.Verifying)
                emit(DownloadEvent.Ready(fakeApk))
            }
        }

        val repo = OpenWrtRepository(FakeSessionStorage(), FakeCacheStorage(), FakeOpenWrtApi())
        val vm = MainViewModel(
            repo = repo,
            appUpdateService = updateService,
            autoCheckUpdatesOnLaunch = false,
            installedVersionName = "1.0.0",
        )
        val emittedFiles = mutableListOf<File>()
        val collectJob = launch { vm.installApkEvents.collect { emittedFiles.add(it) } }

        vm.checkForUpdatesManual()
        advanceUntilIdle()
        vm.startUpdateDownload()
        advanceUntilIdle()

        assertEquals(1, emittedFiles.size)
        assertEquals(fakeApk, emittedFiles.first())

        // Simulate missing "Install unknown apps" permission, then granting it on return
        vm.onInstallPermissionRequired()
        assertEquals(AppUpdateStatus.AWAITING_INSTALL_PERMISSION, vm.appUpdate.value.status)
        assertTrue(vm.appUpdate.value.promptVisible)

        vm.onInstallPermissionResult(granted = true)
        advanceUntilIdle()
        assertEquals(2, emittedFiles.size)
        assertFalse(vm.appUpdate.value.promptVisible)

        collectJob.cancel()
    }

    @Test
    fun loadConfig_diffsPreviousAndCurrentPublishedWhenNoDraftChanges_andCachesPreviousVersion() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val group = Group(id = "grp_1", name = "Family", enabled = true)
        val device = Device(id = "dev_1", mac = "AA:BB:CC:DD:EE:FF", name = "Phone", enabled = true, groupId = "grp_1")
        val settings = RouterSettings(baseFirewallTemplate = "config defaults\n", allowAllMode = false)

        val v2Fw = ConfigGenerator.generateFirewall(settings.baseFirewallTemplate, listOf(group), listOf(device), false)
        val v2Eth = ConfigGenerator.generateEthers(listOf(device))
        val v2Hash = ConfigGenerator.computeConfigHash(v2Fw, v2Eth)

        val v1Device = device.copy(enabled = false)
        val v1Fw = ConfigGenerator.generateFirewall(settings.baseFirewallTemplate, listOf(group), listOf(v1Device), false)
        val v1Eth = ConfigGenerator.generateEthers(listOf(v1Device))
        val v1Hash = ConfigGenerator.computeConfigHash(v1Fw, v1Eth)

        var getVersionCalls = 0
        val api = object : FakeOpenWrtApi() {
            override suspend fun getConfigPreview(serverUrl: String, token: String): ConfigPreviewResponse =
                ConfigPreviewResponse(
                    draft = ConfigDraftPayload(firewallText = v2Fw, ethersText = v2Eth, hash = v2Hash),
                    published = ConfigPublishedPayload(
                        version = 2,
                        hash = v2Hash,
                        firewallText = v2Fw,
                        ethersText = v2Eth,
                    ),
                    hasChanges = false,
                    allowAllMode = false,
                )

            override suspend fun getConfigVersions(serverUrl: String, token: String): ConfigVersionsResponse =
                ConfigVersionsResponse(
                    versions = listOf(
                        PublishedConfigMeta(version = 2, hash = v2Hash, restorable = true),
                        PublishedConfigMeta(version = 1, hash = v1Hash, restorable = true),
                    )
                )

            override suspend fun getConfigVersion(serverUrl: String, token: String, version: Int): ConfigVersionDetailResponse {
                getVersionCalls++
                return ConfigVersionDetailResponse(
                    version = PublishedConfig(
                        version = 1,
                        hash = v1Hash,
                        firewallText = v1Fw,
                        ethersText = v1Eth,
                        restorable = true,
                    )
                )
            }

            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(
                    devices = listOf(device),
                    groups = listOf(group),
                    draftState = DraftStateSummary(latestPublishedVersion = 2),
                )

            override suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse =
                AdminSettingsResponse(
                    settings = settings,
                    draftState = DraftStateSummary(latestPublishedVersion = 2),
                )
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        advanceUntilIdle()

        vm.loadConfig(forceRefresh = true)
        advanceUntilIdle()

        assertEquals("v1 → v2", vm.config.value.diffSummary)
        assertTrue(vm.config.value.firewallDiffRows.any { it.type == DiffRowType.ADDED || it.type == DiffRowType.REMOVED })
        assertEquals(1, getVersionCalls)

        // Force refresh again: v1 should be served from memory/SwrCacheStore without another API call
        vm.loadConfig(forceRefresh = true)
        advanceUntilIdle()
        assertEquals(1, getVersionCalls)

        // Staging a local draft edit switches diff to v2 -> Draft
        vm.toggleDevice(device, enabled = false)
        advanceUntilIdle()
        assertEquals("v2 → Draft", vm.config.value.diffSummary)
        assertTrue(vm.config.value.firewallDiffRows.any { it.type == DiffRowType.ADDED || it.type == DiffRowType.REMOVED })
    }

    @Test
    fun loadConfig_withoutPreviousVersion_leavesDiffEmpty() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val group = Group(id = "grp_1", name = "Family", enabled = true)
        val device = Device(id = "dev_1", mac = "AA:BB:CC:DD:EE:FF", name = "Phone", enabled = true, groupId = "grp_1")
        val settings = RouterSettings(baseFirewallTemplate = "config defaults\n", allowAllMode = false)
        val v1Fw = ConfigGenerator.generateFirewall(settings.baseFirewallTemplate, listOf(group), listOf(device), false)
        val v1Eth = ConfigGenerator.generateEthers(listOf(device))
        val v1Hash = ConfigGenerator.computeConfigHash(v1Fw, v1Eth)

        val api = object : FakeOpenWrtApi() {
            override suspend fun getConfigPreview(serverUrl: String, token: String): ConfigPreviewResponse =
                ConfigPreviewResponse(
                    draft = ConfigDraftPayload(firewallText = v1Fw, ethersText = v1Eth, hash = v1Hash),
                    published = ConfigPublishedPayload(version = 1, hash = v1Hash, firewallText = v1Fw, ethersText = v1Eth),
                    hasChanges = false,
                )

            override suspend fun getConfigVersions(serverUrl: String, token: String): ConfigVersionsResponse =
                ConfigVersionsResponse(versions = listOf(PublishedConfigMeta(version = 1, hash = v1Hash)))

            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(
                    devices = listOf(device),
                    groups = listOf(group),
                    draftState = DraftStateSummary(latestPublishedVersion = 1),
                )

            override suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse =
                AdminSettingsResponse(
                    settings = settings,
                    draftState = DraftStateSummary(latestPublishedVersion = 1),
                )
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        advanceUntilIdle()

        vm.loadConfig(forceRefresh = true)
        advanceUntilIdle()

        assertNull(vm.config.value.diffSummary)
        assertTrue(vm.config.value.firewallDiffRows.isEmpty())
    }

    @Test
    fun memberWithManage_canNavigateToSettings_andStageTimedAllowAllMode() = runTest(testDispatcher) {
        val memberAccount = Account(
            id = "acc_mem",
            email = "member@example.com",
            name = "Member",
            role = AccountRole.MEMBER,
            status = AccountStatus.ACTIVE,
            groupPermissions = listOf(GroupPermission(groupId = "grp_1", permission = PermissionLevel.MANAGE)),
        )
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_mem",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        var accessControlCalls = 0
        val api = object : FakeOpenWrtApi() {
            override suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse =
                SessionStatusResponse(
                    authenticated = true,
                    account = memberAccount,
                    draftState = DraftStateSummary(latestPublishedVersion = 1),
                )

            override suspend fun getAccessControlSettings(serverUrl: String, token: String): AccessControlSettingsResponse {
                accessControlCalls++
                return AccessControlSettingsResponse(
                    accessControl = AccessControlSettings(allowAllMode = false),
                    draftState = DraftStateSummary(latestPublishedVersion = 1),
                )
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        advanceUntilIdle()

        vm.navigate(AppRoute.SETTINGS)
        advanceUntilIdle()
        assertEquals(AppRoute.SETTINGS, vm.activeRoute.value)
        assertTrue(accessControlCalls >= 1)

        vm.stageAllowAllDuration(AllowAllDurationUnit.HOURS, 3)
        assertTrue(vm.effectiveDraftState.value.hasUnpublishedChanges)
        assertTrue(vm.effectiveDraftState.value.allowAllMode)
        assertEquals(AllowAllDurationSpec(AllowAllDurationUnit.HOURS, 3), vm.settings.value.pendingAllowAllDuration)
    }

    @Test
    fun publishDraft_whenServerCommitsAfterClientTimeout_reconcilesInsteadOfDuplicating() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val homeGroup = Group(id = "grp_home", name = "Home", enabled = true)
        var serverGroups = listOf(homeGroup)
        var serverDevices = emptyList<Device>()
        var serverVersion = 5

        val api = object : FakeOpenWrtApi() {
            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(
                    devices = serverDevices,
                    groups = serverGroups,
                    draftState = DraftStateSummary(latestPublishedVersion = serverVersion),
                )

            override suspend fun getDashboard(serverUrl: String, token: String): DashboardResponse =
                DashboardResponse(
                    stats = DashboardStats(
                        totalDevices = serverDevices.size,
                        allowedDevices = serverDevices.count { it.enabled },
                        blockedDevices = serverDevices.count { !it.enabled },
                        totalGroups = serverGroups.size,
                        activeGroups = serverGroups.count { it.enabled },
                        ungroupedCount = serverDevices.count { it.groupId == null },
                    ),
                    groups = serverGroups,
                    draftState = DraftStateSummary(latestPublishedVersion = serverVersion),
                )

            override suspend fun publishDraft(
                serverUrl: String,
                token: String,
                operations: List<ClientPublishOp>,
            ): PublishResponse {
                // Simulate server committing v6 before the client hits readTimeout / network drop
                if (serverVersion == 5) {
                    val groupIdMap = mutableMapOf<String, String>()
                    val nextGroups = serverGroups.toMutableList()
                    val nextDevices = serverDevices.toMutableList()
                    var gSeq = 1
                    var dSeq = 1
                    for (op in operations) {
                        when (op) {
                            is ClientPublishOp.GroupCreate -> {
                                val realId = "grp_srv_${gSeq++}"
                                groupIdMap[op.clientId] = realId
                                nextGroups.add(Group(id = realId, name = op.name, enabled = op.enabled))
                            }
                            is ClientPublishOp.DeviceCreate -> {
                                val gid = op.groupId?.let { groupIdMap[it] ?: it }
                                nextDevices.add(
                                    Device(
                                        id = "dev_srv_${dSeq++}",
                                        mac = op.mac,
                                        name = op.name,
                                        enabled = op.enabled,
                                        groupId = gid,
                                    )
                                )
                            }
                            else -> Unit
                        }
                    }
                    serverGroups = nextGroups
                    serverDevices = nextDevices
                    serverVersion = 6
                    throw io.github.rezwanahmedratul.openwrtmanager.data.ApiException(
                        0,
                        "Unable to reach server. Check your connection.",
                    )
                }
                throw io.github.rezwanahmedratul.openwrtmanager.data.ApiException(
                    409,
                    "Group \"House\" already exists",
                )
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        advanceUntilIdle()

        vm.loadDevices(forceRefresh = true)
        advanceUntilIdle()

        val createdGroupIds = mutableListOf<String>(homeGroup.id)
        val newGroupNames = listOf("House", "Laboni Fuppi", "Neighbors", "Relatives", "Router", "Server", "Shimanto")
        for (name in newGroupNames) {
            val saved = vm.saveGroup(null, name, "", true, null, null, null, null, emptyList()).getOrThrow()
            createdGroupIds.add(saved.id)
        }
        for (i in 0 until 57) {
            val mac = "AA:BB:CC:DD:%02X:%02X".format(i / 256, i % 256)
            val gid = createdGroupIds[i % createdGroupIds.size]
            vm.saveDevice(null, mac, "Dev_$i", true, gid).getOrThrow()
        }

        // First publish times out on client after server committed v6
        vm.publishDraft()
        advanceUntilIdle()

        // Switching to Overview / Devices / Config triggers server fetch of v6
        vm.loadDevices(forceRefresh = true)
        advanceUntilIdle()
        vm.loadOverview(forceRefresh = true)
        advanceUntilIdle()

        assertEquals(8, vm.devices.value.groups.size)
        assertEquals(57, vm.devices.value.devices.size)
        assertEquals(8, vm.overview.value.data?.stats?.totalGroups)
        assertEquals(57, vm.overview.value.data?.stats?.totalDevices)
        assertFalse(vm.effectiveDraftState.value.hasUnpublishedChanges)
    }

    @Test
    fun publishDraft_whenAnotherAdminAlreadyPublishedDifferentGroup_keepsLocalChangesOn409() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val houseGroup = Group(id = "grp_house_other", name = "House", enabled = true)
        var serverGroups = emptyList<Group>()
        var serverVersion = 5
        val api = object : FakeOpenWrtApi() {
            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(
                    devices = emptyList(),
                    groups = serverGroups,
                    draftState = DraftStateSummary(latestPublishedVersion = serverVersion),
                )

            override suspend fun publishDraft(
                serverUrl: String,
                token: String,
                operations: List<ClientPublishOp>,
            ): PublishResponse {
                serverGroups = listOf(houseGroup)
                serverVersion = 6
                throw io.github.rezwanahmedratul.openwrtmanager.data.ApiException(
                    409,
                    "Group \"House\" already exists",
                )
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        advanceUntilIdle()

        vm.loadDevices(forceRefresh = true)
        advanceUntilIdle()

        // User creates "House" AND another un-published group "Guests" with a device
        val houseLocal = vm.saveGroup(null, "House", "", true, null, null, null, null, emptyList()).getOrThrow()
        val guestsLocal = vm.saveGroup(null, "Guests", "", true, null, null, null, null, emptyList()).getOrThrow()
        vm.saveDevice(null, "AA:BB:CC:DD:EE:01", "Guest_Phone", true, guestsLocal.id).getOrThrow()
        assertTrue(houseLocal.id.isNotBlank())

        vm.publishDraft()
        advanceUntilIdle()

        // Because "Guests" + "Guest_Phone" are NOT on the server yet, local edits must NOT be cleared!
        assertTrue(vm.hasAnyLocalEdits.value)
        assertTrue(vm.effectiveDraftState.value.hasUnpublishedChanges)
        assertTrue(vm.devices.value.devices.any { it.mac == "AA:BB:CC:DD:EE:01" })
    }

    @Test
    fun appUpdater_respectsAutoCheckCooldownWhileManualCheckBypassesIt() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            lastUpdateCheckEpochMs = System.currentTimeMillis() - 60_000L // checked 1 min ago
        }
        val cache = FakeCacheStorage()
        var fetchCalls = 0
        val updateService = object : AppUpdateService {
            override suspend fun fetchLatestUpdate(
                repoSlug: String,
                currentVersionName: String,
            ): AvailableAppUpdate? {
                fetchCalls++
                return null
            }

            override fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent> = flow {}
        }

        val repo = OpenWrtRepository(store, cache, FakeOpenWrtApi())
        val vm = MainViewModel(
            repo = repo,
            appUpdateService = updateService,
            updatePrefs = store,
            updateCache = cache,
            autoCheckUpdatesOnLaunch = true,
            installedVersionName = "1.0.4",
            defaultDispatcher = testDispatcher,
        )
        advanceUntilIdle()

        // Auto-check skipped due to 6-hour cooldown
        assertEquals(0, fetchCalls)

        // Manual check bypasses cooldown
        vm.checkForUpdatesManual()
        advanceUntilIdle()
        assertEquals(1, fetchCalls)
    }

    @Test
    fun configDiff_showsPreviousToCurrentWhenDraftEmpty_andSwitchesToDraftOnlyWhenConfigChanges() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val settings = RouterSettings(baseFirewallTemplate = "config defaults\n\toption forward 'REJECT'\n", allowAllMode = false)
        val group = Group(id = "grp_1", name = "Family", enabled = true)
        val device = Device(id = "dev_1", mac = "AA:BB:CC:DD:EE:01", name = "Phone_1", enabled = true, groupId = "grp_1")
        val v1Fw = ConfigGenerator.generateFirewall(settings.baseFirewallTemplate, emptyList(), emptyList(), false)
        val v2Fw = ConfigGenerator.generateFirewall(settings.baseFirewallTemplate, listOf(group), listOf(device), false)
        val v2Eth = ConfigGenerator.generateEthers(listOf(device))

        val api = object : FakeOpenWrtApi() {
            override suspend fun getConfigPreview(serverUrl: String, token: String): ConfigPreviewResponse =
                ConfigPreviewResponse(
                    draft = ConfigDraftPayload(firewallText = v2Fw, ethersText = v2Eth, hash = "server_v2_hash"),
                    // Intentionally different hash to simulate client/server hash mismatch when draft is empty
                    published = ConfigPublishedPayload(version = 2, hash = "server_v2_hash", firewallText = v2Fw, ethersText = v2Eth),
                    hasChanges = false,
                )

            override suspend fun getConfigVersions(serverUrl: String, token: String): ConfigVersionsResponse =
                ConfigVersionsResponse(
                    versions = listOf(
                        PublishedConfigMeta(version = 2, hash = "server_v2_hash"),
                        PublishedConfigMeta(version = 1, hash = "server_v1_hash"),
                    )
                )

            override suspend fun getConfigVersion(serverUrl: String, token: String, version: Int): ConfigVersionDetailResponse =
                ConfigVersionDetailResponse(
                    version = PublishedConfig(version = 1, hash = "server_v1_hash", firewallText = v1Fw, ethersText = "")
                )

            override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
                DevicesResponse(devices = listOf(device), groups = listOf(group), draftState = DraftStateSummary(latestPublishedVersion = 2))

            override suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse =
                AdminSettingsResponse(settings = settings, draftState = DraftStateSummary(latestPublishedVersion = 2))
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        advanceUntilIdle()

        vm.loadConfig(forceRefresh = true)
        advanceUntilIdle()

        // Empty draft -> must show v1 -> v2, NOT v2 -> Draft
        assertEquals("v1 → v2", vm.config.value.diffSummary)

        // Stage a non-config-changing empty group -> still v1 -> v2
        vm.saveGroup(null, "EmptyGroup", "", true, null, null, null, null, emptyList())
        advanceUntilIdle()
        assertEquals("v1 → v2", vm.config.value.diffSummary)

        // Stage a real config change -> switches to v2 -> Draft
        vm.toggleDevice(device, false)
        advanceUntilIdle()
        assertEquals("v2 → Draft", vm.config.value.diffSummary)

        // Discard draft -> reverts to v1 -> v2
        vm.discardDraft()
        advanceUntilIdle()
        assertEquals("v1 → v2", vm.config.value.diffSummary)
    }

    @Test
    fun routerReboot_requestAndCancel_updatePendingRebootState() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val expectedReboot = RebootRequest(
            id = "reb_42",
            requestedAt = "2026-12-27T11:00:00Z",
            expiresAt = "2026-12-27T11:10:00Z",
            requestedById = "acc_1",
            requestedByName = "Admin",
        )
        var requestCalls = 0
        var cancelCalls = 0
        val api = object : FakeOpenWrtApi() {
            override suspend fun requestRouterReboot(serverUrl: String, token: String): RouterRebootResponse {
                requestCalls++
                return RouterRebootResponse(rebootRequest = expectedReboot)
            }

            override suspend fun cancelRouterReboot(serverUrl: String, token: String): CancelRebootResponse {
                cancelCalls++
                return CancelRebootResponse(ok = true, cancelledId = expectedReboot.id)
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        val messages = mutableListOf<String>()
        val collectJob = launch { vm.snackbar.collect { messages.add(it) } }
        advanceUntilIdle()

        vm.loadSettings(forceRefresh = true)
        advanceUntilIdle()
        assertNull(vm.settings.value.pendingReboot)

        vm.requestRouterReboot()
        advanceUntilIdle()
        assertEquals(1, requestCalls)
        assertEquals(expectedReboot, vm.settings.value.pendingReboot)
        assertFalse(vm.settings.value.rebootBusy)
        assertFalse(vm.hasAnyLocalEdits.value)
        assertTrue(messages.any { it.contains("reboot scheduled", ignoreCase = true) })

        vm.cancelRouterReboot()
        advanceUntilIdle()
        assertEquals(1, cancelCalls)
        assertNull(vm.settings.value.pendingReboot)
        assertFalse(vm.settings.value.rebootBusy)
        assertTrue(messages.any { it.contains("cancelled", ignoreCase = true) })

        collectJob.cancel()
    }

    @Test
    fun routerReboot_requestOn409_refreshesSettingsToShowPendingReboot() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val existingReboot = RebootRequest(
            id = "reb_existing",
            requestedAt = "2026-12-27T11:00:00Z",
            expiresAt = "2026-12-27T11:10:00Z",
            requestedById = "acc_other",
            requestedByName = "Other Admin",
        )
        var serverPending: RebootRequest? = null
        val api = object : FakeOpenWrtApi() {
            override suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse =
                AdminSettingsResponse(
                    settings = RouterSettings(),
                    draftState = DraftStateSummary(),
                    pendingReboot = serverPending,
                )

            override suspend fun requestRouterReboot(serverUrl: String, token: String): RouterRebootResponse {
                serverPending = existingReboot
                throw ApiException(409, "A router reboot is already pending.")
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        val messages = mutableListOf<String>()
        val collectJob = launch { vm.snackbar.collect { messages.add(it) } }
        advanceUntilIdle()

        vm.requestRouterReboot()
        advanceUntilIdle()

        assertEquals(existingReboot, vm.settings.value.pendingReboot)
        assertFalse(vm.settings.value.rebootBusy)
        assertTrue(messages.any { it.contains("already pending", ignoreCase = true) })

        collectJob.cancel()
    }

    @Test
    fun routerReboot_cancelOn404_clearsPendingReboot() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val cache = FakeCacheStorage()
        val staleReboot = RebootRequest(id = "reb_stale", requestedAt = "2026-12-27T10:50:00Z")
        var serverPending: RebootRequest? = staleReboot
        val api = object : FakeOpenWrtApi() {
            override suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse =
                AdminSettingsResponse(
                    settings = RouterSettings(),
                    draftState = DraftStateSummary(),
                    pendingReboot = serverPending,
                )

            override suspend fun cancelRouterReboot(serverUrl: String, token: String): CancelRebootResponse {
                serverPending = null
                throw ApiException(404, "No pending router reboot found.")
            }
        }

        val repo = OpenWrtRepository(store, cache, api)
        val vm = MainViewModel(repo, autoCheckUpdatesOnLaunch = false, defaultDispatcher = testDispatcher)
        advanceUntilIdle()

        vm.loadSettings(forceRefresh = true)
        advanceUntilIdle()
        assertEquals(staleReboot, vm.settings.value.pendingReboot)

        vm.cancelRouterReboot()
        advanceUntilIdle()
        assertNull(vm.settings.value.pendingReboot)
        assertFalse(vm.settings.value.rebootBusy)
    }

    @Test
    fun routerReboot_managerWithManageLoadsPendingReboot_andMemberWithManageIsBlocked() = runTest(testDispatcher) {
        val managerAccount = Account(
            id = "acc_mgr",
            email = "manager@example.com",
            name = "Manager",
            role = AccountRole.MANAGER,
            status = AccountStatus.ACTIVE,
            groupPermissions = listOf(GroupPermission(groupId = "grp_1", permission = PermissionLevel.MANAGE)),
        )
        val memberAccount = Account(
            id = "acc_mem",
            email = "member@example.com",
            name = "Member",
            role = AccountRole.MEMBER,
            status = AccountStatus.ACTIVE,
            groupPermissions = listOf(GroupPermission(groupId = "grp_1", permission = PermissionLevel.MANAGE)),
        )
        val pending = RebootRequest(id = "reb_mgr", requestedByName = "Admin")

        // Manager with MANAGE receives pendingReboot from access-control settings endpoint
        val mgrStore = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_mgr",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val mgrApi = object : FakeOpenWrtApi() {
            override suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse =
                SessionStatusResponse(
                    authenticated = true,
                    account = managerAccount,
                    draftState = DraftStateSummary(latestPublishedVersion = 1),
                )

            override suspend fun getAccessControlSettings(serverUrl: String, token: String): AccessControlSettingsResponse =
                AccessControlSettingsResponse(
                    accessControl = AccessControlSettings(allowAllMode = false),
                    draftState = DraftStateSummary(latestPublishedVersion = 1),
                    pendingReboot = pending,
                )
        }
        val mgrVm = MainViewModel(
            OpenWrtRepository(mgrStore, FakeCacheStorage(), mgrApi),
            autoCheckUpdatesOnLaunch = false,
            defaultDispatcher = testDispatcher,
        )
        advanceUntilIdle()
        mgrVm.loadSettings(forceRefresh = true)
        advanceUntilIdle()
        assertEquals(pending, mgrVm.settings.value.pendingReboot)

        // Member with MANAGE cannot trigger or cancel router reboot
        val memStore = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_mem",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        var rebootApiCalls = 0
        val memApi = object : FakeOpenWrtApi() {
            override suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse =
                SessionStatusResponse(
                    authenticated = true,
                    account = memberAccount,
                    draftState = DraftStateSummary(latestPublishedVersion = 1),
                )

            override suspend fun requestRouterReboot(serverUrl: String, token: String): RouterRebootResponse {
                rebootApiCalls++
                return RouterRebootResponse(pending)
            }

            override suspend fun cancelRouterReboot(serverUrl: String, token: String): CancelRebootResponse {
                rebootApiCalls++
                return CancelRebootResponse()
            }
        }
        val memVm = MainViewModel(
            OpenWrtRepository(memStore, FakeCacheStorage(), memApi),
            autoCheckUpdatesOnLaunch = false,
            defaultDispatcher = testDispatcher,
        )
        advanceUntilIdle()
        memVm.requestRouterReboot()
        memVm.cancelRouterReboot()
        advanceUntilIdle()
        assertEquals(0, rebootApiCalls)
        assertNull(memVm.settings.value.pendingReboot)
    }

    @Test
    fun diffVersionWithPrevious_loadsBothVersionsAndComputesCounts() = runTest(testDispatcher) {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_admin",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val adminAccount = Account(
            id = "acc_admin",
            email = "admin@example.com",
            name = "Admin",
            role = AccountRole.ADMIN,
            status = AccountStatus.ACTIVE,
        )
        val v4 = PublishedConfig(
            version = 4,
            hash = "h4",
            restorable = true,
            firewallText = "line1\nline2\nline3\n",
            ethersText = "AA:BB:CC:DD:EE:01 Phone\n",
        )
        val v5 = PublishedConfig(
            version = 5,
            hash = "h5",
            restorable = true,
            firewallText = "line1\nline2-updated\nline3\nline4\n",
            ethersText = "AA:BB:CC:DD:EE:01 Phone\n",
        )
        var fetchCalls = 0
        val api = object : FakeOpenWrtApi() {
            override suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse =
                SessionStatusResponse(
                    authenticated = true,
                    account = adminAccount,
                    draftState = DraftStateSummary(latestPublishedVersion = 5),
                )

            override suspend fun getConfigVersion(serverUrl: String, token: String, version: Int): ConfigVersionDetailResponse {
                fetchCalls++
                return ConfigVersionDetailResponse(version = if (version == 4) v4 else v5)
            }
        }
        val vm = MainViewModel(
            OpenWrtRepository(store, FakeCacheStorage(), api),
            autoCheckUpdatesOnLaunch = false,
            defaultDispatcher = testDispatcher,
        )
        advanceUntilIdle()

        vm.diffVersionWithPrevious(version = 5, previousVersion = 4)
        advanceUntilIdle()

        val diff = vm.config.value.versionDiff
        assertEquals(4, diff?.previousVersion)
        assertEquals(5, diff?.currentVersion)
        assertEquals(2, diff?.firewallAdded)
        assertEquals(1, diff?.firewallRemoved)
        assertEquals(0, diff?.ethersAdded)
        assertEquals(0, diff?.ethersRemoved)
        assertTrue(diff?.ethersRows?.isEmpty() == true)
        assertNull(vm.config.value.versionDiffLoadingVersion)
        assertEquals(2, fetchCalls)

        // Second call reuses cache
        vm.clearVersionDiff()
        assertNull(vm.config.value.versionDiff)
        vm.diffVersionWithPrevious(version = 5, previousVersion = 4)
        advanceUntilIdle()
        assertEquals(2, fetchCalls)
    }
}
