package io.github.rezwanahmedratul.openwrtmanager

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import io.github.rezwanahmedratul.openwrtmanager.domain.Pkce
import io.github.rezwanahmedratul.openwrtmanager.ui.MainViewModel
import io.github.rezwanahmedratul.openwrtmanager.ui.navigation.OpenWrtNavRoot
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.OpenWrtTheme
import kotlinx.coroutines.launch
import java.io.File

class MainActivity : ComponentActivity() {

    private val viewModel: MainViewModel by viewModels {
        val app = application as OpenWrtApp
        MainViewModel.Factory(
            repo = app.repository,
            appUpdateService = app.appUpdateService,
            updatePrefs = app.updatePreferencesStore,
            updateCache = app.updateCacheStore,
        )
    }

    private val unknownSourcesLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        viewModel.onInstallPermissionResult(packageManager.canRequestPackageInstalls())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLinkIntent(intent)

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.installApkEvents.collect { apkFile ->
                    launchApkInstaller(apkFile)
                }
            }
        }

        setContent {
            val session by viewModel.session.collectAsStateWithLifecycle()
            OpenWrtTheme(themeMode = session.themeMode) {
                OpenWrtNavRoot(
                    viewModel = viewModel,
                    onLaunchSignInBrowser = { url -> launchSignInBrowser(url) },
                    onOpenUnknownSourcesSettings = { launchUnknownSourcesSettings() },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLinkIntent(intent)
    }

    private fun handleDeepLinkIntent(intent: Intent?) {
        val data: Uri = intent?.data ?: return
        if (
            data.scheme == Pkce.CALLBACK_SCHEME &&
            data.host == Pkce.CALLBACK_HOST &&
            data.path == Pkce.CALLBACK_PATH
        ) {
            val code = data.getQueryParameter("code")
            val state = data.getQueryParameter("state")
            viewModel.handleAuthCallback(code, state)
        }
    }

    private fun launchSignInBrowser(url: String) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
            addCategory(Intent.CATEGORY_BROWSABLE)
        }
        runCatching {
            startActivity(intent)
        }.onFailure {
            viewModel.setOnboardingError("No browser app found to complete Google sign-in.")
        }
    }

    private fun launchApkInstaller(apkFile: File) {
        if (!packageManager.canRequestPackageInstalls()) {
            viewModel.onInstallPermissionRequired()
            return
        }
        val uri = FileProvider.getUriForFile(
            this,
            "${BuildConfig.APPLICATION_ID}.fileprovider",
            apkFile,
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching {
            startActivity(installIntent)
            viewModel.onInstallerLaunched()
        }
    }

    private fun launchUnknownSourcesSettings() {
        val intent = Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:${BuildConfig.APPLICATION_ID}"),
        )
        runCatching {
            unknownSourcesLauncher.launch(intent)
        }.onFailure {
            viewModel.onInstallPermissionResult(false)
        }
    }
}
