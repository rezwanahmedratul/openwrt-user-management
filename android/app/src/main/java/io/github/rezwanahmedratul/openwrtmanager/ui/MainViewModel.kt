package io.github.rezwanahmedratul.openwrtmanager.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import io.github.rezwanahmedratul.openwrtmanager.BuildConfig
import io.github.rezwanahmedratul.openwrtmanager.data.ApiException
import io.github.rezwanahmedratul.openwrtmanager.data.OpenWrtRepository
import io.github.rezwanahmedratul.openwrtmanager.data.SwrCacheStore
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap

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

class MainViewModel(
    private val repo: OpenWrtRepository,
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

    private val entityMutationMutexes = ConcurrentHashMap<String, Mutex>()

    private fun mutexFor(key: String): Mutex =
        entityMutationMutexes.computeIfAbsent(key) { Mutex() }

    init {
        viewModelScope.launch {
            repo.boot()
        }
    }

    fun navigate(route: AppRoute) {
        val acc = session.value.account
        val adminOnly = route in setOf(AppRoute.CONFIG, AppRoute.ROUTER, AppRoute.LOGS, AppRoute.SETTINGS)
        if (adminOnly && (acc == null || !Rbac.isAdmin(acc))) return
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
            _onboardingLoading.value = true
            _onboardingError.value = null
            val res = repo.completeMobilePkceCallback(code, state)
            _onboardingLoading.value = false
            res.onSuccess {
                _activeRoute.value = AppRoute.OVERVIEW
                loadOverview(forceRefresh = true)
            }.onFailure { err ->
                _onboardingError.value = err.message ?: "Sign-in failed. Please try again."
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
        _activeRoute.value = AppRoute.OVERVIEW
        _overview.value = OverviewUiState()
        _devices.value = DevicesUiState()
        _config.value = ConfigUiState()
        _router.value = RouterUiState()
        _logs.value = LogsUiState()
        _settings.value = SettingsUiState()
        _draftDrawer.value = DraftDrawerState()
    }

    // ---- Global Draft Bar (Undo / Redo / Publish / Draft History) ----

    fun openDraftDrawer() {
        _draftDrawer.update { it.copy(open = true) }
        refreshDraftActions()
    }

    fun closeDraftDrawer() {
        _draftDrawer.update { it.copy(open = false) }
    }

    fun refreshDraftActions() {
        viewModelScope.launch {
            _draftDrawer.update { it.copy(loading = true, error = null) }
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.getDraftActions(url, tok) }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                _draftDrawer.update { it.copy(loading = false, actions = res.actions) }
            }.onFailure { err ->
                _draftDrawer.update { it.copy(loading = false, error = err.message ?: "Unable to load draft history.") }
            }
        }
    }

    fun undoDraft() {
        if (_busyAction.value != null) return
        viewModelScope.launch {
            _busyAction.value = "undo"
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.undoDraft(url, tok) }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _snackbar.tryEmit("Undid: ${res.action.summary}")
                loadRouteData(_activeRoute.value, forceRefresh = true)
            }.onFailure { err ->
                _snackbar.tryEmit(err.message ?: "Unable to undo")
            }
            _busyAction.value = null
        }
    }

    fun redoDraft() {
        if (_busyAction.value != null) return
        viewModelScope.launch {
            _busyAction.value = "redo"
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.redoDraft(url, tok) }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _snackbar.tryEmit("Redid: ${res.action.summary}")
                loadRouteData(_activeRoute.value, forceRefresh = true)
            }.onFailure { err ->
                _snackbar.tryEmit(err.message ?: "Unable to redo")
            }
            _busyAction.value = null
        }
    }

    fun publishDraft() {
        if (_busyAction.value != null) return
        viewModelScope.launch {
            _busyAction.value = "publish"
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.publishDraft(url, tok) }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _snackbar.tryEmit("Published v${res.published.version}")
                loadRouteData(_activeRoute.value, forceRefresh = true)
            }.onFailure { err ->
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
                _overview.update { it.copy(data = cached.data, loading = false, error = null) }
                if (!forceRefresh && cached.isFresh) return@launch
            }
            _overview.update {
                it.copy(
                    loading = cached == null,
                    refreshing = cached != null,
                    error = null,
                )
            }
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.getDashboard(url, tok) }
            }.onSuccess { res ->
                repo.writeCache(SwrCacheStore.Keys.DASHBOARD, DashboardResponse.serializer(), res)
                repo.updateDraftState(res.draftState)
                _overview.value = OverviewUiState(data = res)
            }.onFailure { err ->
                _overview.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load overview.")
                }
            }
        }
    }

    fun toggleGroupFromOverview(group: Group, enabled: Boolean) {
        val current = _overview.value.data ?: return
        val optimisticGroups = current.groups.map { if (it.id == group.id) it.copy(enabled = enabled) else it }
        _overview.update { it.copy(data = current.copy(groups = optimisticGroups)) }

        viewModelScope.launch {
            mutexFor("group:${group.id}").withLock {
                runCatching {
                    repo.withAuthedApi { url, tok ->
                        repo.api.updateGroup(url, tok, group.id, enabled = enabled)
                    }
                }.onSuccess { res ->
                    repo.updateDraftState(res.draftState)
                    repo.invalidateAllEntityCaches()
                    loadOverview(forceRefresh = true)
                }.onFailure { err ->
                    _overview.update { st ->
                        val data = st.data ?: return@update st
                        st.copy(
                            data = data.copy(
                                groups = data.groups.map {
                                    if (it.id == group.id) it.copy(enabled = !enabled) else it
                                }
                            )
                        )
                    }
                    _snackbar.tryEmit(err.message ?: "Unable to update group.")
                }
            }
        }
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
                _devices.update {
                    it.copy(
                        devices = cached.data.devices,
                        groups = cached.data.groups ?: it.groups,
                        loading = false,
                        error = null,
                    )
                }
                if (!forceRefresh && cached.isFresh) return@launch
            }
            _devices.update {
                it.copy(loading = cached == null, refreshing = cached != null, error = null)
            }
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.getDevicesWithGroups(url, tok) }
            }.onSuccess { res ->
                repo.writeCache(SwrCacheStore.Keys.DEVICES, DevicesResponse.serializer(), res)
                repo.updateDraftState(res.draftState)
                _devices.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        devices = res.devices,
                        groups = res.groups ?: it.groups,
                        error = null,
                    )
                }
            }.onFailure { err ->
                _devices.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load devices.")
                }
            }
        }
    }

    fun setDeviceSearch(query: String) = _devices.update { it.copy(searchQuery = query) }
    fun setDeviceGroupFilter(groupFilter: String) = _devices.update { it.copy(selectedGroupFilter = groupFilter) }
    fun setDeviceStatusFilter(statusFilter: String) = _devices.update { it.copy(statusFilter = statusFilter) }

    fun toggleDevice(device: Device, enabled: Boolean) {
        _devices.update { st ->
            st.copy(devices = st.devices.map { if (it.id == device.id) it.copy(enabled = enabled) else it })
        }
        viewModelScope.launch {
            mutexFor("device:${device.id}").withLock {
                runCatching {
                    repo.withAuthedApi { url, tok ->
                        repo.api.updateDevice(url, tok, device.id, enabled = enabled)
                    }
                }.onSuccess { res ->
                    repo.updateDraftState(res.draftState)
                    repo.invalidateAllEntityCaches()
                    _devices.update { st ->
                        st.copy(devices = st.devices.map { if (it.id == res.device.id) res.device else it })
                    }
                }.onFailure { err ->
                    _devices.update { st ->
                        st.copy(devices = st.devices.map { if (it.id == device.id) it.copy(enabled = !enabled) else it })
                    }
                    _snackbar.tryEmit(err.message ?: "Unable to toggle device.")
                }
            }
        }
    }

    suspend fun checkDuplicate(mac: String?, name: String?, excludeId: String?): DuplicateCheckResponse? {
        return runCatching {
            repo.withAuthedApi { url, tok -> repo.api.checkDuplicate(url, tok, mac, name, excludeId) }
        }.getOrNull()
    }

    suspend fun saveDevice(
        editingId: String?,
        mac: String,
        name: String,
        enabled: Boolean,
        groupId: String?,
    ): Result<Device> {
        return runCatching {
            val res = repo.withAuthedApi { url, tok ->
                if (editingId == null) {
                    repo.api.createDevice(url, tok, mac, name, enabled, groupId)
                } else {
                    repo.api.updateDevice(
                        url,
                        tok,
                        editingId,
                        mac = mac,
                        name = name,
                        enabled = enabled,
                        updateGroup = true,
                        groupId = groupId,
                    )
                }
            }
            repo.updateDraftState(res.draftState)
            repo.invalidateAllEntityCaches()
            loadDevices(forceRefresh = true)
            _snackbar.tryEmit(if (editingId == null) "Added ${res.device.name}" else "Updated ${res.device.name}")
            res.device
        }
    }

    fun deleteDevice(device: Device) {
        viewModelScope.launch {
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.deleteDevice(url, tok, device.id) }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _snackbar.tryEmit("Deleted ${device.name}")
                loadDevices(forceRefresh = true)
            }.onFailure { err ->
                _snackbar.tryEmit(err.message ?: "Unable to delete device.")
            }
        }
    }

    suspend fun runBulkImport(
        text: String,
        groupId: String?,
        enabled: Boolean,
        dryRun: Boolean,
    ): Result<BulkImportResponse> {
        return runCatching {
            val res = repo.withAuthedApi { url, tok ->
                repo.api.bulkImportDevices(url, tok, text, groupId, enabled, dryRun)
            }
            if (!dryRun && res.importedCount > 0) {
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                loadDevices(forceRefresh = true)
                _snackbar.tryEmit("Imported ${res.importedCount} devices")
            }
            res
        }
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
        return runCatching {
            val res = repo.withAuthedApi { url, tok ->
                if (editingId == null) {
                    repo.api.createGroup(url, tok, name, description, enabled, startDate, stopDate, startTime, stopTime, weekdays)
                } else {
                    repo.api.updateGroup(
                        url,
                        tok,
                        editingId,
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
                }
            }
            repo.updateDraftState(res.draftState)
            repo.invalidateAllEntityCaches()
            loadDevices(forceRefresh = true)
            _snackbar.tryEmit(if (editingId == null) "Created group ${res.group.name}" else "Updated group ${res.group.name}")
            res.group
        }
    }

    fun deleteGroup(group: Group) {
        viewModelScope.launch {
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.deleteGroup(url, tok, group.id) }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _snackbar.tryEmit("Deleted group ${group.name}")
                loadDevices(forceRefresh = true)
            }.onFailure { err ->
                _snackbar.tryEmit(err.message ?: "Unable to delete group.")
            }
        }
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
            if (cachedPreview != null) {
                computeAndSetDiff(cachedPreview.data, cachedVersions?.data?.versions ?: _config.value.versions)
                if (!forceRefresh && cachedPreview.isFresh) return@launch
            }
            _config.update {
                it.copy(loading = cachedPreview == null, refreshing = cachedPreview != null, error = null)
            }
            runCatching {
                val preview = repo.withAuthedApi { url, tok -> repo.api.getConfigPreview(url, tok) }
                val versions = repo.withAuthedApi { url, tok -> repo.api.getConfigVersions(url, tok) }
                preview to versions
            }.onSuccess { (preview, versions) ->
                repo.writeCache(SwrCacheStore.Keys.CONFIG_PREVIEW, ConfigPreviewResponse.serializer(), preview)
                repo.writeCache(SwrCacheStore.Keys.CONFIG_VERSIONS, ConfigVersionsResponse.serializer(), versions)
                preview.draftState?.let { repo.updateDraftState(it) }
                computeAndSetDiff(preview, versions.versions)
            }.onFailure { err ->
                _config.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load config preview.")
                }
            }
        }
    }

    private suspend fun computeAndSetDiff(
        preview: ConfigPreviewResponse,
        versions: List<PublishedConfigMeta>,
    ) {
        val (fwDiff, ethDiff) = withContext(Dispatchers.Default) {
            val oldFw = preview.published?.firewallText.orEmpty()
            val oldEth = preview.published?.ethersText.orEmpty()
            val fw = UnifiedDiff.foldUnchangedRows(UnifiedDiff.buildUnifiedRows(oldFw, preview.draft.firewallText))
            val eth = UnifiedDiff.foldUnchangedRows(UnifiedDiff.buildUnifiedRows(oldEth, preview.draft.ethersText))
            fw to eth
        }
        _config.update {
            it.copy(
                loading = false,
                refreshing = false,
                preview = preview,
                versions = versions,
                firewallDiffRows = fwDiff,
                ethersDiffRows = ethDiff,
                error = null,
            )
        }
    }

    fun inspectVersion(version: Int) {
        viewModelScope.launch {
            runCatching {
                repo.withAuthedApi { url, tok -> repo.api.getConfigVersion(url, tok, version) }
            }.onSuccess { res ->
                _config.update { it.copy(selectedVersionDetail = res.version) }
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
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _config.update { it.copy(selectedVersionDetail = null) }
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

    // ---- Settings & Accounts (ADMIN) ----

    fun loadSettings(forceRefresh: Boolean) {
        viewModelScope.launch {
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
                _settings.update {
                    it.copy(
                        settings = cachedSettings.data.settings,
                        accounts = cachedAccounts.data.accounts,
                        groups = cachedAccounts.data.groups,
                        loading = false,
                        error = null,
                    )
                }
                if (!forceRefresh && cachedSettings.isFresh && cachedAccounts.isFresh) return@launch
            }
            _settings.update {
                it.copy(
                    loading = cachedSettings == null,
                    refreshing = cachedSettings != null,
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
                _settings.value = SettingsUiState(
                    settings = s.settings,
                    accounts = a.accounts,
                    groups = a.groups,
                )
            }.onFailure { err ->
                _settings.update {
                    it.copy(loading = false, refreshing = false, error = err.message ?: "Failed to load settings.")
                }
            }
        }
    }

    fun toggleAllowAllMode(enabled: Boolean) {
        val current = _settings.value.settings ?: return
        _settings.update { it.copy(settings = current.copy(allowAllMode = enabled), savingSettings = true) }
        viewModelScope.launch {
            runCatching {
                repo.withAuthedApi { url, tok ->
                    repo.api.updateAdminSettings(url, tok, allowAllMode = enabled)
                }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _settings.update { it.copy(settings = res.settings, savingSettings = false) }
                _snackbar.tryEmit(if (enabled) "Allow All Mode enabled (draft)" else "Allow All Mode disabled (draft)")
            }.onFailure { err ->
                _settings.update { it.copy(settings = current, savingSettings = false) }
                _snackbar.tryEmit(err.message ?: "Unable to update Allow All Mode.")
            }
        }
    }

    fun saveBaseFirewallTemplate(template: String) {
        viewModelScope.launch {
            _settings.update { it.copy(savingSettings = true) }
            runCatching {
                repo.withAuthedApi { url, tok ->
                    repo.api.updateAdminSettings(url, tok, baseFirewallTemplate = template)
                }
            }.onSuccess { res ->
                repo.updateDraftState(res.draftState)
                repo.invalidateAllEntityCaches()
                _settings.update { it.copy(settings = res.settings, savingSettings = false) }
                _snackbar.tryEmit("Base Firewall Template saved to draft")
            }.onFailure { err ->
                _settings.update { it.copy(savingSettings = false) }
                _snackbar.tryEmit(err.message ?: "Unable to save template.")
            }
        }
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

    class Factory(private val repo: OpenWrtRepository) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = MainViewModel(repo) as T
    }
}
