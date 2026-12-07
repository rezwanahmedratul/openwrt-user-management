package io.github.rezwanahmedratul.openwrtmanager.data

import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.KSerializer
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

internal class FakeSessionStorage : SessionStorage {
    var creds: StoredCredentials? = null
    var pendingPkce: PkceSession? = null
    var themeMode: ThemeMode = ThemeMode.SYSTEM

    override suspend fun readCredentials(): StoredCredentials? = creds
    override suspend fun writeCredentials(creds: StoredCredentials) {
        this.creds = creds
    }

    override suspend fun clearTokenKeepingServer(): StoredCredentials? {
        val updated = creds?.copy(token = null, expiresAtEpochSec = null)
        creds = updated
        return updated
    }

    override suspend fun clearCredentials() {
        creds = null
        pendingPkce = null
    }

    override suspend fun readPendingPkce(): PkceSession? = pendingPkce
    override suspend fun writePendingPkce(pkce: PkceSession) {
        pendingPkce = pkce
    }

    override suspend fun clearPendingPkce() {
        pendingPkce = null
    }

    override suspend fun readThemeMode(): ThemeMode = themeMode
    override suspend fun writeThemeMode(mode: ThemeMode) {
        themeMode = mode
    }
}

internal class FakeCacheStorage : CacheStorage {
    private val store = mutableMapOf<String, Any?>()

    @Suppress("UNCHECKED_CAST")
    override suspend fun <T> read(
        key: String,
        serializer: KSerializer<T>,
        freshTtlMs: Long,
        maxStaleMs: Long,
    ): SwrCacheStore.ReadResult<T>? {
        val v = store[key] ?: return null
        return SwrCacheStore.ReadResult(data = v as T, isFresh = true)
    }

    override suspend fun <T> write(key: String, serializer: KSerializer<T>, value: T) {
        store[key] = value
    }

    override suspend fun invalidate(vararg keys: String) {
        keys.forEach { store.remove(it) }
    }

    override suspend fun clearAll() {
        store.clear()
    }
}

internal open class FakeOpenWrtApi : OpenWrtApi {
    var authConfigResult: AuthConfigResponse = AuthConfigResponse(
        app = "openwrt-access-manager",
        apiVersion = 1,
        capabilities = ServerCapabilities(mobilePkceAuth = true, slidingRefresh = true, splitLogout = true),
        firebaseConfigured = true,
        projectId = "proj-1",
        databaseConfigured = true,
    )
    var exchangeHandler: suspend (String, String, String) -> AuthSessionResponse = { _, _, _ ->
        AuthSessionResponse(
            token = "tok_123",
            expiresAt = Instant.now().plusSeconds(30L * 86400).toString(),
            account = Account(
                id = "acc_1",
                email = "admin@example.com",
                name = "Admin",
                role = AccountRole.ADMIN,
                status = AccountStatus.ACTIVE,
            ),
            draftState = DraftStateSummary(latestPublishedVersion = 1),
        )
    }
    var refreshCalls = 0
    var logoutLocalCalls = 0
    var logoutAllCalls = 0
    var updateDeviceHandler: suspend (String, Boolean?) -> DeviceMutationResponse = { id, enabled ->
        DeviceMutationResponse(
            device = Device(id = id, mac = "AA:BB:CC:DD:EE:FF", name = "dev", enabled = enabled ?: true),
            draftState = DraftStateSummary(hasUnpublishedChanges = true, pendingActionCount = 1),
        )
    }

    override suspend fun getAuthConfig(serverUrl: String): AuthConfigResponse = authConfigResult
    override suspend fun exchangeMobileCode(serverUrl: String, code: String, codeVerifier: String): AuthSessionResponse =
        exchangeHandler(serverUrl, code, codeVerifier)

    override suspend fun refreshSession(serverUrl: String, token: String): AuthSessionResponse {
        refreshCalls++
        return exchangeHandler(serverUrl, "refresh", "verifier")
    }

    override suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse =
        SessionStatusResponse(
            authenticated = true,
            account = Account(
                id = "acc_1",
                email = "admin@example.com",
                name = "Admin",
                role = AccountRole.ADMIN,
                status = AccountStatus.ACTIVE,
            ),
            draftState = DraftStateSummary(latestPublishedVersion = 1),
        )

    override suspend fun logoutLocal(serverUrl: String, token: String) {
        logoutLocalCalls++
    }

    override suspend fun logoutAll(serverUrl: String, token: String) {
        logoutAllCalls++
    }

    override suspend fun getDashboard(serverUrl: String, token: String): DashboardResponse = DashboardResponse()
    override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse = DevicesResponse()
    override suspend fun checkDuplicate(serverUrl: String, token: String, mac: String?, name: String?, excludeId: String?): DuplicateCheckResponse =
        DuplicateCheckResponse()

