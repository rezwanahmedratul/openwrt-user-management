package io.github.rezwanahmedratul.openwrtmanager.data

import io.github.rezwanahmedratul.openwrtmanager.domain.AvailableAppUpdate
import io.github.rezwanahmedratul.openwrtmanager.domain.CachedAppUpdateCheck
import io.github.rezwanahmedratul.openwrtmanager.domain.SemVer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File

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

interface UpdatePreferencesStore {
    suspend fun readSkippedUpdateTag(): String?
    suspend fun writeSkippedUpdateTag(tag: String?)
    suspend fun readLastUpdateCheckEpochMs(): Long
    suspend fun writeLastUpdateCheckEpochMs(epochMs: Long)
}

class AppUpdateManager(
    private val service: AppUpdateService?,
    private val prefs: UpdatePreferencesStore?,
    private val cache: CacheStorage?,
    private val scope: CoroutineScope,
    private val installedVersionName: String,
    private val githubReleaseRepo: String,
    private val onMessage: (String) -> Unit = {},
) {
    private val _state = MutableStateFlow(AppUpdateUiState())
    val state: StateFlow<AppUpdateUiState> = _state.asStateFlow()

    private val _installApkEvents = MutableSharedFlow<File>(extraBufferCapacity = 4)
    val installApkEvents: SharedFlow<File> = _installApkEvents.asSharedFlow()

    private var updateCheckJob: Job? = null
    private var updateDownloadJob: Job? = null
    private var sessionDismissedUpdateTag: String? = null
    private var isHandlingAuthCallback = false
    private var deferredAutoUpdatePrompt = false

    fun setAuthCallbackActive(active: Boolean) {
        isHandlingAuthCallback = active
        if (!active && deferredAutoUpdatePrompt) {
            deferredAutoUpdatePrompt = false
            val pending = _state.value.availableUpdate
            if (pending != null && pending.tagName != sessionDismissedUpdateTag) {
                _state.update { it.copy(promptVisible = true) }
            }
        }
    }

    fun checkManually() {
        val current = _state.value
        if (current.status == AppUpdateStatus.DOWNLOADING || current.status == AppUpdateStatus.VERIFYING) {
            _state.update { it.copy(promptVisible = true) }
            return
        }
        scope.launch {
            checkForUpdates(manual = true)
        }
    }

    fun openPrompt() {
        if (_state.value.availableUpdate != null) {
            _state.update { it.copy(promptVisible = true, errorMessage = null) }
        }
    }

    suspend fun checkForUpdates(manual: Boolean) {
        val svc = service ?: return
        if (!manual) {
            val lastCheckedMs = prefs?.readLastUpdateCheckEpochMs() ?: 0L
            val nowMs = System.currentTimeMillis()
            if (lastCheckedMs > 0L && nowMs - lastCheckedMs < AUTO_UPDATE_CHECK_COOLDOWN_MS) {
                val cached = cache?.read(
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

        val job = scope.launch {
            if (manual) {
                _state.update { it.copy(status = AppUpdateStatus.CHECKING, errorMessage = null) }
            }
            runCatching {
                svc.fetchLatestUpdate(githubReleaseRepo, installedVersionName)
            }.onSuccess { latest ->
                prefs?.writeLastUpdateCheckEpochMs(System.currentTimeMillis())
                cache?.write(
                    SwrCacheStore.Keys.APP_UPDATE,
                    CachedAppUpdateCheck.serializer(),
                    CachedAppUpdateCheck(availableUpdate = latest),
                )
                applyUpdateCheckResult(latest, manual = manual)
            }.onFailure { err ->
                if (manual) {
                    _state.update {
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

    fun startDownload() {
        val svc = service ?: return
        val update = _state.value.availableUpdate ?: return
        if (updateDownloadJob?.isActive == true) return

        updateDownloadJob = scope.launch {
            _state.update {
                it.copy(
                    status = AppUpdateStatus.DOWNLOADING,
                    promptVisible = true,
                    bytesDownloaded = 0L,
                    totalBytes = update.apkSizeBytes,
                    errorMessage = null,
                )
            }
            try {
                svc.downloadAndVerify(update).collect { event ->
                    when (event) {
                        is DownloadEvent.Downloading -> {
                            _state.update {
                                it.copy(
                                    status = AppUpdateStatus.DOWNLOADING,
                                    bytesDownloaded = event.bytesDownloaded,
                                    totalBytes = event.totalBytes,
                                )
                            }
                        }
                        DownloadEvent.Verifying -> {
                            _state.update { it.copy(status = AppUpdateStatus.VERIFYING) }
                        }
                        is DownloadEvent.Ready -> {
                            _state.update {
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
                _state.update {
                    it.copy(
                        status = AppUpdateStatus.ERROR,
                        promptVisible = true,
                        errorMessage = e.message ?: "Failed to download update.",
                    )
                }
            }
        }
    }

    fun cancelDownload() {
        updateDownloadJob?.cancel()
        updateDownloadJob = null
        _state.update {
            it.copy(
                status = if (it.availableUpdate != null) AppUpdateStatus.AVAILABLE else AppUpdateStatus.IDLE,
                promptVisible = false,
                bytesDownloaded = 0L,
                totalBytes = 0L,
                errorMessage = null,
            )
        }
    }

    fun dismissPromptForSession() {
        val tag = _state.value.availableUpdate?.tagName
        if (tag != null) {
            sessionDismissedUpdateTag = tag
        }
        _state.update {
            it.copy(
                promptVisible = false,
                status = if (it.availableUpdate != null) AppUpdateStatus.AVAILABLE else it.status,
                errorMessage = null,
            )
        }
    }

    fun skipCurrentVersion() {
        val tag = _state.value.availableUpdate?.tagName ?: return
        _state.update {
            it.copy(
                promptVisible = false,
                status = AppUpdateStatus.AVAILABLE,
                errorMessage = null,
            )
        }
        scope.launch {
            prefs?.writeSkippedUpdateTag(tag)
        }
    }

    fun onInstallPermissionRequired() {
        _state.update {
            it.copy(
                status = AppUpdateStatus.AWAITING_INSTALL_PERMISSION,
                promptVisible = true,
                errorMessage = null,
            )
        }
    }

    fun onInstallPermissionResult(granted: Boolean) {
        val apkFile = _state.value.downloadedApkFile
        if (granted && apkFile != null && apkFile.isFile) {
            _state.update {
                it.copy(
                    status = AppUpdateStatus.AVAILABLE,
                    promptVisible = false,
                    errorMessage = null,
                )
            }
            _installApkEvents.tryEmit(apkFile)
        } else {
            _state.update {
                it.copy(
                    status = AppUpdateStatus.AWAITING_INSTALL_PERMISSION,
                    promptVisible = true,
                    errorMessage = "Allow \"Install unknown apps\" in Settings to apply this update.",
                )
            }
        }
    }

    fun onInstallerLaunched() {
        _state.update {
            it.copy(
                promptVisible = false,
                status = if (it.availableUpdate != null) AppUpdateStatus.AVAILABLE else it.status,
                errorMessage = null,
            )
        }
    }

    private suspend fun applyUpdateCheckResult(latest: AvailableAppUpdate?, manual: Boolean) {
        if (latest == null) {
            _state.update {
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
                onMessage("You're on the latest version (v$cleanVer)")
            }
        } else {
            val skippedTag = prefs?.readSkippedUpdateTag()
            val shouldPrompt = if (manual) {
                true
            } else {
                latest.tagName != skippedTag && latest.tagName != sessionDismissedUpdateTag
            }
            if (!manual && shouldPrompt && isHandlingAuthCallback) {
                deferredAutoUpdatePrompt = true
            }
            _state.update {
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

    companion object {
        const val AUTO_UPDATE_CHECK_COOLDOWN_MS = 6L * 60L * 60L * 1000L
    }
}
