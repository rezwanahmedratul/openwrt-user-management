package io.github.rezwanahmedratul.openwrtmanager

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.rezwanahmedratul.openwrtmanager.data.AuthPhase
import io.github.rezwanahmedratul.openwrtmanager.domain.Pkce
import io.github.rezwanahmedratul.openwrtmanager.domain.Rbac
import io.github.rezwanahmedratul.openwrtmanager.ui.AppRoute
import io.github.rezwanahmedratul.openwrtmanager.ui.MainViewModel
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ConfirmActionDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.components.DraftHistoryBottomSheet
import io.github.rezwanahmedratul.openwrtmanager.ui.components.MoreMenuBottomSheet
import io.github.rezwanahmedratul.openwrtmanager.ui.components.MoreMenuItem
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalOpenWrtColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.OpenWrtTheme
import kotlinx.coroutines.launch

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
                OpenWrtRoot(
                    viewModel = viewModel,
                    onLaunchCustomTab = { url -> launchCustomTab(url) },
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

    private fun launchCustomTab(url: String) {
        val uri = Uri.parse(url)
        val customTabs = CustomTabsIntent.Builder()
            .setShowTitle(true)
            .build()
        runCatching {
            customTabs.launchUrl(this, uri)
        }.onFailure {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OpenWrtRoot(
    viewModel: MainViewModel,
    onLaunchCustomTab: (String) -> Unit,
) {
    val c = LocalOpenWrtColors.current
    val session by viewModel.session.collectAsStateWithLifecycle()
    val onboardingLoading by viewModel.onboardingLoading.collectAsStateWithLifecycle()
    val onboardingError by viewModel.onboardingError.collectAsStateWithLifecycle()

    when (session.authPhase) {
        AuthPhase.BOOTING -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(c.canvas),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(strokeWidth = 2.dp, color = c.accent)
            }
        }

        AuthPhase.NEEDS_SERVER -> {
            ServerConnectScreen(
                loading = onboardingLoading,
                error = onboardingError,
                onConnect = { viewModel.connectServer(it) },
            )
        }

        AuthPhase.NEEDS_SIGN_IN -> {
            SignInScreen(
                serverUrl = session.serverUrl.orEmpty(),
                loading = onboardingLoading,
                bannerMessage = session.authBannerMessage,
                error = onboardingError,
                onStartGoogleSignIn = {
                    viewModel.startGoogleSignIn(onLaunchCustomTab)
                },
                onChangeServer = { viewModel.changeServer() },
            )
        }

        AuthPhase.AUTHENTICATED -> {
            val account = session.account ?: return
            AuthenticatedShell(
                viewModel = viewModel,
                account = account,
                serverUrl = session.serverUrl.orEmpty(),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AuthenticatedShell(
    viewModel: MainViewModel,
    account: io.github.rezwanahmedratul.openwrtmanager.domain.Account,
    serverUrl: String,
) {
    val c = LocalOpenWrtColors.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    val session by viewModel.session.collectAsStateWithLifecycle()
    val activeRoute by viewModel.activeRoute.collectAsStateWithLifecycle()
    val busyAction by viewModel.busyAction.collectAsStateWithLifecycle()
    val draftDrawer by viewModel.draftDrawer.collectAsStateWithLifecycle()
    val overviewState by viewModel.overview.collectAsStateWithLifecycle()
    val devicesState by viewModel.devices.collectAsStateWithLifecycle()
    val configState by viewModel.config.collectAsStateWithLifecycle()
    val routerState by viewModel.router.collectAsStateWithLifecycle()
    val logsState by viewModel.logs.collectAsStateWithLifecycle()
    val settingsState by viewModel.settings.collectAsStateWithLifecycle()

    var moreSheetOpen by remember { mutableStateOf(false) }
    var confirmPublishOpen by remember { mutableStateOf(false) }

    val admin = Rbac.isAdmin(account)
    val canPublish = Rbac.canPublish(account)
    val draft = session.draftState

    BackHandler(enabled = activeRoute != AppRoute.OVERVIEW) {
        viewModel.navigate(AppRoute.OVERVIEW)
    }

    LaunchedEffect(Unit) {
        viewModel.loadOverview(forceRefresh = false)
        viewModel.snackbar.collect { msg ->
            snackbarHostState.showSnackbar(msg, duration = SnackbarDuration.Short)
        }
    }

    val routeTitle = when (activeRoute) {
        AppRoute.OVERVIEW -> "Overview"
        AppRoute.DEVICES -> "Devices"
        AppRoute.CONFIG -> "Config"
        AppRoute.ROUTER -> "Router"
        AppRoute.LOGS -> "Audit Log"
        AppRoute.SETTINGS -> "Settings"
        AppRoute.ACCOUNT -> "Account"
    }

    Scaffold(
        containerColor = c.canvas,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            Column(modifier = Modifier.background(c.surface)) {
                TopAppBar(
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = c.surface,
                        titleContentColor = c.ink,
                    ),
                    title = {
                        Column {
                            Text(routeTitle, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            Text(
                                text = "v${draft.latestPublishedVersion}" +
                                    if (draft.hasUnpublishedChanges) " · Draft (${draft.pendingActionCount})" else " · Synced",
                                style = MaterialTheme.typography.labelSmall,
                                fontFamily = MonoFontFamily,
                                color = if (draft.hasUnpublishedChanges) c.statusWarn else c.inkSubtle,
                            )
                        }
                    },
                    actions = {
                        if (canPublish) {
                            IconButton(
                                onClick = { viewModel.openDraftDrawer() },
                                enabled = busyAction == null,
                            ) {
                                Icon(Icons.Outlined.History, contentDescription = "Draft history", tint = c.inkMuted)
                            }
                            IconButton(
                                onClick = { viewModel.undoDraft() },
                                enabled = draft.canUndo && busyAction == null,
                            ) {
                                Icon(
                                    Icons.Outlined.Undo,
                                    contentDescription = "Undo",
                                    tint = if (draft.canUndo) c.ink else c.inkSubtle.copy(alpha = 0.4f),
                                )
                            }
                            IconButton(
                                onClick = { viewModel.redoDraft() },
                                enabled = draft.canRedo && busyAction == null,
                            ) {
                                Icon(
                                    Icons.Outlined.Redo,
                                    contentDescription = "Redo",
                                    tint = if (draft.canRedo) c.ink else c.inkSubtle.copy(alpha = 0.4f),
                                )
                            }
                            Button(
                                onClick = { confirmPublishOpen = true },
                                enabled = draft.hasUnpublishedChanges && busyAction == null,
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = c.accent,
                                    contentColor = c.onAccent,
                                ),
                                modifier = Modifier.padding(end = 8.dp),
                            ) {
                                Text(
                                    text = if (busyAction == "publish") "…" else "Publish",
                                    fontSize = 12.sp,
                                )
                            }
                        }
                    },
                )
                HorizontalDivider(color = c.hairline, thickness = 1.dp)
            }
        },
        bottomBar = {
            Column {
                HorizontalDivider(color = c.hairline, thickness = 1.dp)
                NavigationBar(
                    containerColor = c.surface,
                    tonalElevation = 0.dp,
                ) {
                    NavigationBarItem(
                        selected = activeRoute == AppRoute.OVERVIEW,
                        onClick = { viewModel.navigate(AppRoute.OVERVIEW) },
                        icon = { Icon(Icons.Outlined.GridView, contentDescription = "Overview") },
                        label = { Text("Home") },
                    )
                    NavigationBarItem(
                        selected = activeRoute == AppRoute.DEVICES,
                        onClick = { viewModel.navigate(AppRoute.DEVICES) },
                        icon = { Icon(Icons.Outlined.Wifi, contentDescription = "Devices") },
                        label = { Text("Devices") },
                    )
                    if (admin) {
                        NavigationBarItem(
                            selected = activeRoute == AppRoute.CONFIG,
                            onClick = { viewModel.navigate(AppRoute.CONFIG) },
                            icon = { Icon(Icons.Outlined.Difference, contentDescription = "Config") },
                            label = { Text("Config") },
                        )
                        val inMore = activeRoute in setOf(AppRoute.ROUTER, AppRoute.LOGS, AppRoute.SETTINGS, AppRoute.ACCOUNT)
                        NavigationBarItem(
                            selected = inMore,
                            onClick = { moreSheetOpen = true },
                            icon = { Icon(Icons.Outlined.MoreHoriz, contentDescription = "More") },
                            label = { Text("More") },
                        )
                    } else {
                        NavigationBarItem(
                            selected = activeRoute == AppRoute.ACCOUNT,
                            onClick = { viewModel.navigate(AppRoute.ACCOUNT) },
                            icon = { Icon(Icons.Outlined.Person, contentDescription = "Account") },
                            label = { Text("Account") },
                        )
                    }
                }
            }
        },
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            when (activeRoute) {
                AppRoute.OVERVIEW -> OverviewScreen(
                    account = account,
                    state = overviewState,
                    draftState = draft,
                    onRefresh = { viewModel.loadOverview(forceRefresh = true) },
                    onToggleGroup = { g, en -> viewModel.toggleGroupFromOverview(g, en) },
                    onOpenDevices = { groupId ->
                        viewModel.setDeviceGroupFilter(groupId)
                        viewModel.navigate(AppRoute.DEVICES)
                    },
                )

                AppRoute.DEVICES -> DevicesScreen(
                    account = account,
                    state = devicesState,
                    onRefresh = { viewModel.loadDevices(forceRefresh = true) },
                    onSearchChange = { viewModel.setDeviceSearch(it) },
                    onGroupFilterChange = { viewModel.setDeviceGroupFilter(it) },
                    onStatusFilterChange = { viewModel.setDeviceStatusFilter(it) },
                    onToggleDevice = { d, en -> viewModel.toggleDevice(d, en) },
                    onCheckDuplicate = { mac, name, ex -> viewModel.checkDuplicate(mac, name, ex) },
                    onSaveDevice = { id, mac, name, en, gId -> viewModel.saveDevice(id, mac, name, en, gId) },
                    onDeleteDevice = { viewModel.deleteDevice(it) },
                    onBulkImport = { text, gId, en, dry -> viewModel.runBulkImport(text, gId, en, dry) },
                    onSaveGroup = { id, n, desc, en, sd, ed, st, et, wd ->
                        viewModel.saveGroup(id, n, desc, en, sd, ed, st, et, wd)
                    },
                    onDeleteGroup = { viewModel.deleteGroup(it) },
                )

                AppRoute.CONFIG -> ConfigScreen(
                    state = configState,
                    onRefresh = { viewModel.loadConfig(forceRefresh = true) },
                    onInspectVersion = { viewModel.inspectVersion(it) },
                    onClearInspectVersion = { viewModel.clearInspectedVersion() },
                    onApplyVersion = { viewModel.applyConfigVersion(it) },
                    onNotify = { msg -> scope.launch { snackbarHostState.showSnackbar(msg) } },
                )

                AppRoute.ROUTER -> RouterScreen(
                    serverUrl = serverUrl,
                    state = routerState,
                    onRefresh = { viewModel.loadRouter(forceRefresh = true) },
                    onSimulateSync = { viewModel.simulateRouterSync() },
                    onNotify = { msg -> scope.launch { snackbarHostState.showSnackbar(msg) } },
                )

                AppRoute.LOGS -> AuditLogsScreen(
                    state = logsState,
                    onRefresh = { viewModel.loadLogs(forceRefresh = true, resetOffset = true) },
                    onFilterTarget = { viewModel.loadLogs(forceRefresh = true, resetOffset = true, targetType = it) },
                    onSearch = { viewModel.loadLogs(forceRefresh = true, resetOffset = true, searchQuery = it) },
                    onLoadMore = { viewModel.loadMoreLogs() },
                )

                AppRoute.SETTINGS -> SettingsScreen(
                    currentAccount = account,
                    state = settingsState,
                    onRefresh = { viewModel.loadSettings(forceRefresh = true) },
                    onToggleAllowAll = { viewModel.toggleAllowAllMode(it) },
                    onSaveTemplate = { viewModel.saveBaseFirewallTemplate(it) },
                    onSaveAccount = { id, email, name, role, st, perms ->
                        viewModel.saveAccount(id, email, name, role, st, perms)
                    },
                    onDeleteAccount = { viewModel.deleteAccount(it) },
                )

                AppRoute.ACCOUNT -> AccountScreen(
                    account = account,
                    serverUrl = serverUrl,
                    themeMode = session.themeMode,
                    onSetThemeMode = { viewModel.setThemeMode(it) },
                    onChangeServer = { viewModel.changeServer() },
                    onSignOutLocal = { viewModel.signOutLocal() },
                    onSignOutAll = { viewModel.signOutAllDevices() },
                )
            }
        }
    }

    if (confirmPublishOpen) {
        val count = draft.pendingActionCount
        val plural = if (count == 1) "" else "s"
        val allowAllNote = if (draft.allowAllMode) {
            "\n\nWarning: Allow All Mode is ON — all LAN devices will receive WAN access regardless of allowlist."
        } else {
            ""
        }
        ConfirmActionDialog(
            title = "Publish Config?",
            message = "Publishes $count pending draft action$plural as a new Published Config version for the router.$allowAllNote",
            confirmLabel = "Publish",
            onConfirm = {
                confirmPublishOpen = false
                viewModel.publishDraft()
            },
            onDismiss = { confirmPublishOpen = false },
        )
    }

    if (draftDrawer.open) {
        DraftHistoryBottomSheet(
            actions = draftDrawer.actions,
            loading = draftDrawer.loading,
            error = draftDrawer.error,
            onDismiss = { viewModel.closeDraftDrawer() },
            onRefresh = { viewModel.refreshDraftActions() },
        )
    }

    if (moreSheetOpen) {
        MoreMenuBottomSheet(
            items = listOf(
                MoreMenuItem("Router", "Heartbeat telemetry & sync logs", Icons.Outlined.Router) {
                    viewModel.navigate(AppRoute.ROUTER)
                },
                MoreMenuItem("Audit Log", "Operator mutation history", Icons.Outlined.ReceiptLong) {
                    viewModel.navigate(AppRoute.LOGS)
                },
                MoreMenuItem("Settings", "Allow All Mode, accounts & firewall template", Icons.Outlined.Settings) {
                    viewModel.navigate(AppRoute.SETTINGS)
                },
                MoreMenuItem("Account", "Profile, theme, Server Instance & sessions", Icons.Outlined.Person) {
                    viewModel.navigate(AppRoute.ACCOUNT)
                },
            ),
            onDismiss = { moreSheetOpen = false },
        )
    }
}
