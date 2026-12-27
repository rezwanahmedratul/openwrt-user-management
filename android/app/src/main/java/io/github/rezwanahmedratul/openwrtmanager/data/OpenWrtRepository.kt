package io.github.rezwanahmedratul.openwrtmanager.data

import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import java.time.Instant

enum class AuthPhase {
    BOOTING,
    NEEDS_SERVER,
    NEEDS_SIGN_IN,
    AUTHENTICATED,
}

@Serializable
data class CachedSessionSlice(
    val account: Account,
    val draftState: DraftStateSummary,
)

data class SessionState(
    val authPhase: AuthPhase = AuthPhase.BOOTING,
    val serverUrl: String? = null,
    val account: Account? = null,
    val draftState: DraftStateSummary = DraftStateSummary(),
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val authBannerMessage: String? = null,
    val isRefreshingSession: Boolean = false,
)

data class ConfigBundle(
    val preview: ConfigPreviewResponse,
    val versions: List<PublishedConfigMeta>,
    val devices: DevicesResponse? = null,
    val settings: AdminSettingsResponse? = null,
)

data class AdminSettingsBundle(
    val settings: AdminSettingsResponse,
    val accounts: AdminAccountsResponse,
)

class OpenWrtRepository(
    private val secureStore: SessionStorage,
    private val cacheStore: CacheStorage,
    private val api: OpenWrtApi,
) {
    private val repoScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val refreshMutex = Mutex()

    private val _session = MutableStateFlow(SessionState())
    val session: StateFlow<SessionState> = _session.asStateFlow()

    @Volatile
    private var activeToken: String? = null

    @Volatile
    private var tokenExpiresAtEpochSec: Long? = null

    @Volatile
    private var pendingPkce: PkceSession? = null

    suspend fun boot() {
        val theme = secureStore.readThemeMode()
        val creds = secureStore.readCredentials()
        if (creds == null || creds.serverUrl.isBlank()) {
            _session.value = SessionState(
                authPhase = AuthPhase.NEEDS_SERVER,
                themeMode = theme,
            )
            return
        }

        if (creds.token.isNullOrBlank()) {
            _session.value = SessionState(
                authPhase = AuthPhase.NEEDS_SIGN_IN,
                serverUrl = creds.serverUrl,
                themeMode = theme,
            )
            return
        }

        activeToken = creds.token
        tokenExpiresAtEpochSec = creds.expiresAtEpochSec

        val cachedSession = cacheStore.read(
            key = SwrCacheStore.Keys.SESSION,
            serializer = CachedSessionSlice.serializer(),
            freshTtlMs = SwrCacheStore.TtlMs.SESSION,
            maxStaleMs = SwrCacheStore.TtlMs.SESSION,
        )

        if (cachedSession != null) {
            _session.value = SessionState(
                authPhase = AuthPhase.AUTHENTICATED,
                serverUrl = creds.serverUrl,
                account = cachedSession.data.account,
                draftState = cachedSession.data.draftState,
                themeMode = theme,
            )
            repoScope.launch { revalidateSessionInBackground() }
            return
        }

        _session.value = SessionState(
            authPhase = AuthPhase.BOOTING,
            serverUrl = creds.serverUrl,
            themeMode = theme,
        )
        revalidateSessionBlocking(creds.serverUrl, creds.token, theme)
    }

    suspend fun setThemeMode(mode: ThemeMode) {
        secureStore.writeThemeMode(mode)
        _session.update { it.copy(themeMode = mode) }
    }

    suspend fun probeAndSaveServerUrl(rawUrl: String, allowLocalHttp: Boolean): Result<AuthConfigResponse> {
        val normalized = Validators.normalizeServerUrl(rawUrl, allowLocalHttp)
            .getOrElse { return Result.failure(it) }
        val config = try {
            api.getAuthConfig(normalized)
        } catch (e: Exception) {
            return Result.failure(
                IllegalStateException(e.message ?: "Unable to connect to Server Instance.")
            )
        }
        if (config.app != "openwrt-access-manager") {
            return Result.failure(
                IllegalStateException("This URL does not appear to be an OpenWrt Access Manager Server Instance.")
            )
        }
        if (config.capabilities?.mobilePkceAuth != true) {
            return Result.failure(
                IllegalStateException("This Server Instance is running an older version. Upgrade your Vercel deployment to enable Android login.")
            )
        }
        if (!config.databaseConfigured) {
            return Result.failure(
                IllegalStateException("Server Instance database is temporarily unavailable.")
            )
        }

        activeToken = null
        tokenExpiresAtEpochSec = null
        cacheStore.clearAll()
        secureStore.writeCredentials(StoredCredentials(serverUrl = normalized))
        _session.update {
            it.copy(
                authPhase = AuthPhase.NEEDS_SIGN_IN,
                serverUrl = normalized,
                account = null,
                draftState = DraftStateSummary(),
                authBannerMessage = null,
            )
        }
        return Result.success(config)
    }

    suspend fun startMobilePkceLogin(): String? {
        val url = _session.value.serverUrl ?: return null
        val pkce = Pkce.generate()
        pendingPkce = pkce
        secureStore.writePendingPkce(pkce)
        return Pkce.buildMobileLoginUrl(url, pkce)
    }

    suspend fun completeMobilePkceCallback(code: String?, state: String?): Result<Account> {
        val pkce = pendingPkce ?: secureStore.readPendingPkce()
        pendingPkce = null
        secureStore.clearPendingPkce()

        if (pkce == null || System.currentTimeMillis() - pkce.createdAtMs > PENDING_PKCE_TTL_MS) {
            return Result.failure(IllegalStateException("Sign-in session expired. Please try again."))
        }

        val serverUrl = _session.value.serverUrl
            ?: return Result.failure(IllegalStateException("No Server Instance configured."))

        if (code.isNullOrBlank() || state.isNullOrBlank() || state != pkce.state) {
            return Result.failure(IllegalStateException("Sign-in verification mismatch. Please try again."))
        }

        return try {
            val res = api.exchangeMobileCode(serverUrl, code, pkce.codeVerifier)
            val expEpoch = parseIsoToEpochSec(res.expiresAt)
            activeToken = res.token
            tokenExpiresAtEpochSec = expEpoch
            cacheStore.clearAll()
            secureStore.writeCredentials(
                StoredCredentials(
                    serverUrl = serverUrl,
                    token = res.token,
                    expiresAtEpochSec = expEpoch,
                )
            )
            cacheStore.write(
                SwrCacheStore.Keys.SESSION,
                CachedSessionSlice.serializer(),
                CachedSessionSlice(res.account, res.draftState),
            )
            _session.update {
                it.copy(
                    authPhase = AuthPhase.AUTHENTICATED,
                    account = res.account,
                    draftState = res.draftState,
                    authBannerMessage = null,
                )
            }
            Result.success(res.account)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun signOutLocal() {
        val url = _session.value.serverUrl
        val tok = activeToken
        if (url != null && tok != null) {
            runCatching { api.logoutLocal(url, tok) }
        }
        clearLocalAuth(banner = null, keepServer = true)
    }

    suspend fun signOutAllDevices() {
        val url = _session.value.serverUrl
        val tok = activeToken
        if (url != null && tok != null) {
            runCatching { api.logoutAll(url, tok) }
        }
        clearLocalAuth(banner = "Signed out of all devices.", keepServer = true)
    }

    suspend fun changeServer() {
        clearLocalAuth(banner = null, keepServer = false)
    }

    private fun hasPublishedVersionChanged(
        prev: DraftStateSummary,
        next: DraftStateSummary,
    ): Boolean {
        if (prev.latestPublishedVersion == 0 && prev.latestPublishedHash == null) {
            return false
        }
        return prev.latestPublishedVersion != next.latestPublishedVersion ||
            prev.latestPublishedHash != next.latestPublishedHash
    }

    private suspend fun applyDraftStateUpdate(
        next: DraftStateSummary,
        excludeCacheKeys: Set<String> = emptySet(),
    ) {
        val acc = _session.value.account ?: return
        val versionChanged = hasPublishedVersionChanged(_session.value.draftState, next)
        _session.update { it.copy(draftState = next) }
        cacheStore.write(
            SwrCacheStore.Keys.SESSION,
            CachedSessionSlice.serializer(),
            CachedSessionSlice(acc, next),
        )
        if (versionChanged) {
            invalidateAllEntityCaches(exclude = excludeCacheKeys)
        }
    }

    fun updateDraftState(next: DraftStateSummary) {
        val acc = _session.value.account ?: return
        val versionChanged = hasPublishedVersionChanged(_session.value.draftState, next)
        _session.update { it.copy(draftState = next) }
        repoScope.launch {
            cacheStore.write(
                SwrCacheStore.Keys.SESSION,
                CachedSessionSlice.serializer(),
                CachedSessionSlice(acc, next),
            )
            if (versionChanged) {
                invalidateAllEntityCaches()
            }
        }
    }

    private suspend fun <T> withAuthedApi(block: suspend (serverUrl: String, token: String) -> T): T {
        val serverUrl = _session.value.serverUrl
            ?: throw ApiException(401, "No Server Instance configured.")
        val token = activeToken
            ?: throw ApiException(401, "Authentication required.")
        return try {
            val result = block(serverUrl, token)
            maybeTriggerSlidingRefresh(serverUrl, token)
            result
        } catch (e: ApiException) {
            if (e.status == 401) {
                clearLocalAuth(
                    banner = "Your session expired or was revoked. Please sign in again.",
                    keepServer = true,
                )
            }
            throw e
        }
    }

    private suspend fun <T> fetchWithSwr(
        key: String,
        serializer: KSerializer<T>,
        ttlMs: Long,
        forceRefresh: Boolean,
        onCached: (T) -> Unit,
        extractDraftState: (T) -> DraftStateSummary? = { null },
        fetch: suspend (serverUrl: String, token: String) -> T,
    ): Result<T> {
        var hasCached = false
        if (!forceRefresh) {
            val cached = cacheStore.read(key, serializer, ttlMs)
            if (cached != null) {
                hasCached = true
                onCached(cached.data)
                if (cached.isFresh) {
                    return Result.success(cached.data)
                }
            }
        }
        return runCatching {
            val fresh = withAuthedApi(fetch)
            cacheStore.write(key, serializer, fresh)
            extractDraftState(fresh)?.let {
                applyDraftStateUpdate(it, excludeCacheKeys = setOf(key))
            }
            fresh
        }.recoverCatching { err ->
            if (hasCached) {
                throw err
            }
            throw err
        }
    }

    suspend fun fetchAvatarBytes(url: String): ByteArray? = api.fetchImageBytes(url)

    suspend fun loadOverview(
        forceRefresh: Boolean = false,
        onCached: (DashboardResponse) -> Unit = {},
    ): Result<DashboardResponse> = fetchWithSwr(
        key = SwrCacheStore.Keys.DASHBOARD,
        serializer = DashboardResponse.serializer(),
        ttlMs = SwrCacheStore.TtlMs.DASHBOARD,
        forceRefresh = forceRefresh,
        onCached = onCached,
        extractDraftState = { it.draftState },
        fetch = { url, tok -> api.getDashboard(url, tok) },
    )

    suspend fun loadDevices(
        forceRefresh: Boolean = false,
        onCached: (DevicesResponse) -> Unit = {},
    ): Result<DevicesResponse> = fetchWithSwr(
        key = SwrCacheStore.Keys.DEVICES,
        serializer = DevicesResponse.serializer(),
        ttlMs = SwrCacheStore.TtlMs.ENTITIES,
        forceRefresh = forceRefresh,
        onCached = onCached,
        extractDraftState = { it.draftState },
        fetch = { url, tok -> api.getDevicesWithGroups(url, tok) },
    )

    suspend fun loadConfigBundle(
        forceRefresh: Boolean = false,
        onCached: (ConfigBundle) -> Unit = {},
    ): Result<ConfigBundle> {
        if (!forceRefresh) {
            val cachedPreview = cacheStore.read(
                SwrCacheStore.Keys.CONFIG_PREVIEW,
                ConfigPreviewResponse.serializer(),
                SwrCacheStore.TtlMs.PREVIEW,
            )
            val cachedVersions = cacheStore.read(
                SwrCacheStore.Keys.CONFIG_VERSIONS,
                ConfigVersionsResponse.serializer(),
                SwrCacheStore.TtlMs.VERSIONS,
            )
            if (cachedPreview != null && cachedVersions != null) {
                val cachedDevices = cacheStore.read(
                    SwrCacheStore.Keys.DEVICES,
                    DevicesResponse.serializer(),
                    SwrCacheStore.TtlMs.ENTITIES,
                )?.data
                val cachedSettings = cacheStore.read(
                    SwrCacheStore.Keys.SETTINGS,
                    AdminSettingsResponse.serializer(),
                    SwrCacheStore.TtlMs.ENTITIES,
                )?.data
                val bundle = ConfigBundle(
                    preview = cachedPreview.data,
                    versions = cachedVersions.data.versions,
                    devices = cachedDevices,
                    settings = cachedSettings,
                )
                onCached(bundle)
                if (cachedPreview.isFresh && cachedVersions.isFresh && cachedDevices != null && cachedSettings != null) {
                    return Result.success(bundle)
                }
            }
        }
        return runCatching {
            val preview = withAuthedApi { url, tok -> api.getConfigPreview(url, tok) }
            val versions = withAuthedApi { url, tok -> api.getConfigVersions(url, tok) }
            val devicesRes = runCatching { withAuthedApi { url, tok -> api.getDevicesWithGroups(url, tok) } }.getOrNull()
            val settingsRes = runCatching { withAuthedApi { url, tok -> api.getAdminSettings(url, tok) } }.getOrNull()
            val freshKeys = mutableSetOf(
                SwrCacheStore.Keys.CONFIG_PREVIEW,
                SwrCacheStore.Keys.CONFIG_VERSIONS,
            )
            cacheStore.write(SwrCacheStore.Keys.CONFIG_PREVIEW, ConfigPreviewResponse.serializer(), preview)
            cacheStore.write(SwrCacheStore.Keys.CONFIG_VERSIONS, ConfigVersionsResponse.serializer(), versions)
            devicesRes?.let {
                cacheStore.write(SwrCacheStore.Keys.DEVICES, DevicesResponse.serializer(), it)
                freshKeys.add(SwrCacheStore.Keys.DEVICES)
            }
            settingsRes?.let {
                cacheStore.write(SwrCacheStore.Keys.SETTINGS, AdminSettingsResponse.serializer(), it)
                freshKeys.add(SwrCacheStore.Keys.SETTINGS)
            }
            preview.draftState?.let { applyDraftStateUpdate(it, excludeCacheKeys = freshKeys) }
            ConfigBundle(
                preview = preview,
                versions = versions.versions,
                devices = devicesRes,
                settings = settingsRes,
            )
        }
    }

    suspend fun loadConfigVersionDetail(version: Int): Result<PublishedConfig> {
        val cached = cacheStore.read(
            SwrCacheStore.Keys.configVersion(version),
            ConfigVersionDetailResponse.serializer(),
            Long.MAX_VALUE / 2,
        )
        if (cached != null) {
            return Result.success(cached.data.version)
        }
        return runCatching {
            val res = withAuthedApi { url, tok -> api.getConfigVersion(url, tok, version) }
            cacheStore.write(
                SwrCacheStore.Keys.configVersion(version),
                ConfigVersionDetailResponse.serializer(),
                res,
            )
            res.version
        }
    }

    suspend fun loadRouterStatus(
        limit: Int = 25,
        offset: Int = 0,
        forceRefresh: Boolean = false,
        onCached: (AdminRouterResponse) -> Unit = {},
    ): Result<AdminRouterResponse> = fetchWithSwr(
        key = SwrCacheStore.Keys.ROUTER,
        serializer = AdminRouterResponse.serializer(),
        ttlMs = SwrCacheStore.TtlMs.TELEMETRY,
        forceRefresh = forceRefresh,
        onCached = onCached,
        fetch = { url, tok -> api.getAdminRouter(url, tok, limit = limit, offset = offset) },
    )

    suspend fun requestRouterReboot(): Result<RouterRebootResponse> = runCatching {
        val res = withAuthedApi { url, tok -> api.requestRouterReboot(url, tok) }
        cacheStore.invalidate(
            SwrCacheStore.Keys.SETTINGS,
            SwrCacheStore.Keys.ACCESS_CONTROL,
        )
        res
    }

    suspend fun cancelRouterReboot(): Result<CancelRebootResponse> = runCatching {
        val res = withAuthedApi { url, tok -> api.cancelRouterReboot(url, tok) }
        cacheStore.invalidate(
            SwrCacheStore.Keys.SETTINGS,
            SwrCacheStore.Keys.ACCESS_CONTROL,
        )
        res
    }

    suspend fun loadAuditLogs(
        limit: Int = 25,
        offset: Int = 0,
        targetType: String = "ALL",
        search: String = "",
    ): Result<AdminLogsResponse> = runCatching {
        withAuthedApi { url, tok -> api.getAdminLogs(url, tok, limit, offset, targetType, search) }
    }

    suspend fun loadAccessControlSettings(
        forceRefresh: Boolean = false,
        onCached: (AccessControlSettingsResponse) -> Unit = {},
    ): Result<AccessControlSettingsResponse> = fetchWithSwr(
        key = SwrCacheStore.Keys.ACCESS_CONTROL,
        serializer = AccessControlSettingsResponse.serializer(),
        ttlMs = SwrCacheStore.TtlMs.ENTITIES,
        forceRefresh = forceRefresh,
        onCached = onCached,
        extractDraftState = { it.draftState },
        fetch = { url, tok -> api.getAccessControlSettings(url, tok) },
    )

    suspend fun loadAdminSettingsBundle(
        forceRefresh: Boolean = false,
        onCached: (AdminSettingsBundle) -> Unit = {},
    ): Result<AdminSettingsBundle> {
        if (!forceRefresh) {
            val cachedSettings = cacheStore.read(
                SwrCacheStore.Keys.SETTINGS,
                AdminSettingsResponse.serializer(),
                SwrCacheStore.TtlMs.ENTITIES,
            )
            val cachedAccounts = cacheStore.read(
                SwrCacheStore.Keys.ACCOUNTS,
                AdminAccountsResponse.serializer(),
                SwrCacheStore.TtlMs.ENTITIES,
            )
            if (cachedSettings != null && cachedAccounts != null) {
                val bundle = AdminSettingsBundle(cachedSettings.data, cachedAccounts.data)
                onCached(bundle)
                if (cachedSettings.isFresh && cachedAccounts.isFresh) {
                    return Result.success(bundle)
                }
            }
        }
        return runCatching {
            val s = withAuthedApi { url, tok -> api.getAdminSettings(url, tok) }
            val a = withAuthedApi { url, tok -> api.getAdminAccounts(url, tok) }
            cacheStore.write(SwrCacheStore.Keys.SETTINGS, AdminSettingsResponse.serializer(), s)
            cacheStore.write(SwrCacheStore.Keys.ACCOUNTS, AdminAccountsResponse.serializer(), a)
            applyDraftStateUpdate(
                s.draftState,
                excludeCacheKeys = setOf(SwrCacheStore.Keys.SETTINGS, SwrCacheStore.Keys.ACCOUNTS),
            )
            AdminSettingsBundle(s, a)
        }
    }

    suspend fun publishDraft(operations: List<ClientPublishOp>): Result<PublishResponse> = runCatching {
        val res = withAuthedApi { url, tok -> api.publishDraft(url, tok, operations) }
        updateDraftState(res.draftState)
        invalidateAllEntityCaches()
        res
    }

    suspend fun applyConfigVersion(version: Int): Result<ApplyConfigVersionResponse> = runCatching {
        val res = withAuthedApi { url, tok -> api.applyConfigVersion(url, tok, version) }
        updateDraftState(res.draftState)
        invalidateAllEntityCaches()
        res
    }

    suspend fun checkDuplicate(
        mac: String? = null,
        name: String? = null,
        excludeId: String? = null,
        macs: List<String> = emptyList(),
        names: List<String> = emptyList(),
    ): Result<DuplicateCheckResponse> = runCatching {
        withAuthedApi { url, tok ->
            api.checkDuplicate(url, tok, mac = mac, name = name, excludeId = excludeId, macs = macs, names = names)
        }
    }

    suspend fun saveAccount(
        editingId: String?,
        email: String,
        name: String,
        role: AccountRole,
        status: AccountStatus,
        permissions: List<GroupPermissionInput>,
    ): Result<AccountMutationResponse> = runCatching {
        val res = withAuthedApi { url, tok ->
            if (editingId == null) {
                api.inviteAccount(url, tok, email, name, role, permissions)
            } else {
                api.updateAccount(url, tok, editingId, name, role, status, permissions)
            }
        }
        cacheStore.invalidate(SwrCacheStore.Keys.ACCOUNTS)
        res
    }

    suspend fun deleteAccount(accountId: String): Result<Unit> = runCatching {
        withAuthedApi { url, tok -> api.deleteAccount(url, tok, accountId) }
        cacheStore.invalidate(SwrCacheStore.Keys.ACCOUNTS)
    }

    private suspend fun invalidateAllEntityCaches(exclude: Set<String> = emptySet()) {
        val keys = listOf(
            SwrCacheStore.Keys.DASHBOARD,
            SwrCacheStore.Keys.DEVICES,
            SwrCacheStore.Keys.GROUPS,
            SwrCacheStore.Keys.CONFIG_PREVIEW,
            SwrCacheStore.Keys.CONFIG_VERSIONS,
            SwrCacheStore.Keys.ROUTER,
            SwrCacheStore.Keys.SETTINGS,
            SwrCacheStore.Keys.ACCESS_CONTROL,
            SwrCacheStore.Keys.ACCOUNTS,
        ).filterNot { it in exclude }
        if (keys.isNotEmpty()) {
            cacheStore.invalidate(*keys.toTypedArray())
        }
    }

    private suspend fun revalidateSessionBlocking(
        serverUrl: String,
        token: String,
        theme: ThemeMode,
    ) {
        try {
            val status = api.getSessionStatus(serverUrl, token)
            if (status.authenticated && status.account != null && status.draftState != null) {
                cacheStore.write(
                    SwrCacheStore.Keys.SESSION,
                    CachedSessionSlice.serializer(),
                    CachedSessionSlice(status.account, status.draftState),
                )
                _session.value = SessionState(
                    authPhase = AuthPhase.AUTHENTICATED,
                    serverUrl = serverUrl,
                    account = status.account,
                    draftState = status.draftState,
                    themeMode = theme,
                )
                maybeTriggerSlidingRefresh(serverUrl, token)
            } else {
                clearLocalAuth("Please sign in again.", keepServer = true)
            }
        } catch (_: Exception) {
            _session.value = SessionState(
                authPhase = AuthPhase.NEEDS_SIGN_IN,
                serverUrl = serverUrl,
                themeMode = theme,
                authBannerMessage = "Unable to verify session. Check your connection and try again.",
            )
        }
    }

    private suspend fun revalidateSessionInBackground() {
        val url = _session.value.serverUrl ?: return
        val tok = activeToken ?: return
        try {
            val status = api.getSessionStatus(url, tok)
            if (status.authenticated && status.account != null && status.draftState != null) {
                val versionChanged = hasPublishedVersionChanged(
                    _session.value.draftState,
                    status.draftState,
                )
                cacheStore.write(
                    SwrCacheStore.Keys.SESSION,
                    CachedSessionSlice.serializer(),
                    CachedSessionSlice(status.account, status.draftState),
                )
                _session.update {
                    it.copy(
                        account = status.account,
                        draftState = status.draftState,
                    )
                }
                if (versionChanged) {
                    invalidateAllEntityCaches()
                }
                maybeTriggerSlidingRefresh(url, tok)
            } else if (status.databaseConfigured) {
                clearLocalAuth(
                    banner = "Your session expired or was revoked. Please sign in again.",
                    keepServer = true,
                )
            }
        } catch (_: Exception) {
            // Keep optimistic SWR session on transient network errors
        }
    }

    private fun maybeTriggerSlidingRefresh(serverUrl: String, token: String) {
        val exp = tokenExpiresAtEpochSec ?: return
        val nowSec = Instant.now().epochSecond
        val remainingSec = exp - nowSec
        if (remainingSec > SLIDING_REFRESH_WINDOW_SECONDS) return

        repoScope.launch {
            refreshMutex.withLock {
                val currentExp = tokenExpiresAtEpochSec ?: return@withLock
                if (currentExp - Instant.now().epochSecond > SLIDING_REFRESH_WINDOW_SECONDS) {
                    return@withLock
                }
                val currentTok = activeToken ?: return@withLock
                runCatching {
                    val refreshed = api.refreshSession(serverUrl, currentTok)
                    val nextExp = parseIsoToEpochSec(refreshed.expiresAt)
                    activeToken = refreshed.token
                    tokenExpiresAtEpochSec = nextExp
                    secureStore.writeCredentials(
                        StoredCredentials(
                            serverUrl = serverUrl,
                            token = refreshed.token,
                            expiresAtEpochSec = nextExp,
                        )
                    )
                    cacheStore.write(
                        SwrCacheStore.Keys.SESSION,
                        CachedSessionSlice.serializer(),
                        CachedSessionSlice(refreshed.account, refreshed.draftState),
                    )
                    _session.update {
                        it.copy(
                            account = refreshed.account,
                            draftState = refreshed.draftState,
                        )
                    }
                }
            }
        }
    }

    private suspend fun clearLocalAuth(banner: String?, keepServer: Boolean) {
        activeToken = null
        tokenExpiresAtEpochSec = null
        pendingPkce = null
        secureStore.clearPendingPkce()
        cacheStore.clearAll()
        if (keepServer) {
            val kept = secureStore.clearTokenKeepingServer()
            _session.update {
                it.copy(
                    authPhase = if (kept != null) AuthPhase.NEEDS_SIGN_IN else AuthPhase.NEEDS_SERVER,
                    serverUrl = kept?.serverUrl,
                    account = null,
                    draftState = DraftStateSummary(),
                    authBannerMessage = banner,
                )
            }
        } else {
            secureStore.clearCredentials()
            _session.update {
                it.copy(
                    authPhase = AuthPhase.NEEDS_SERVER,
                    serverUrl = null,
                    account = null,
                    draftState = DraftStateSummary(),
                    authBannerMessage = banner,
                )
            }
        }
    }

    private fun parseIsoToEpochSec(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        return runCatching { Instant.parse(iso).epochSecond }.getOrNull()
    }

    companion object {
        private const val SLIDING_REFRESH_WINDOW_SECONDS = 7L * 24 * 60 * 60
        private const val PENDING_PKCE_TTL_MS = 10L * 60 * 1000
    }
}
