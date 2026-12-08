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

class OpenWrtRepository(
    private val secureStore: SessionStorage,
    private val cacheStore: CacheStorage,
    val api: OpenWrtApi,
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

    suspend fun readSkippedUpdateTag(): String? = secureStore.readSkippedUpdateTag()

    suspend fun writeSkippedUpdateTag(tag: String?) {
        secureStore.writeSkippedUpdateTag(tag)
    }

    suspend fun readLastUpdateCheckEpochMs(): Long = secureStore.readLastUpdateCheckEpochMs()

    suspend fun writeLastUpdateCheckEpochMs(epochMs: Long) {
        secureStore.writeLastUpdateCheckEpochMs(epochMs)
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

    fun updateDraftState(next: DraftStateSummary) {
        val acc = _session.value.account ?: return
        _session.update { it.copy(draftState = next) }
        repoScope.launch {
            cacheStore.write(
                SwrCacheStore.Keys.SESSION,
                CachedSessionSlice.serializer(),
                CachedSessionSlice(acc, next),
            )
        }
    }

    suspend fun <T> withAuthedApi(block: suspend (serverUrl: String, token: String) -> T): T {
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

    suspend fun <T> readCache(
        key: String,
        serializer: KSerializer<T>,
        ttlMs: Long,
    ): SwrCacheStore.ReadResult<T>? = cacheStore.read(key, serializer, ttlMs)

    suspend fun <T> writeCache(key: String, serializer: KSerializer<T>, value: T) {
        cacheStore.write(key, serializer, value)
    }

    suspend fun invalidateCaches(vararg keys: String) {
        cacheStore.invalidate(*keys)
    }

    suspend fun invalidateAllEntityCaches() {
        cacheStore.invalidate(
            SwrCacheStore.Keys.DASHBOARD,
            SwrCacheStore.Keys.DEVICES,
            SwrCacheStore.Keys.GROUPS,
            SwrCacheStore.Keys.CONFIG_PREVIEW,
            SwrCacheStore.Keys.CONFIG_VERSIONS,
            SwrCacheStore.Keys.ROUTER,
            SwrCacheStore.Keys.SETTINGS,
            SwrCacheStore.Keys.ACCESS_CONTROL,
            SwrCacheStore.Keys.ACCOUNTS,
        )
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
