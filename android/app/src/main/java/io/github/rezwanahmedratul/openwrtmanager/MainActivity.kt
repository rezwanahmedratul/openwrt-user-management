package io.github.rezwanahmedratul.openwrtmanager

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.rezwanahmedratul.openwrtmanager.domain.Pkce
import io.github.rezwanahmedratul.openwrtmanager.ui.MainViewModel
import io.github.rezwanahmedratul.openwrtmanager.ui.navigation.OpenWrtNavRoot
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.OpenWrtTheme

class MainActivity : ComponentActivity() {

    private val viewModel: MainViewModel by viewModels {
        MainViewModel.Factory((application as OpenWrtApp).repository)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLinkIntent(intent)

        setContent {
            val session by viewModel.session.collectAsStateWithLifecycle()
            OpenWrtTheme(themeMode = session.themeMode) {
                OpenWrtNavRoot(
                    viewModel = viewModel,
                    onLaunchSignInBrowser = { url -> launchSignInBrowser(url) },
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
}
