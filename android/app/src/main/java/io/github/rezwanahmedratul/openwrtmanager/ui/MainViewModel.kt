package io.github.rezwanahmedratul.openwrtmanager.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import io.github.rezwanahmedratul.openwrtmanager.BuildConfig
import io.github.rezwanahmedratul.openwrtmanager.data.ApiException
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateService
import io.github.rezwanahmedratul.openwrtmanager.data.DownloadEvent
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.SwrCacheStore
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant

enum class AppRoute {
    OVERVIEW,
    DEVICES,
    CONFIG,
    ROUTER,
    LOGS,
    SETTINGS,
    ACCOUNT,
}

data class OverviewUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val data: DashboardResponse? = null,
    val error: String? = null,
)

data class DevicesUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val devices: List<Device> = emptyList(),
    val groups: List<Group> = emptyList(),
    val selectedGroupFilter: String = "ALL",
    val statusFilter: String = "ALL",
    val searchQuery: String = "",
    val error: String? = null,
)

data class ConfigUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val preview: ConfigPreviewResponse? = null,
    val versions: List<PublishedConfigMeta> = emptyList(),
    val selectedVersionDetail: PublishedConfig? = null,
    val firewallDiffRows: List<UnifiedDiffRow> = emptyList(),
    val ethersDiffRows: List<UnifiedDiffRow> = emptyList(),
    val diffSummary: String? = null,
    val error: String? = null,
)

data class RouterUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val simulating: Boolean = false,
    val data: AdminRouterResponse? = null,
    val error: String? = null,
)

data class LogsUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val items: List<AuditLog> = emptyList(),
    val total: Int = 0,
    val targetType: String = "ALL",
    val searchQuery: String = "",
    val offset: Int = 0,
    val error: String? = null,
)

data class SettingsUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val settings: RouterSettings? = null,
    val accessControl: AccessControlSettings = AccessControlSettings(),
    val pendingAllowAllDuration: AllowAllDurationSpec? = null,
    val accounts: List<Account> = emptyList(),
    val groups: List<Group> = emptyList(),
    val savingSettings: Boolean = false,
    val error: String? = null,
)

data class DraftDrawerState(
    val open: Boolean = false,
    val loading: Boolean = false,
    val actions: List<DraftActionListItem> = emptyList(),
    val error: String? = null,
)

enum class AppUpdateStatus {
    IDLE,
    CHECKING,
    UP_TO_DATE,
    AVAILABLE,
    DOWNLOADING,
    VERIFYING,
    AWAITING_INSTALL_PERMISSION,
    ERROR,
}

data class AppUpdateUiState(
    val status: AppUpdateStatus = AppUpdateStatus.IDLE,
    val availableUpdate: AvailableAppUpdate? = null,
    val promptVisible: Boolean = false,
    val bytesDownloaded: Long = 0L,
    val totalBytes: Long = 0L,
    val downloadedApkFile: File? = null,
    val errorMessage: String? = null,
    val checkedOnce: Boolean = false,
)