    override suspend fun createDevice(serverUrl: String, token: String, mac: String, name: String, enabled: Boolean, groupId: String?): DeviceMutationResponse =
        updateDeviceHandler("d-new", enabled)

    override suspend fun updateDevice(
        serverUrl: String,
        token: String,
        id: String,
        mac: String?,
        name: String?,
        enabled: Boolean?,
        updateGroup: Boolean,
        groupId: String?,
    ): DeviceMutationResponse = updateDeviceHandler(id, enabled)

    override suspend fun deleteDevice(serverUrl: String, token: String, id: String): OkDraftResponse =
        OkDraftResponse(draftState = DraftStateSummary())

    override suspend fun bulkImportDevices(serverUrl: String, token: String, text: String, groupId: String?, enabled: Boolean, dryRun: Boolean): BulkImportResponse =
        BulkImportResponse()

    override suspend fun createGroup(serverUrl: String, token: String, name: String, description: String, enabled: Boolean, startDate: String?, stopDate: String?, startTime: String?, stopTime: String?, weekdays: List<String>): GroupMutationResponse =
        GroupMutationResponse(Group("g1", name), DraftStateSummary())

    override suspend fun updateGroup(serverUrl: String, token: String, id: String, name: String?, description: String?, enabled: Boolean?, includeSchedule: Boolean, startDate: String?, stopDate: String?, startTime: String?, stopTime: String?, weekdays: List<String>?): GroupMutationResponse =
        GroupMutationResponse(Group(id, name ?: "g"), DraftStateSummary())

    override suspend fun deleteGroup(serverUrl: String, token: String, id: String): OkDraftResponse =
        OkDraftResponse(draftState = DraftStateSummary())

    override suspend fun getDraftActions(serverUrl: String, token: String): DraftActionsResponse = DraftActionsResponse()
    override suspend fun undoDraft(serverUrl: String, token: String): UndoRedoResponse =
        UndoRedoResponse(draftState = DraftStateSummary())

    override suspend fun redoDraft(serverUrl: String, token: String): UndoRedoResponse =
        UndoRedoResponse(draftState = DraftStateSummary())

    override suspend fun publishDraft(serverUrl: String, token: String): PublishResponse =
        PublishResponse(PublishedConfig(version = 2, hash = "abc"), DraftStateSummary())

    override suspend fun getConfigPreview(serverUrl: String, token: String): ConfigPreviewResponse = ConfigPreviewResponse()
    override suspend fun getConfigVersions(serverUrl: String, token: String): ConfigVersionsResponse = ConfigVersionsResponse()
    override suspend fun getConfigVersion(serverUrl: String, token: String, version: Int): ConfigVersionDetailResponse =
        ConfigVersionDetailResponse(PublishedConfig(version = version, hash = "abc"))

    override suspend fun applyConfigVersion(serverUrl: String, token: String, version: Int): ApplyConfigVersionResponse =
        ApplyConfigVersionResponse(PublishedConfig(version = version + 1, hash = "def"), version, 0, DraftStateSummary())

    override suspend fun getAdminRouter(serverUrl: String, token: String, limit: Int, offset: Int): AdminRouterResponse =
        AdminRouterResponse()

    override suspend fun simulateRouterSync(serverUrl: String, token: String, limit: Int): AdminRouterResponse =
        AdminRouterResponse()

    override suspend fun getAdminLogs(serverUrl: String, token: String, limit: Int, offset: Int, targetType: String?, search: String?): AdminLogsResponse =
        AdminLogsResponse()

    override suspend fun getAdminAccounts(serverUrl: String, token: String): AdminAccountsResponse = AdminAccountsResponse()
    override suspend fun inviteAccount(serverUrl: String, token: String, email: String, name: String?, role: AccountRole, permissions: List<GroupPermissionInput>): AccountMutationResponse =
        AccountMutationResponse(Account("a1", email, name = name ?: email, role = role, status = AccountStatus.ACTIVE))

    override suspend fun updateAccount(serverUrl: String, token: String, id: String, name: String?, role: AccountRole?, status: AccountStatus?, permissions: List<GroupPermissionInput>?): AccountMutationResponse =
        AccountMutationResponse(Account(id, "a@b.c", name = name ?: "A", role = role ?: AccountRole.MEMBER, status = status ?: AccountStatus.ACTIVE))

    override suspend fun deleteAccount(serverUrl: String, token: String, id: String) = Unit
    override suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse =
        AdminSettingsResponse(RouterSettings(), DraftStateSummary())

    override suspend fun updateAdminSettings(serverUrl: String, token: String, baseFirewallTemplate: String?, allowAllMode: Boolean?): AdminSettingsResponse =
        AdminSettingsResponse(RouterSettings(allowAllMode = allowAllMode ?: false), DraftStateSummary())
}