class MainViewModel(
    private val repo: OpenWrtRepository,
    private val appUpdateService: AppUpdateService? = null,
    private val autoCheckUpdatesOnLaunch: Boolean = !BuildConfig.DEBUG,
    private val installedVersionName: String = BuildConfig.VERSION_NAME,
    private val githubReleaseRepo: String = BuildConfig.GITHUB_RELEASE_REPO,
    private val defaultDispatcher: kotlinx.coroutines.CoroutineDispatcher = Dispatchers.Default,
) : ViewModel() {

    val session = repo.session

    private val _activeRoute = MutableStateFlow(AppRoute.OVERVIEW)
    val activeRoute: StateFlow<AppRoute> = _activeRoute.asStateFlow()

    private val _busyAction = MutableStateFlow<String?>(null)
    val busyAction: StateFlow<String?> = _busyAction.asStateFlow()

    private val _snackbar = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val snackbar: SharedFlow<String> = _snackbar.asSharedFlow()

    private val _onboardingLoading = MutableStateFlow(false)
    val onboardingLoading: StateFlow<Boolean> = _onboardingLoading.asStateFlow()

    private val _onboardingError = MutableStateFlow<String?>(null)
    val onboardingError: StateFlow<String?> = _onboardingError.asStateFlow()

    private val _overview = MutableStateFlow(OverviewUiState())
    val overview: StateFlow<OverviewUiState> = _overview.asStateFlow()

    private val _devices = MutableStateFlow(DevicesUiState())
    val devices: StateFlow<DevicesUiState> = _devices.asStateFlow()

    private val _config = MutableStateFlow(ConfigUiState())
    val config: StateFlow<ConfigUiState> = _config.asStateFlow()

    private val _router = MutableStateFlow(RouterUiState())
    val router: StateFlow<RouterUiState> = _router.asStateFlow()

    private val _logs = MutableStateFlow(LogsUiState())
    val logs: StateFlow<LogsUiState> = _logs.asStateFlow()

    private val _settings = MutableStateFlow(SettingsUiState())
    val settings: StateFlow<SettingsUiState> = _settings.asStateFlow()

    private val _draftDrawer = MutableStateFlow(DraftDrawerState())
    val draftDrawer: StateFlow<DraftDrawerState> = _draftDrawer.asStateFlow()

    private val _effectiveDraftState = MutableStateFlow(DraftStateSummary())
    val effectiveDraftState: StateFlow<DraftStateSummary> = _effectiveDraftState.asStateFlow()

    private val _hasAnyLocalEdits = MutableStateFlow(false)
    val hasAnyLocalEdits: StateFlow<Boolean> = _hasAnyLocalEdits.asStateFlow()

    private val _appUpdate = MutableStateFlow(AppUpdateUiState())
    val appUpdate: StateFlow<AppUpdateUiState> = _appUpdate.asStateFlow()

    private val _installApkEvents = MutableSharedFlow<File>(extraBufferCapacity = 4)
    val installApkEvents: SharedFlow<File> = _installApkEvents.asSharedFlow()

    private var baseState = LocalDraftBaseState()
    private val draftHistory = mutableListOf<LocalDraftAction>()
    private var draftCursor = 0
    private var draftBaseVersion: Int? = null
    private var localSeq = 1
    private val versionDetailCache = mutableMapOf<Int, PublishedConfig>()
    private var previousPublishedConfig: PublishedConfig? = null
    private var updateCheckJob: Job? = null
    private var updateDownloadJob: Job? = null
    private var sessionDismissedUpdateTag: String? = null
    private var isHandlingAuthCallback = false
    private var deferredAutoUpdatePrompt = false

    init {
        viewModelScope.launch {
            repo.boot()
            if (autoCheckUpdatesOnLaunch) {
                runUpdateCheck(manual = false)
            }
        }
        viewModelScope.launch {
            repo.session.collect { sess ->
                val ds = sess.draftState
                baseState = baseState.copy(
                    latestPublishedVersion = if (baseState.latestPublishedVersion > 0) baseState.latestPublishedVersion else ds.latestPublishedVersion,
                    latestPublishedHash = baseState.latestPublishedHash ?: ds.latestPublishedHash,
                    routerAppliedVersion = baseState.routerAppliedVersion ?: ds.routerAppliedVersion,
                    routerOnline = if (baseState.dashboard != null) baseState.routerOnline else ds.routerOnline,
                    serverAllowAllMode = if (baseState.settings != null) baseState.serverAllowAllMode else ds.allowAllMode,
                    serverAllowAllUntil = if (baseState.settings != null) baseState.serverAllowAllUntil else ds.allowAllUntil,
                    serverAllowAllSetByRole = if (baseState.settings != null) baseState.serverAllowAllSetByRole else ds.allowAllSetByRole,
                )
                recomputeMergedViews(recomputeDiff = false)
            }
        }
    }

    suspend fun fetchAvatarBytes(url: String): ByteArray? = repo.api.fetchImageBytes(url)

    private fun currentMergedState(): MergedLocalState =
        LocalDraftEngine.buildMergedState(baseState, draftHistory.toList(), draftCursor)

    private fun recomputeMergedViews(recomputeDiff: Boolean = true) {
        val merged = currentMergedState()
        val serverSummary = repo.session.value.draftState

        _hasAnyLocalEdits.value = merged.hasAnyLocalEdits
        _effectiveDraftState.value = if (draftHistory.isEmpty()) {
            serverSummary.copy(
                hasUnpublishedChanges = false,
                canUndo = false,
                canRedo = false,
                undoSummary = null,
                redoSummary = null,
                pendingActionCount = 0,
                latestPublishedVersion = baseState.latestPublishedVersion.takeIf { it > 0 } ?: serverSummary.latestPublishedVersion,
                latestPublishedHash = baseState.latestPublishedHash ?: serverSummary.latestPublishedHash,
                routerAppliedVersion = baseState.routerAppliedVersion ?: serverSummary.routerAppliedVersion,
                routerOnline = if (baseState.dashboard != null) baseState.routerOnline else serverSummary.routerOnline,
                allowAllMode = baseState.settings?.allowAllMode ?: serverSummary.allowAllMode,
                allowAllUntil = baseState.settings?.allowAllUntil ?: baseState.serverAllowAllUntil ?: serverSummary.allowAllUntil,
                allowAllSetByRole = baseState.settings?.allowAllSetByRole ?: baseState.serverAllowAllSetByRole ?: serverSummary.allowAllSetByRole,
            )
        } else {
            merged.draftState
        }

        _draftDrawer.update { it.copy(actions = merged.draftActions, loading = false, error = null) }

        merged.dashboard?.let { dash ->
            _overview.update { st ->
                st.copy(data = dash, loading = false, refreshing = false, error = null)
            }
        }

        if (baseState.devicesLoaded || merged.hasAnyLocalEdits) {
            _devices.update { st ->
                st.copy(
                    devices = merged.devices,
                    groups = merged.groups,
                    loading = false,
                    refreshing = false,
                    error = null,
                )
            }
        }

        _settings.update { st ->
            st.copy(
                settings = merged.settings ?: st.settings,
                accessControl = AccessControlSettings(
                    allowAllMode = _effectiveDraftState.value.allowAllMode,
                    allowAllUntil = _effectiveDraftState.value.allowAllUntil,
                    allowAllSetByRole = _effectiveDraftState.value.allowAllSetByRole,
                ),
                pendingAllowAllDuration = merged.pendingAllowAllDuration,
                groups = if (merged.groups.isNotEmpty() || merged.hasAnyLocalEdits) merged.groups else st.groups,
                savingSettings = false,
            )
        }

        val preview = merged.configPreview
        if (preview != null && recomputeDiff) {
            val prevSnapshot = previousPublishedConfig?.takeIf {
                preview.published != null && it.version < preview.published.version
            }
            viewModelScope.launch {
                val (fwDiff, ethDiff, summary) = withContext(defaultDispatcher) {
                    val isDraftDiff = preview.published == null || (
                        merged.activeOps.isNotEmpty() &&
                            preview.hasChanges &&
                            (preview.draft.firewallText != preview.published.firewallText ||
                                preview.draft.ethersText != preview.published.ethersText)
                        )
                    val oldFw: String
                    val oldEth: String
                    val newFw: String
                    val newEth: String
                    val diffLabel: String?
                    if (isDraftDiff) {
                        oldFw = preview.published?.firewallText.orEmpty()
                        oldEth = preview.published?.ethersText.orEmpty()
                        newFw = preview.draft.firewallText
                        newEth = preview.draft.ethersText
                        diffLabel = if (preview.published != null) {
                            "v${preview.published.version} → Draft"
                        } else {
                            "New → Draft"
                        }
                    } else if (prevSnapshot != null) {
                        oldFw = prevSnapshot.firewallText
                        oldEth = prevSnapshot.ethersText
                        newFw = preview.published.firewallText
                        newEth = preview.published.ethersText
                        diffLabel = "v${prevSnapshot.version} → v${preview.published.version}"
                    } else {
                        oldFw = preview.published.firewallText
                        oldEth = preview.published.ethersText
                        newFw = preview.published.firewallText
                        newEth = preview.published.ethersText
                        diffLabel = null
                    }
                    val fw = UnifiedDiff.foldUnchangedRows(UnifiedDiff.buildUnifiedRows(oldFw, newFw))
                    val eth = UnifiedDiff.foldUnchangedRows(UnifiedDiff.buildUnifiedRows(oldEth, newEth))
                    Triple(fw, eth, diffLabel)
                }
                _config.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        preview = preview,
                        firewallDiffRows = fwDiff,
                        ethersDiffRows = ethDiff,
                        diffSummary = summary,
                        error = null,
                    )
                }
            }
        }
    }

    private fun stageDraftAction(summary: String, ops: List<ClientPublishOp>) {
        if (ops.isEmpty()) return
        if (draftHistory.isEmpty()) {
            draftBaseVersion = baseState.latestPublishedVersion
        }
        val actorName = session.value.account?.name ?: "Operator"
        while (draftHistory.size > draftCursor) {
            draftHistory.removeAt(draftHistory.lastIndex)
        }
        draftHistory.add(
            LocalDraftAction(
                id = LocalDraftEngine.newLocalId("local_act"),
                seq = localSeq++,
                summary = summary,
                actorName = actorName,
                createdAt = Instant.now().toString(),
                ops = ops,
            )
        )
        draftCursor = draftHistory.size
        recomputeMergedViews(recomputeDiff = true)
    }

    private fun clearLocalDraftState() {
        draftHistory.clear()
        draftCursor = 0
        draftBaseVersion = null
    }

    private fun reconcileAppliedDraftIfServerAdvanced(previousBaseVersion: Int): Boolean {
        if (draftHistory.isEmpty() || !baseState.devicesLoaded) return false
        val baseline = draftBaseVersion ?: previousBaseVersion
        if (baseState.latestPublishedVersion <= baseline) return false
        val activeOps = draftHistory.subList(0, draftCursor.coerceIn(0, draftHistory.size)).flatMap { it.ops }
        if (activeOps.isEmpty()) return false
        if (!LocalDraftEngine.areOpsAlreadyApplied(
                baseGroups = baseState.groups,
                baseDevices = baseState.devices,
                baseSettings = baseState.settings,
                ops = activeOps,
            )
        ) {
            return false
        }
        clearLocalDraftState()
        closeDraftDrawer()
        return true
    }

    fun navigate(route: AppRoute) {
        val acc = session.value.account
        val adminOnly = route in setOf(AppRoute.CONFIG, AppRoute.ROUTER, AppRoute.LOGS)
        if (adminOnly && (acc == null || !Rbac.isAdmin(acc))) return
        if (route == AppRoute.SETTINGS && (acc == null || !Rbac.canAccessSettings(acc))) return
        _activeRoute.value = route
        loadRouteData(route, forceRefresh = false)
    }

    fun loadRouteData(route: AppRoute, forceRefresh: Boolean) {
        when (route) {
            AppRoute.OVERVIEW -> loadOverview(forceRefresh)
            AppRoute.DEVICES -> loadDevices(forceRefresh)
            AppRoute.CONFIG -> loadConfig(forceRefresh)
            AppRoute.ROUTER -> loadRouter(forceRefresh)
            AppRoute.LOGS -> loadLogs(forceRefresh = true, resetOffset = true)
            AppRoute.SETTINGS -> loadSettings(forceRefresh)
            AppRoute.ACCOUNT -> Unit
        }
    }

    fun setThemeMode(mode: ThemeMode) {
        viewModelScope.launch { repo.setThemeMode(mode) }
    }

    // ---- Onboarding & Auth ----

    fun connectServer(rawUrl: String) {
        viewModelScope.launch {
            _onboardingLoading.value = true
            _onboardingError.value = null
            val res = repo.probeAndSaveServerUrl(rawUrl, BuildConfig.ALLOW_CLEARTEXT_LOCAL)
            _onboardingLoading.value = false
            res.onFailure { err ->
                _onboardingError.value = err.message ?: "Unable to reach Server Instance."
            }
        }
    }

    fun setOnboardingError(message: String?) {
        _onboardingError.value = message
    }

    fun startGoogleSignIn(onUrlReady: (String) -> Unit) {
        viewModelScope.launch {
            _onboardingError.value = null
            val url = repo.startMobilePkceLogin()
            if (url != null) {
                onUrlReady(url)
            } else {
                _onboardingError.value = "No Server Instance configured."
            }
        }
    }

    fun handleAuthCallback(code: String?, state: String?) {
        viewModelScope.launch {
            isHandlingAuthCallback = true
            _onboardingLoading.value = true
            _onboardingError.value = null
            try {
                val res = repo.completeMobilePkceCallback(code, state)
                _onboardingLoading.value = false
                res.onSuccess {
                    _activeRoute.value = AppRoute.OVERVIEW
                    loadOverview(forceRefresh = true)
                }.onFailure { err ->
                    _onboardingError.value = err.message ?: "Sign-in failed. Please try again."
                }
            } finally {
                isHandlingAuthCallback = false
                if (deferredAutoUpdatePrompt) {
                    deferredAutoUpdatePrompt = false
                    val pending = _appUpdate.value.availableUpdate
                    if (pending != null && pending.tagName != sessionDismissedUpdateTag) {
                        _appUpdate.update { it.copy(promptVisible = true) }
                    }
                }
            }
        }
    }

    fun signOutLocal() {
        viewModelScope.launch {
            repo.signOutLocal()
            resetScreenStates()
        }
    }

    fun signOutAllDevices() {
        viewModelScope.launch {
            repo.signOutAllDevices()
            resetScreenStates()
        }
    }

    fun changeServer() {
        viewModelScope.launch {
            repo.changeServer()
            _onboardingError.value = null
            resetScreenStates()
        }
    }

    private fun resetScreenStates() {
        clearLocalDraftState()
        baseState = LocalDraftBaseState()
        versionDetailCache.clear()
        previousPublishedConfig = null
        _activeRoute.value = AppRoute.OVERVIEW
        _overview.value = OverviewUiState()
        _devices.value = DevicesUiState()
        _config.value = ConfigUiState()
        _router.value = RouterUiState()
        _logs.value = LogsUiState()
        _settings.value = SettingsUiState()
        _draftDrawer.value = DraftDrawerState()
        _effectiveDraftState.value = DraftStateSummary()
        _hasAnyLocalEdits.value = false
    }

    // ---- Local Draft Bar (Undo / Redo / Discard / Publish / Draft History) ----

    fun openDraftDrawer() {
        _draftDrawer.update { it.copy(open = true, actions = currentMergedState().draftActions, loading = false, error = null) }
    }

    fun closeDraftDrawer() {
        _draftDrawer.update { it.copy(open = false) }
    }

    fun discardDraft() {
        if (draftHistory.isEmpty()) return
        clearLocalDraftState()
        closeDraftDrawer()
        recomputeMergedViews(recomputeDiff = true)
        _snackbar.tryEmit("Discarded local unpublished changes")
    }

    fun discardAndRefresh(route: AppRoute) {
        clearLocalDraftState()
        recomputeMergedViews(recomputeDiff = true)
        loadRouteData(route, forceRefresh = true)
    }

    fun undoDraft() {
        if (_busyAction.value != null || draftCursor <= 0) return
        val target = draftHistory[draftCursor - 1]
        draftCursor -= 1
        recomputeMergedViews(recomputeDiff = true)
        _snackbar.tryEmit("Undid: ${target.summary}")
    }

    fun redoDraft() {
        if (_busyAction.value != null || draftCursor >= draftHistory.size) return
        val target = draftHistory[draftCursor]
        draftCursor += 1
        recomputeMergedViews(recomputeDiff = true)
        _snackbar.tryEmit("Redid: ${target.summary}")
    }

    fun publishDraft() {
        if (_busyAction.value != null) return
        val ops = LocalDraftEngine.normalizePublishOps(currentMergedState().activeOps)
        if (ops.isEmpty()) {
            _snackbar.tryEmit("No changes to publish")
            return
        }
        val versionBeforePublish = baseState.latestPublishedVersion
        viewModelScope.launch {
            _busyAction.value = "publish"
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.publishDraft(url, tok, ops) }
            }.onSuccess { res ->
                clearLocalDraftState()
                baseState.published?.takeIf { it.version < res.published.version }?.let { prev ->
                    val prevConfig = PublishedConfig(
                        version = prev.version,
                        hash = prev.hash,
                        publishedByName = prev.publishedByName,
                        restorable = prev.restorable,
                        restoredFromVersion = prev.restoredFromVersion,
                        createdAt = prev.createdAt,
                        firewallText = prev.firewallText,
                        ethersText = prev.ethersText,
                    )
                    versionDetailCache[prevConfig.version] = prevConfig
                    previousPublishedConfig = prevConfig
                }
                baseState = baseState.copy(
                    latestPublishedVersion = res.published.version,
                    latestPublishedHash = res.published.hash,
                    serverAllowAllMode = res.draftState.allowAllMode,
                    serverAllowAllUntil = res.draftState.allowAllUntil,
                    serverAllowAllSetByRole = res.draftState.allowAllSetByRole,
                    settings = baseState.settings?.copy(
                        allowAllMode = res.draftState.allowAllMode,
                        allowAllUntil = res.draftState.allowAllUntil,
                        allowAllSetByRole = res.draftState.allowAllSetByRole,
                    ),
                    published = ConfigPublishedPayload(
                        version = res.published.version,
                        hash = res.published.hash,
                        firewallText = res.published.firewallText,
                        ethersText = res.published.ethersText,
                        createdAt = res.published.createdAt,
                        publishedByName = res.published.publishedByName,
                        restorable = res.published.restorable,
                        restoredFromVersion = res.published.restoredFromVersion,
                    ),
                )
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                recomputeMergedViews(recomputeDiff = true)
                _snackbar.tryEmit("Published v${res.published.version}")
                loadRouteData(_activeRoute.value, forceRefresh = true)
            }.onFailure { err ->
                val shouldProbeServer = err is ApiException && (err.status == 0 || err.status == 409 || err.status >= 500)
                if (shouldProbeServer) {
                    val devicesRes = runCatching {
                        repo.withAuthedApi { url, tok -> repo.api.getDevicesWithGroups(url, tok) }
                    }.getOrNull()
                    if (devicesRes != null && devicesRes.draftState.latestPublishedVersion > versionBeforePublish) {
                        repo.invalidateAllEntityCaches()
                        repo.writeCache(SwrCacheStore.Keys.DEVICES, DevicesResponse.serializer(), devicesRes)
                        repo.updateDraftState(devicesRes.draftState)
                        ingestDevicesBase(devicesRes, notifyReconciled = false)
                        if (draftHistory.isEmpty()) {
                            _snackbar.tryEmit("Published v${devicesRes.draftState.latestPublishedVersion}")
                            loadRouteData(_activeRoute.value, forceRefresh = true)
                            _busyAction.value = null
                            return@launch
                        }
                    }
                }
                _snackbar.tryEmit(err.message ?: "Unable to publish")
            }
            _busyAction.value = null
        }
    }

    // ---- Overview ----

    fun loadOverview(forceRefresh: Boolean) {
        viewModelScope.launch {
            val cached = repo.readCache(
                SwrCacheStore.Keys.DASHBOARD,
                DashboardResponse.serializer(),
                SwrCacheStore.TtlMs.DASHBOARD,
            )
            if (cached != null) {
                ingestDashboardBase(cached.data)
                if (!forceRefresh && cached.isFresh) return@launch
            }
            _overview.update {
                it.copy(
                    loading = cached == null && it.data == null,
                    refreshing = cached != null || it.data != null,
                    error = null,
                )
            }
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.getDashboard(url, tok) }
            }.onSuccess { res ->
                val prevVersion = baseState.latestPublishedVersion
                repo.writeCache(SwrCacheStore.Keys.DASHBOARD, DashboardResponse.serializer(), res)
                repo.updateDraftState(res.draftState)
                ingestDashboardBase(res)
                if (draftHistory.isNotEmpty() && res.draftState.latestPublishedVersion > prevVersion) {
                    val devRes = runCatching {
                        repo.withAuthedApi { url, tok -> repo.api.getDevicesWithGroups(url, tok) }
                    }.getOrNull()
                    if (devRes != null) {
                        repo.writeCache(SwrCacheStore.Keys.DEVICES, DevicesResponse.serializer(), devRes)
                        repo.updateDraftState(devRes.draftState)
                        ingestDevicesBase(devRes)
                    }
                }
            }.onFailure { err ->
                _overview.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load overview.")
                }
            }
        }
    }

    private fun ingestDashboardBase(res: DashboardResponse) {
        baseState = baseState.copy(
            dashboard = res,
            groups = if (baseState.devicesLoaded) baseState.groups else res.groups,
            latestPublishedVersion = res.draftState.latestPublishedVersion,
            latestPublishedHash = res.draftState.latestPublishedHash,
            routerAppliedVersion = res.draftState.routerAppliedVersion,
            routerOnline = res.draftState.routerOnline,
            serverAllowAllMode = if (baseState.settings != null) baseState.serverAllowAllMode else res.draftState.allowAllMode,
            serverAllowAllUntil = if (baseState.settings != null) baseState.serverAllowAllUntil else res.draftState.allowAllUntil,
            serverAllowAllSetByRole = if (baseState.settings != null) baseState.serverAllowAllSetByRole else res.draftState.allowAllSetByRole,
        )
        recomputeMergedViews(recomputeDiff = false)
    }

    fun toggleGroupFromOverview(group: Group, enabled: Boolean) {
        stageDraftAction(
            summary = "${if (enabled) "Enabled" else "Disabled"} group ${group.name}",
            ops = listOf(ClientPublishOp.GroupUpdate(id = group.id, enabled = enabled)),
        )
        _snackbar.tryEmit("${group.name} ${if (enabled) "enabled" else "paused"} locally")
    }

    // ---- Devices & Groups ----

    fun loadDevices(forceRefresh: Boolean) {
        viewModelScope.launch {
            val cached = repo.readCache(
                SwrCacheStore.Keys.DEVICES,
                DevicesResponse.serializer(),
                SwrCacheStore.TtlMs.ENTITIES,
            )
            if (cached != null) {
                ingestDevicesBase(cached.data)
                if (!forceRefresh && cached.isFresh) return@launch
            }
            _devices.update {
                it.copy(
                    loading = cached == null && !baseState.devicesLoaded,
                    refreshing = cached != null || baseState.devicesLoaded,
                    error = null,
                )
            }
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.getDevicesWithGroups(url, tok) }
            }.onSuccess { res ->
                repo.writeCache(SwrCacheStore.Keys.DEVICES, DevicesResponse.serializer(), res)
                repo.updateDraftState(res.draftState)
                ingestDevicesBase(res)
            }.onFailure { err ->
                _devices.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load devices.")
                }
            }
        }
    }

    private fun ingestDevicesBase(res: DevicesResponse, notifyReconciled: Boolean = true) {
        val prevVersion = baseState.latestPublishedVersion
        baseState = baseState.copy(
            devices = res.devices,
            groups = res.groups ?: baseState.groups,
            devicesLoaded = true,
            latestPublishedVersion = res.draftState.latestPublishedVersion,
            latestPublishedHash = res.draftState.latestPublishedHash,
            routerAppliedVersion = res.draftState.routerAppliedVersion,
            routerOnline = res.draftState.routerOnline,
            serverAllowAllMode = if (baseState.settings != null) baseState.serverAllowAllMode else res.draftState.allowAllMode,
            serverAllowAllUntil = if (baseState.settings != null) baseState.serverAllowAllUntil else res.draftState.allowAllUntil,
            serverAllowAllSetByRole = if (baseState.settings != null) baseState.serverAllowAllSetByRole else res.draftState.allowAllSetByRole,
        )
        val reconciled = reconcileAppliedDraftIfServerAdvanced(prevVersion)
        recomputeMergedViews(recomputeDiff = true)
        if (reconciled && notifyReconciled) {
            _snackbar.tryEmit("Synced with published v${baseState.latestPublishedVersion}")
        }
    }

    fun setDeviceSearch(query: String) = _devices.update { it.copy(searchQuery = query) }
    fun setDeviceGroupFilter(groupFilter: String) = _devices.update { it.copy(selectedGroupFilter = groupFilter) }
    fun setDeviceStatusFilter(statusFilter: String) = _devices.update { it.copy(statusFilter = statusFilter) }

    fun toggleDevice(device: Device, enabled: Boolean) {
        stageDraftAction(
            summary = "${if (enabled) "Allowed" else "Blocked"} ${device.name}",
            ops = listOf(ClientPublishOp.DeviceUpdate(id = device.id, enabled = enabled)),
        )
        _snackbar.tryEmit("${device.name} ${if (enabled) "allowed" else "blocked"} locally")
    }

    suspend fun checkDuplicate(mac: String?, name: String?, excludeId: String?): DuplicateCheckResponse? {
        val acc = session.value.account ?: return null
        val admin = Rbac.isAdmin(acc)
        val localDevices = currentMergedState().devices
        val normMac = mac?.let { Validators.normalizeMac(it) }
        val cleanName = name?.let { Validators.sanitizeEthersName(it) }?.ifEmpty { null }

        val macMatch = normMac?.let { m -> localDevices.firstOrNull { it.mac == m && it.id != excludeId } }
        val nameMatch = cleanName?.let { n ->
            localDevices.firstOrNull { it.name.equals(n, ignoreCase = true) && it.id != excludeId }
        }

        val localMacStatus = if (macMatch != null) {
            DuplicateFieldStatus(
                exists = true,
                hidden = false,
                message = "Already used by ${macMatch.name}${macMatch.groupName?.let { " in $it" } ?: ""}",
                deviceId = macMatch.id,
                deviceName = macMatch.name,
                groupName = macMatch.groupName,
            )
        } else {
            DuplicateFieldStatus(exists = false, message = if (normMac != null) "MAC available" else "")
        }

        val localNameStatus = if (nameMatch != null) {
            DuplicateFieldStatus(
                exists = true,
                hidden = false,
                message = "Already used by ${nameMatch.name}${nameMatch.groupName?.let { " in $it" } ?: ""}",
                deviceId = nameMatch.id,
                deviceName = nameMatch.name,
                groupName = nameMatch.groupName,
            )
        } else {
            DuplicateFieldStatus(exists = false, message = if (cleanName != null) "Name available" else "")
        }

        val macResolved = admin || normMac == null || localMacStatus.exists
        val nameResolved = admin || cleanName == null || localNameStatus.exists
        if (macResolved && nameResolved) {
            return DuplicateCheckResponse(mac = localMacStatus, name = localNameStatus)
        }

        val serverRes = runCatching {
            repo.withAuthedApi { url, tok ->
                repo.api.checkDuplicate(url, tok, normMac, cleanName, excludeId)
            }
        }.getOrNull()

        return DuplicateCheckResponse(
            mac = if (serverRes?.mac?.hidden == true) serverRes.mac else localMacStatus,
            name = if (serverRes?.name?.hidden == true) serverRes.name else localNameStatus,
        )
    }

    suspend fun saveDevice(
        editingId: String?,
        mac: String,
        name: String,
        enabled: Boolean,
        groupId: String?,
    ): Result<Device> {
        val merged = currentMergedState()
        val macDup = merged.devices.firstOrNull { it.mac == mac && it.id != editingId }
        if (macDup != null) {
            return Result.failure(IllegalArgumentException("MAC $mac is already assigned to ${macDup.name}"))
        }
        val nameDup = merged.devices.firstOrNull { it.name.equals(name, ignoreCase = true) && it.id != editingId }
        if (nameDup != null) {
            return Result.failure(IllegalArgumentException("Device name $name is already in use"))
        }

        val targetId = editingId ?: LocalDraftEngine.newLocalId("local_dev")
        if (editingId == null) {
            stageDraftAction(
                summary = "Added device $name ($mac)",
                ops = listOf(
                    ClientPublishOp.DeviceCreate(
                        clientId = targetId,
                        mac = mac,
                        name = name,
                        enabled = enabled,
                        groupId = groupId,
                    )
                ),
            )
            _snackbar.tryEmit("Added $name locally")
        } else {
            stageDraftAction(
                summary = "Updated device $name",
                ops = listOf(
                    ClientPublishOp.DeviceUpdate(
                        id = editingId,
                        mac = mac,
                        name = name,
                        enabled = enabled,
                        updateGroup = true,
                        groupId = groupId,
                    )
                ),
            )
            _snackbar.tryEmit("Updated $name locally")
        }

        val updated = currentMergedState().devices.firstOrNull { it.id == targetId }
            ?: Device(id = targetId, mac = mac, name = name, enabled = enabled, groupId = groupId)
        return Result.success(updated)
    }

    fun deleteDevice(device: Device) {
        stageDraftAction(
            summary = "Removed device ${device.name}",
            ops = listOf(ClientPublishOp.DeviceDelete(device.id)),
        )
        _snackbar.tryEmit("Deleted ${device.name} locally")
    }

    suspend fun validateBulkImport(text: String): Result<BulkImportResponse> = runCatching {
        val acc = session.value.account ?: throw IllegalStateException("Not signed in")
        val admin = Rbac.isAdmin(acc)
        val parsedRows = Validators.parseBulkImportLines(text)
        val localDevices = currentMergedState().devices
        val macMap = localDevices.associateBy { it.mac }
        val nameMap = localDevices.associateBy { it.name.lowercase() }

        var hiddenMacs = emptyMap<String, DuplicateFieldStatus>()
        var hiddenNames = emptyMap<String, DuplicateFieldStatus>()
        if (!admin) {
            val candMacs = parsedRows.filter { it.error == null && it.mac != null && !macMap.containsKey(it.mac) }.mapNotNull { it.mac }
            val candNames = parsedRows.filter { it.error == null && it.name.isNotBlank() && !nameMap.containsKey(it.name.lowercase()) }.map { it.name }
            if (candMacs.isNotEmpty() || candNames.isNotEmpty()) {
                val res = repo.withAuthedApi { url, tok ->
                    repo.api.checkDuplicate(url, tok, macs = candMacs, names = candNames)
                }
                hiddenMacs = res.existingMacs
                hiddenNames = res.existingNames
            }
        }

        val report = parsedRows.map { row ->
            if (row.error != null) {
                BulkImportParsedLine(
                    lineNumber = row.lineNumber,
                    raw = row.raw,
                    mac = row.mac,
                    name = row.name,
                    status = if (row.duplicateInBatch) "duplicate_in_batch" else "invalid",
                    reason = row.error,
                )
            } else {
                val localMac = row.mac?.let { macMap[it] }
                val hiddenMac = row.mac?.let { hiddenMacs[it] }?.takeIf { it.hidden }
                val localName = nameMap[row.name.lowercase()]
                val hiddenName = hiddenNames[row.name.lowercase()]?.takeIf { it.hidden }

                when {
                    localMac != null -> BulkImportParsedLine(
                        lineNumber = row.lineNumber,
                        raw = row.raw,
                        mac = row.mac,
                        name = row.name,
                        status = "duplicate_in_db",
                        reason = "MAC already used by ${localMac.name}",
                    )
                    hiddenMac != null -> BulkImportParsedLine(
                        lineNumber = row.lineNumber,
                        raw = row.raw,
                        mac = row.mac,
                        name = row.name,
                        status = "duplicate_in_db",
                        reason = "MAC ${hiddenMac.message}",
                    )
                    localName != null -> BulkImportParsedLine(
                        lineNumber = row.lineNumber,
                        raw = row.raw,
                        mac = row.mac,
                        name = row.name,
                        status = "duplicate_in_db",
                        reason = "Name already used by ${localName.name}",
                    )
                    hiddenName != null -> BulkImportParsedLine(
                        lineNumber = row.lineNumber,
                        raw = row.raw,
                        mac = row.mac,
                        name = row.name,
                        status = "duplicate_in_db",
                        reason = "Name ${hiddenName.message}",
                    )
                    else -> BulkImportParsedLine(
                        lineNumber = row.lineNumber,
                        raw = row.raw,
                        mac = row.mac,
                        name = row.name,
                        status = "valid",
                    )
                }
            }
        }
        val validCount = report.count { it.status == "valid" }
        BulkImportResponse(
            importedCount = 0,
            skippedCount = report.size - validCount,
            report = report,
            draftState = _effectiveDraftState.value,
        )
    }

    suspend fun runBulkImport(
        text: String,
        groupId: String?,
        enabled: Boolean,
        dryRun: Boolean,
    ): Result<BulkImportResponse> {
        val checked = validateBulkImport(text).getOrElse { return Result.failure(it) }
        if (dryRun) return Result.success(checked)
        val validRows = checked.report.filter { it.status == "valid" && !it.mac.isNullOrBlank() }
        if (validRows.isEmpty()) {
            return Result.failure(IllegalArgumentException("No valid unique devices to import."))
        }
        val ops = validRows.map { row ->
            ClientPublishOp.DeviceCreate(
                clientId = LocalDraftEngine.newLocalId("local_dev"),
                mac = row.mac!!,
                name = row.name,
                enabled = enabled,
                groupId = groupId,
            )
        }
        stageDraftAction(
            summary = "Bulk imported ${validRows.size} device${if (validRows.size == 1) "" else "s"}",
            ops = ops,
        )
        _snackbar.tryEmit("Staged ${validRows.size} device${if (validRows.size == 1) "" else "s"} locally")
        return Result.success(checked.copy(importedCount = validRows.size, draftState = _effectiveDraftState.value))
    }

    suspend fun saveGroup(
        editingId: String?,
        name: String,
        description: String,
        enabled: Boolean,
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
        weekdays: List<String>,
    ): Result<Group> {
        if (name.isBlank()) {
            return Result.failure(IllegalArgumentException("Group name is required"))
        }
        val merged = currentMergedState()
        val dup = merged.groups.firstOrNull { it.id != editingId && it.name.equals(name, ignoreCase = true) }
        if (dup != null) {
            return Result.failure(IllegalArgumentException("Group \"$name\" already exists"))
        }

        val targetId = editingId ?: LocalDraftEngine.newLocalId("local_grp")
        if (editingId == null) {
            stageDraftAction(
                summary = "Created group $name",
                ops = listOf(
                    ClientPublishOp.GroupCreate(
                        clientId = targetId,
                        name = name,
                        description = description,
                        enabled = enabled,
                        startDate = startDate,
                        stopDate = stopDate,
                        startTime = startTime,
                        stopTime = stopTime,
                        weekdays = weekdays,
                    )
                ),
            )
            _snackbar.tryEmit("Created group $name locally")
        } else {
            stageDraftAction(
                summary = "Updated group $name",
                ops = listOf(
                    ClientPublishOp.GroupUpdate(
                        id = editingId,
                        name = name,
                        description = description,
                        enabled = enabled,
                        includeSchedule = true,
                        startDate = startDate,
                        stopDate = stopDate,
                        startTime = startTime,
                        stopTime = stopTime,
                        weekdays = weekdays,
                    )
                ),
            )
            _snackbar.tryEmit("Updated group $name locally")
        }

        val saved = currentMergedState().groups.firstOrNull { it.id == targetId }
            ?: Group(id = targetId, name = name, description = description, enabled = enabled)
        return Result.success(saved)
    }

    fun deleteGroup(group: Group) {
        stageDraftAction(
            summary = "Deleted group ${group.name}",
            ops = listOf(ClientPublishOp.GroupDelete(group.id)),
        )
        _snackbar.tryEmit("Deleted group ${group.name} locally")
    }

    // ---- Config Preview, Diff & Version History (ADMIN) ----

    fun loadConfig(forceRefresh: Boolean) {
        viewModelScope.launch {
            val cachedPreview = repo.readCache(
                SwrCacheStore.Keys.CONFIG_PREVIEW,
                ConfigPreviewResponse.serializer(),
                SwrCacheStore.TtlMs.PREVIEW,
            )
            val cachedVersions = repo.readCache(
                SwrCacheStore.Keys.CONFIG_VERSIONS,
                ConfigVersionsResponse.serializer(),
                SwrCacheStore.TtlMs.VERSIONS,
            )
            val cachedDevices = repo.readCache(
                SwrCacheStore.Keys.DEVICES,
                DevicesResponse.serializer(),
                SwrCacheStore.TtlMs.ENTITIES,
            )
            val cachedSettings = repo.readCache(
                SwrCacheStore.Keys.SETTINGS,
                AdminSettingsResponse.serializer(),
                SwrCacheStore.TtlMs.ENTITIES,
            )

            if (cachedPreview != null && cachedDevices != null && cachedSettings != null) {
                val cachedPrevMeta = cachedPreview.data.published?.let { pub ->
                    cachedVersions?.data?.versions
                        ?.filter { it.version < pub.version }
                        ?.maxByOrNull { it.version }
                }
                previousPublishedConfig = cachedPrevMeta?.let { readCachedConfigVersion(it.version) }
                ingestConfigBase(cachedPreview.data, cachedVersions?.data?.versions, cachedDevices.data, cachedSettings.data)
                if (!forceRefresh && cachedPreview.isFresh) return@launch
            }

            _config.update {
                it.copy(
                    loading = (cachedPreview == null || baseState.settings == null) && it.preview == null,
                    refreshing = it.preview != null,
                    error = null,
                )
            }
            runCatching {
                val preview = repo.withAuthedApi { url, tok -> repo.api.getConfigPreview(url, tok) }
                val versions = repo.withAuthedApi { url, tok -> repo.api.getConfigVersions(url, tok) }
                val versionChanged = (preview.published?.version ?: 0) != baseState.latestPublishedVersion
                val devicesRes = if (forceRefresh || !baseState.devicesLoaded || versionChanged) {
                    repo.withAuthedApi { url, tok -> repo.api.getDevicesWithGroups(url, tok) }
                } else null
                val settingsRes = if (forceRefresh || baseState.settings == null || versionChanged) {
                    repo.withAuthedApi { url, tok -> repo.api.getAdminSettings(url, tok) }
                } else null
                listOf(preview, versions, devicesRes, settingsRes)
            }.onSuccess { results ->
                val preview = results[0] as ConfigPreviewResponse
                val versions = results[1] as ConfigVersionsResponse
                val devicesRes = results[2] as DevicesResponse?
                val settingsRes = results[3] as AdminSettingsResponse?

                repo.writeCache(SwrCacheStore.Keys.CONFIG_PREVIEW, ConfigPreviewResponse.serializer(), preview)
                repo.writeCache(SwrCacheStore.Keys.CONFIG_VERSIONS, ConfigVersionsResponse.serializer(), versions)
                devicesRes?.let { repo.writeCache(SwrCacheStore.Keys.DEVICES, DevicesResponse.serializer(), it) }
                settingsRes?.let { repo.writeCache(SwrCacheStore.Keys.SETTINGS, AdminSettingsResponse.serializer(), it) }
                preview.draftState?.let { repo.updateDraftState(it) }

                val prevMeta = preview.published?.let { pub ->
                    versions.versions
                        .filter { it.version < pub.version }
                        .maxByOrNull { it.version }
                }
                previousPublishedConfig = if (prevMeta != null) {
                    runCatching { fetchOrReadConfigVersion(prevMeta.version) }.getOrNull()
                } else {
                    null
                }

                ingestConfigBase(preview, versions.versions, devicesRes, settingsRes)
            }.onFailure { err ->
                _config.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load config preview.")
                }
            }
        }
    }

    private fun ingestConfigBase(
        preview: ConfigPreviewResponse,
        versions: List<PublishedConfigMeta>?,
        devicesRes: DevicesResponse?,
        settingsRes: AdminSettingsResponse?,
    ) {
        val prevVersion = baseState.latestPublishedVersion
        baseState = baseState.copy(
            published = preview.published,
            devices = devicesRes?.devices ?: baseState.devices,
            groups = devicesRes?.groups ?: baseState.groups,
            devicesLoaded = baseState.devicesLoaded || devicesRes != null,
            settings = settingsRes?.settings ?: baseState.settings,
            serverAllowAllMode = settingsRes?.settings?.allowAllMode ?: baseState.serverAllowAllMode,
            serverAllowAllUntil = settingsRes?.settings?.allowAllUntil ?: baseState.serverAllowAllUntil,
            serverAllowAllSetByRole = settingsRes?.settings?.allowAllSetByRole ?: baseState.serverAllowAllSetByRole,
            latestPublishedVersion = preview.published?.version ?: baseState.latestPublishedVersion,
            latestPublishedHash = preview.published?.hash ?: baseState.latestPublishedHash,
        )
        if (versions != null) {
            _config.update { it.copy(versions = versions) }
        }
        val reconciled = reconcileAppliedDraftIfServerAdvanced(prevVersion)
        recomputeMergedViews(recomputeDiff = true)
        if (reconciled) {
            _snackbar.tryEmit("Synced with published v${baseState.latestPublishedVersion}")
        }
    }

    private suspend fun readCachedConfigVersion(version: Int): PublishedConfig? {
        versionDetailCache[version]?.let { return it }
        val cached = repo.readCache(
            SwrCacheStore.Keys.configVersion(version),
            PublishedConfig.serializer(),
            SwrCacheStore.TtlMs.MAX_STALE,
        )?.data
        if (cached != null) {
            versionDetailCache[version] = cached
        }
        return cached
    }

    private suspend fun fetchOrReadConfigVersion(version: Int): PublishedConfig {
        readCachedConfigVersion(version)?.let { return it }
        val res = repo.withAuthedApi { url, tok -> repo.api.getConfigVersion(url, tok, version) }
        versionDetailCache[version] = res.version
        repo.writeCache(
            SwrCacheStore.Keys.configVersion(version),
            PublishedConfig.serializer(),
            res.version,
        )
        return res.version
    }

    fun inspectVersion(version: Int) {
        viewModelScope.launch {
            runCatching {
                fetchOrReadConfigVersion(version)
            }.onSuccess { detail ->
                _config.update { it.copy(selectedVersionDetail = detail) }
            }.onFailure { err ->
                _snackbar.tryEmit(err.message ?: "Unable to load v$version")
            }
        }
    }

    fun clearInspectedVersion() {
        _config.update { it.copy(selectedVersionDetail = null) }
    }

    fun applyConfigVersion(version: Int) {
        if (_busyAction.value != null) return
        viewModelScope.launch {
            _busyAction.value = "apply"
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.applyConfigVersion(url, tok, version) }
            }.onSuccess { res ->
                draftHistory.clear()
                draftCursor = 0
                baseState.published?.takeIf { it.version < res.published.version }?.let { prev ->
                    val prevConfig = PublishedConfig(
                        version = prev.version,
                        hash = prev.hash,
                        publishedByName = prev.publishedByName,
                        restorable = prev.restorable,
                        restoredFromVersion = prev.restoredFromVersion,
                        createdAt = prev.createdAt,
                        firewallText = prev.firewallText,
                        ethersText = prev.ethersText,
                    )
                    versionDetailCache[prevConfig.version] = prevConfig
                    previousPublishedConfig = prevConfig
                }
                baseState = baseState.copy(
                    devicesLoaded = false,
                    settings = null,
                    serverAllowAllMode = res.draftState.allowAllMode,
                    serverAllowAllUntil = res.draftState.allowAllUntil,
                    serverAllowAllSetByRole = res.draftState.allowAllSetByRole,
                    latestPublishedVersion = res.published.version,
                    latestPublishedHash = res.published.hash,
                )
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _config.update { it.copy(selectedVersionDetail = null) }
                recomputeMergedViews(recomputeDiff = true)
                _snackbar.tryEmit("Applied v${res.restoredFromVersion} as v${res.published.version}")
                loadConfig(forceRefresh = true)
            }.onFailure { err ->
                _snackbar.tryEmit(err.message ?: "Unable to apply v$version")
            }
            _busyAction.value = null
        }
    }

    // ---- Router Telemetry & Sync Logs (ADMIN) ----

    fun loadRouter(forceRefresh: Boolean) {
        viewModelScope.launch {
            val cached = repo.readCache(
                SwrCacheStore.Keys.ROUTER,
                AdminRouterResponse.serializer(),
                SwrCacheStore.TtlMs.TELEMETRY,
            )
            if (cached != null) {
                _router.update { it.copy(data = cached.data, loading = false, error = null) }
                if (!forceRefresh && cached.isFresh) return@launch
            }
            _router.update { it.copy(loading = cached == null, refreshing = cached != null, error = null) }
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.getAdminRouter(url, tok, limit = 25, offset = 0) }
            }.onSuccess { res ->
                repo.writeCache(SwrCacheStore.Keys.ROUTER, AdminRouterResponse.serializer(), res)
                _router.value = RouterUiState(data = res)
            }.onFailure { err ->
                _router.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load router status.")
                }
            }
        }
    }

    fun simulateRouterSync() {
        viewModelScope.launch {
            _router.update { it.copy(simulating = true) }
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.simulateRouterSync(url, tok, limit = 25) }
            }.onSuccess { res ->
                repo.writeCache(SwrCacheStore.Keys.ROUTER, AdminRouterResponse.serializer(), res)
                res.draftState?.let { repo.updateDraftState(it) }
                repo.invalidateCaches(SwrCacheStore.Keys.DASHBOARD)
                _router.value = RouterUiState(data = res)
                _snackbar.tryEmit("Simulated router sync recorded")
            }.onFailure { err ->
                _router.update { it.copy(simulating = false) }
                _snackbar.tryEmit(err.message ?: "Failed to simulate sync.")
            }
        }
    }

    // ---- Audit Logs (ADMIN) ----

    fun loadLogs(
        forceRefresh: Boolean = true,
        resetOffset: Boolean = false,
        targetType: String = _logs.value.targetType,
        searchQuery: String = _logs.value.searchQuery,
    ) {
        val nextOffset = if (resetOffset) 0 else _logs.value.offset
        _logs.update {
            it.copy(
                targetType = targetType,
                searchQuery = searchQuery,
                offset = nextOffset,
                loading = nextOffset == 0 && it.items.isEmpty(),
                refreshing = forceRefresh && it.items.isNotEmpty(),
                error = null,
            )
        }
        viewModelScope.launch {
            runCatching {
                repo.withAuthedApi { url, tok ->
                    repo.api.getAdminLogs(
                        url,
                        tok,
                        limit = 25,
                        offset = nextOffset,
                        targetType = targetType,
                        search = searchQuery,
                    )
                }
            }.onSuccess { res ->
                _logs.update { st ->
                    val merged = if (nextOffset == 0) res.items else st.items + res.items
                    st.copy(
                        loading = false,
                        refreshing = false,
                        items = merged,
                        total = res.total,
                        error = null,
                    )
                }
            }.onFailure { err ->
                _logs.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load audit logs.")
                }
            }
        }
    }

    fun loadMoreLogs() {
        val st = _logs.value
        if (st.loading || st.refreshing || st.items.size >= st.total) return
        _logs.update { it.copy(offset = st.items.size) }
        loadLogs(forceRefresh = false, resetOffset = false)
    }

    // ---- Settings & Accounts (ADMIN + MANAGE MANAGER/MEMBER) ----

    fun loadSettings(forceRefresh: Boolean) {
        val acc = session.value.account ?: return
        if (!Rbac.canAccessSettings(acc)) return

        viewModelScope.launch {
            if (!Rbac.isAdmin(acc)) {
                val cachedAccess = repo.readCache(
                    SwrCacheStore.Keys.ACCESS_CONTROL,
                    AccessControlSettingsResponse.serializer(),
                    SwrCacheStore.TtlMs.ENTITIES,
                )
                if (cachedAccess != null) {
                    ingestAccessControlBase(cachedAccess.data)
                    if (!forceRefresh && cachedAccess.isFresh) return@launch
                }
                _settings.update {
                    it.copy(
                        loading = (cachedAccess == null && !baseState.serverAllowAllMode && baseState.serverAllowAllUntil == null),
                        refreshing = cachedAccess != null,
                        error = null,
                    )
                }
                runCatching {
                    repo.withAuthedApi { url, tok -> repo.api.getAccessControlSettings(url, tok) }
                }.onSuccess { res ->
                    repo.writeCache(SwrCacheStore.Keys.ACCESS_CONTROL, AccessControlSettingsResponse.serializer(), res)
                    repo.updateDraftState(res.draftState)
                    ingestAccessControlBase(res)
                }.onFailure { err ->
                    _settings.update {
                        it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load settings.")
                    }
                }
                return@launch
            }

            val cachedSettings = repo.readCache(
                SwrCacheStore.Keys.SETTINGS,
                AdminSettingsResponse.serializer(),
                SwrCacheStore.TtlMs.ENTITIES,
            )
            val cachedAccounts = repo.readCache(
                SwrCacheStore.Keys.ACCOUNTS,
                AdminAccountsResponse.serializer(),
                SwrCacheStore.TtlMs.ENTITIES,
            )
            if (cachedSettings != null && cachedAccounts != null) {
                ingestSettingsBase(cachedSettings.data, cachedAccounts.data)
                if (!forceRefresh && cachedSettings.isFresh && cachedAccounts.isFresh) return@launch
            }
            _settings.update {
                it.copy(
                    loading = (cachedSettings == null && baseState.settings == null),
                    refreshing = cachedSettings != null || baseState.settings != null,
                    error = null,
                )
            }
            runCatching {
                val s = repo.withAuthedApi { url, tok -> repo.api.getAdminSettings(url, tok) }
                val a = repo.withAuthedApi { url, tok -> repo.api.getAdminAccounts(url, tok) }
                s to a
            }.onSuccess { (s, a) ->
                repo.writeCache(SwrCacheStore.Keys.SETTINGS, AdminSettingsResponse.serializer(), s)
                repo.writeCache(SwrCacheStore.Keys.ACCOUNTS, AdminAccountsResponse.serializer(), a)
                repo.updateDraftState(s.draftState)
                ingestSettingsBase(s, a)
            }.onFailure { err ->
                _settings.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load settings.")
                }
            }
        }
    }

    private fun ingestAccessControlBase(res: AccessControlSettingsResponse) {
        baseState = baseState.copy(
            serverAllowAllMode = res.accessControl.allowAllMode,
            serverAllowAllUntil = res.accessControl.allowAllUntil,
            serverAllowAllSetByRole = res.accessControl.allowAllSetByRole,
        )
        _settings.update { st ->
            st.copy(
                loading = false,
                refreshing = false,
                error = null,
            )
        }
        recomputeMergedViews(recomputeDiff = false)
    }

    private fun ingestSettingsBase(s: AdminSettingsResponse, a: AdminAccountsResponse) {
        baseState = baseState.copy(
            settings = s.settings,
            groups = if (baseState.devicesLoaded) baseState.groups else a.groups,
            serverAllowAllMode = s.settings.allowAllMode,
            serverAllowAllUntil = s.settings.allowAllUntil,
            serverAllowAllSetByRole = s.settings.allowAllSetByRole,
        )
        _settings.update { st ->
            st.copy(
                loading = false,
                refreshing = false,
                accounts = a.accounts,
                groups = a.groups,
                error = null,
            )
        }
        recomputeMergedViews(recomputeDiff = true)
    }

    fun toggleAllowAllMode(enabled: Boolean) {
        stageDraftAction(
            summary = "${if (enabled) "Enabled" else "Disabled"} Allow All Mode",
            ops = listOf(
                ClientPublishOp.SettingsUpdate(
                    allowAllMode = enabled,
                    allowAllUntil = null,
                    includeAllowAllUntil = true,
                    allowAllDuration = null,
                    includeAllowAllDuration = true,
                )
            ),
        )
        _snackbar.tryEmit(
            if (enabled) "Allow All Mode enabled locally" else "Turn off saved to draft"
        )
    }

    fun stageAllowAllDuration(unit: AllowAllDurationUnit, value: Int) {
        val unitText = if (unit == AllowAllDurationUnit.HOURS) {
            if (value == 1) "hour" else "hours"
        } else {
            if (value == 1) "day" else "days"
        }
        stageDraftAction(
            summary = "Pause access control for $value $unitText",
            ops = listOf(
                ClientPublishOp.SettingsUpdate(
                    allowAllMode = true,
                    allowAllUntil = null,
                    includeAllowAllUntil = true,
                    allowAllDuration = AllowAllDurationSpec(unit, value),
                    includeAllowAllDuration = true,
                )
            ),
        )
        _snackbar.tryEmit("Saved $value $unitText pause to draft")
    }

    fun stageAllowAllUntil(isoTimestamp: String) {
        val formatted = Formatters.dateTime12h(isoTimestamp)
        stageDraftAction(
            summary = "Pause access control until $formatted",
            ops = listOf(
                ClientPublishOp.SettingsUpdate(
                    allowAllMode = true,
                    allowAllUntil = isoTimestamp,
                    includeAllowAllUntil = true,
                    allowAllDuration = null,
                    includeAllowAllDuration = true,
                )
            ),
        )
        _snackbar.tryEmit("Saved until $formatted to draft")
    }

    fun saveBaseFirewallTemplate(template: String) {
        if (template.isBlank() || !template.contains("config ")) {
            _snackbar.tryEmit("Base Firewall Template must contain valid OpenWrt UCI directives")
            return
        }
        stageDraftAction(
            summary = "Updated Base Firewall Template",
            ops = listOf(ClientPublishOp.SettingsUpdate(baseFirewallTemplate = template)),
        )
        _snackbar.tryEmit("Base Firewall Template saved locally")
    }

    suspend fun saveAccount(
        editingId: String?,
        email: String,
        name: String,
        role: AccountRole,
        status: AccountStatus,
        permissions: List<GroupPermissionInput>,
    ): Result<Account> {
        return runCatching {
            val res = repo.withAuthedApi { url, tok ->
                if (editingId == null) {
                    repo.api.inviteAccount(url, tok, email, name, role, permissions)
                } else {
                    repo.api.updateAccount(url, tok, editingId, name, role, status, permissions)
                }
            }
            repo.invalidateCaches(SwrCacheStore.Keys.ACCOUNTS)
            loadSettings(forceRefresh = true)
            _snackbar.tryEmit(if (editingId == null) "Invited ${res.account.email}" else "Updated ${res.account.name}")
            res.account
        }
    }

    fun deleteAccount(account: Account) {
        viewModelScope.launch {
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.deleteAccount(url, tok, account.id) }
            }.onSuccess {
                repo.invalidateCaches(SwrCacheStore.Keys.ACCOUNTS)
                _snackbar.tryEmit("Deleted ${account.email}")
                loadSettings(forceRefresh = true)
            }.onFailure { err ->
                val msg = if (err is ApiException) err.message else "Unable to delete account."
                _snackbar.tryEmit(msg)
            }
        }
    }

    fun checkForUpdatesManual() {
        val current = _appUpdate.value
        if (current.status == AppUpdateStatus.DOWNLOADING || current.status == AppUpdateStatus.VERIFYING) {
            _appUpdate.update { it.copy(promptVisible = true) }
            return
        }
        viewModelScope.launch {
            runUpdateCheck(manual = true)
        }
    }

    fun openUpdatePrompt() {
        val current = _appUpdate.value
        if (current.availableUpdate != null) {
            _appUpdate.update { it.copy(promptVisible = true, errorMessage = null) }
        }
    }

    fun startUpdateDownload() {
        val service = appUpdateService ?: return
        val update = _appUpdate.value.availableUpdate ?: return
        if (updateDownloadJob?.isActive == true) return

        updateDownloadJob = viewModelScope.launch {
            _appUpdate.update {
                it.copy(
                    status = AppUpdateStatus.DOWNLOADING,
                    promptVisible = true,
                    bytesDownloaded = 0L,
                    totalBytes = update.apkSizeBytes,
                    errorMessage = null,
                )
            }
            try {
                service.downloadAndVerify(update).collect { event ->
                    when (event) {
                        is DownloadEvent.Downloading -> {
                            _appUpdate.update {
                                it.copy(
                                    status = AppUpdateStatus.DOWNLOADING,
                                    bytesDownloaded = event.bytesDownloaded,
                                    totalBytes = event.totalBytes,
                                )
                            }
                        }
                        DownloadEvent.Verifying -> {
                            _appUpdate.update {
                                it.copy(status = AppUpdateStatus.VERIFYING)
                            }
                        }
                        is DownloadEvent.Ready -> {
                            _appUpdate.update {
                                it.copy(
                                    status = AppUpdateStatus.AVAILABLE,
                                    downloadedApkFile = event.apkFile,
                                    errorMessage = null,
                                )
                            }
                            _installApkEvents.tryEmit(event.apkFile)
                        }
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _appUpdate.update {
                    it.copy(
                        status = AppUpdateStatus.ERROR,
                        promptVisible = true,
                        errorMessage = e.message ?: "Failed to download update.",
                    )
                }
            }
        }
    }

    fun cancelUpdateDownload() {
        updateDownloadJob?.cancel()
        updateDownloadJob = null
        _appUpdate.update {
            it.copy(
                status = if (it.availableUpdate != null) AppUpdateStatus.AVAILABLE else AppUpdateStatus.IDLE,
                promptVisible = false,
                bytesDownloaded = 0L,
                totalBytes = 0L,
                errorMessage = null,
            )
        }
    }

    fun dismissUpdatePromptForSession() {
        val tag = _appUpdate.value.availableUpdate?.tagName
        if (tag != null) {
            sessionDismissedUpdateTag = tag
        }
        _appUpdate.update {
            it.copy(
                promptVisible = false,
                status = if (it.availableUpdate != null) AppUpdateStatus.AVAILABLE else it.status,
                errorMessage = null,
            )
        }
    }

    fun skipCurrentUpdateVersion() {
        val tag = _appUpdate.value.availableUpdate?.tagName ?: return
        _appUpdate.update {
            it.copy(
                promptVisible = false,
                status = AppUpdateStatus.AVAILABLE,
                errorMessage = null,
            )
        }
        viewModelScope.launch {
            repo.writeSkippedUpdateTag(tag)
        }
    }

    fun onInstallPermissionRequired() {
        _appUpdate.update {
            it.copy(
                status = AppUpdateStatus.AWAITING_INSTALL_PERMISSION,
                promptVisible = true,
                errorMessage = null,
            )
        }
    }

    fun onInstallPermissionResult(granted: Boolean) {
        val apkFile = _appUpdate.value.downloadedApkFile
        if (granted && apkFile != null && apkFile.isFile) {
            _appUpdate.update {
                it.copy(
                    status = AppUpdateStatus.AVAILABLE,
                    promptVisible = false,
                    errorMessage = null,
                )
            }
            _installApkEvents.tryEmit(apkFile)
        } else {
            _appUpdate.update {
                it.copy(
                    status = AppUpdateStatus.AWAITING_INSTALL_PERMISSION,
                    promptVisible = true,
                    errorMessage = "Allow \"Install unknown apps\" in Settings to apply this update.",
                )
            }
        }
    }

    fun onInstallerLaunched() {
        _appUpdate.update {
            it.copy(
                promptVisible = false,
                status = if (it.availableUpdate != null) AppUpdateStatus.AVAILABLE else it.status,
                errorMessage = null,
            )
        }
    }

    private suspend fun runUpdateCheck(manual: Boolean) {
        val service = appUpdateService ?: return
        if (!manual) {
            val lastCheckedMs = repo.readLastUpdateCheckEpochMs()
            val nowMs = System.currentTimeMillis()
            if (lastCheckedMs > 0L && nowMs - lastCheckedMs < AUTO_UPDATE_CHECK_COOLDOWN_MS) {
                val cached = repo.readCache(
                    SwrCacheStore.Keys.APP_UPDATE,
                    CachedAppUpdateCheck.serializer(),
                    AUTO_UPDATE_CHECK_COOLDOWN_MS,
                )?.data
                val installedSemVer = SemVer.parseInstalled(installedVersionName)
                val cachedUpdate = cached?.availableUpdate?.takeIf { upd ->
                    val updVer = SemVer.parseReleaseTag(upd.tagName)
                    installedSemVer != null && updVer != null && updVer > installedSemVer
                }
                applyUpdateCheckResult(cachedUpdate, manual = false)
                return
            }
        }
        if (updateCheckJob?.isActive == true) {
            if (!manual) return
            updateCheckJob?.join()
        }

        val job = viewModelScope.launch {
            if (manual) {
                _appUpdate.update {
                    it.copy(status = AppUpdateStatus.CHECKING, errorMessage = null)
                }
            }
            runCatching {
                service.fetchLatestUpdate(githubReleaseRepo, installedVersionName)
            }.onSuccess { latest ->
                repo.writeLastUpdateCheckEpochMs(System.currentTimeMillis())
                repo.writeCache(
                    SwrCacheStore.Keys.APP_UPDATE,
                    CachedAppUpdateCheck.serializer(),
                    CachedAppUpdateCheck(availableUpdate = latest),
                )
                applyUpdateCheckResult(latest, manual = manual)
            }.onFailure { err ->
                if (manual) {
                    _appUpdate.update {
                        it.copy(
                            status = AppUpdateStatus.ERROR,
                            errorMessage = err.message ?: "Unable to check for updates.",
                            checkedOnce = true,
                        )
                    }
                }
            }
        }
        updateCheckJob = job
        job.join()
    }

    private suspend fun applyUpdateCheckResult(latest: AvailableAppUpdate?, manual: Boolean) {
        if (latest == null) {
            _appUpdate.update {
                it.copy(
                    status = AppUpdateStatus.UP_TO_DATE,
                    availableUpdate = null,
                    promptVisible = false,
                    errorMessage = null,
                    checkedOnce = true,
                )
            }
            if (manual) {
                val cleanVer = installedVersionName.removeSuffix("-debug")
                _snackbar.tryEmit("You're on the latest version (v$cleanVer)")
            }
        } else {
            val skippedTag = repo.readSkippedUpdateTag()
            val shouldPrompt = if (manual) {
                true
            } else {
                latest.tagName != skippedTag && latest.tagName != sessionDismissedUpdateTag
            }
            if (!manual && shouldPrompt && isHandlingAuthCallback) {
                deferredAutoUpdatePrompt = true
            }
            _appUpdate.update {
                it.copy(
                    status = AppUpdateStatus.AVAILABLE,
                    availableUpdate = latest,
                    promptVisible = shouldPrompt && (!isHandlingAuthCallback || manual),
                    errorMessage = null,
                    checkedOnce = true,
                )
            }
        }
    }

    class Factory(
        private val repo: OpenWrtRepository,
        private val appUpdateService: AppUpdateService? = null,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            MainViewModel(repo = repo, appUpdateService = appUpdateService) as T
    }

    companion object {
        const val AUTO_UPDATE_CHECK_COOLDOWN_MS = 6L * 60L * 60L * 1000L
    }
}