class OpenWrtRepositoryTest {
    @Test
    fun pkceCallback_survivesProcessDeathViaPersistedPendingPkce() = runTest {
        val store = FakeSessionStorage()
        val cache = FakeCacheStorage()
        val api = FakeOpenWrtApi()

        val repoBeforeKill = OpenWrtRepository(store, cache, api)
        repoBeforeKill.boot()
        val probe = repoBeforeKill.probeAndSaveServerUrl("https://panel.example.com/", allowLocalHttp = false)
        assertTrue(probe.isSuccess)

        val loginUrl = repoBeforeKill.startMobilePkceLogin()
        assertNotNull(loginUrl)
        val persisted = store.pendingPkce
        assertNotNull(persisted)

        // Simulate Android OS killing the app process while Chrome Custom Tabs was open
        val repoAfterRestart = OpenWrtRepository(store, cache, api)
        repoAfterRestart.boot()
        assertEquals(AuthPhase.NEEDS_SIGN_IN, repoAfterRestart.session.value.authPhase)

        var receivedVerifier: String? = null
        api.exchangeHandler = { _, _, verifier ->
            receivedVerifier = verifier
            AuthSessionResponse(
                token = "session_tok_after_restart",
                expiresAt = Instant.now().plusSeconds(30L * 86400).toString(),
                account = Account("acc_1", "admin@example.com", name = "Admin", role = AccountRole.ADMIN, status = AccountStatus.ACTIVE),
                draftState = DraftStateSummary(latestPublishedVersion = 3),
            )
        }

        val callbackRes = repoAfterRestart.completeMobilePkceCallback("mpkce.code", persisted!!.state)
        assertTrue(callbackRes.isSuccess)
        assertEquals(persisted.codeVerifier, receivedVerifier)
        assertNull(store.pendingPkce)
        assertEquals(AuthPhase.AUTHENTICATED, repoAfterRestart.session.value.authPhase)
        assertEquals("session_tok_after_restart", store.creds?.token)
    }

    @Test
    fun pkceCallback_rejectsExpiredPendingPkce() = runTest {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(serverUrl = "https://panel.example.com")
            pendingPkce = PkceSession(
                codeVerifier = "v".repeat(44),
                codeChallenge = "c".repeat(43),
                state = "s".repeat(24),
                createdAtMs = System.currentTimeMillis() - (11L * 60 * 1000),
            )
        }
        val repo = OpenWrtRepository(store, FakeCacheStorage(), FakeOpenWrtApi())
        repo.boot()

        val res = repo.completeMobilePkceCallback("mpkce.code", "s".repeat(24))
        assertTrue(res.isFailure)
        assertNull(store.pendingPkce)
    }

    @Test
    fun splitLogout_localVsAllDevices_preservesServerAndClearsToken() = runTest {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "tok_1",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val api = FakeOpenWrtApi()
        val repo = OpenWrtRepository(store, FakeCacheStorage(), api)
        repo.boot()
        assertEquals(AuthPhase.AUTHENTICATED, repo.session.value.authPhase)

        repo.signOutLocal()
        assertEquals(1, api.logoutLocalCalls)
        assertEquals(0, api.logoutAllCalls)
        assertEquals(AuthPhase.NEEDS_SIGN_IN, repo.session.value.authPhase)
        assertEquals("https://panel.example.com", store.creds?.serverUrl)
        assertNull(store.creds?.token)

        // Re-authenticate then revoke all devices
        store.creds = StoredCredentials("https://panel.example.com", "tok_2", Instant.now().plusSeconds(86400 * 20).epochSecond)
        repo.boot()
        repo.signOutAllDevices()
        assertEquals(1, api.logoutAllCalls)
        assertEquals(AuthPhase.NEEDS_SIGN_IN, repo.session.value.authPhase)
        assertEquals("Signed out of all devices.", repo.session.value.authBannerMessage)
    }

    @Test
    fun withAuthedApi_clearsAuthOn401() = runTest {
        val store = FakeSessionStorage().apply {
            creds = StoredCredentials(
                serverUrl = "https://panel.example.com",
                token = "revoked_tok",
                expiresAtEpochSec = Instant.now().plusSeconds(86400 * 20).epochSecond,
            )
        }
        val repo = OpenWrtRepository(store, FakeCacheStorage(), FakeOpenWrtApi())
        repo.boot()

        var thrown: ApiException? = null
        try {
            repo.withAuthedApi<Unit> { _, _ ->
                throw ApiException(401, "Session has been revoked.")
            }
        } catch (e: ApiException) {
            thrown = e
        }

        assertEquals(401, thrown?.status)
        assertEquals(AuthPhase.NEEDS_SIGN_IN, repo.session.value.authPhase)
        assertNull(store.creds?.token)
    }
}
