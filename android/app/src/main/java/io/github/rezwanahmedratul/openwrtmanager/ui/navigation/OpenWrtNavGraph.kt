package io.github.rezwanahmedratul.openwrtmanager.ui.navigation

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Router
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import io.github.rezwanahmedratul.openwrtmanager.data.AuthPhase
import io.github.rezwanahmedratul.openwrtmanager.domain.Rbac
import io.github.rezwanahmedratul.openwrtmanager.ui.AppRoute
import io.github.rezwanahmedratul.openwrtmanager.ui.MainViewModel
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import kotlinx.coroutines.launch

object NavRoutes {
    const val BOOTING = "booting"
    const val CONNECT_SERVER = "connect_server"
    const val SIGN_IN = "sign_in"
    const val OVERVIEW = "overview"
    const val DEVICES = "devices"
    const val CONFIG = "config"
    const val ROUTER = "router"
    const val LOGS = "audit_log"
    const val SETTINGS = "settings"
    const val ACCOUNT = "account"

    fun fromAppRoute(route: AppRoute): String = when (route) {
        AppRoute.OVERVIEW -> OVERVIEW
        AppRoute.DEVICES -> DEVICES
        AppRoute.CONFIG -> CONFIG
        AppRoute.ROUTER -> ROUTER
        AppRoute.LOGS -> LOGS
        AppRoute.SETTINGS -> SETTINGS
        AppRoute.ACCOUNT -> ACCOUNT
    }

    fun toAppRoute(route: String?): AppRoute? = when (route) {
        OVERVIEW -> AppRoute.OVERVIEW
        DEVICES -> AppRoute.DEVICES
        CONFIG -> AppRoute.CONFIG
        ROUTER -> AppRoute.ROUTER
        LOGS -> AppRoute.LOGS
        SETTINGS -> AppRoute.SETTINGS
        ACCOUNT -> AppRoute.ACCOUNT
        else -> null
    }
}

@Composable
fun OpenWrtNavRoot(
    viewModel: MainViewModel,
    onLaunchSignInBrowser: (String) -> Unit,
) {
    val c = LocalStitchColors.current
    val navController = rememberNavController()
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    val session by viewModel.session.collectAsStateWithLifecycle()
    val onboardingLoading by viewModel.onboardingLoading.collectAsStateWithLifecycle()
    val onboardingError by viewModel.onboardingError.collectAsStateWithLifecycle()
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

    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentDest = backStackEntry?.destination?.route
    val currentAppRoute = NavRoutes.toAppRoute(currentDest)

    // Synchronize authPhase transitions with Jetpack Navigation back stack
    LaunchedEffect(session.authPhase) {
        val target = when (session.authPhase) {
            AuthPhase.BOOTING -> NavRoutes.BOOTING
            AuthPhase.NEEDS_SERVER -> NavRoutes.CONNECT_SERVER
            AuthPhase.NEEDS_SIGN_IN -> NavRoutes.SIGN_IN
            AuthPhase.AUTHENTICATED -> {
                if (currentAppRoute != null) return@LaunchedEffect
                NavRoutes.OVERVIEW
            }
        }
        if (currentDest != target) {
            navController.navigate(target) {
                popUpTo(navController.graph.findStartDestination().id) {
                    inclusive = true
                }
                launchSingleTop = true
            }
            if (target == NavRoutes.OVERVIEW) {
                viewModel.navigate(AppRoute.OVERVIEW)
            }
        }
    }

    // Keep MainViewModel activeRoute and data loading synchronized with NavController destination
    LaunchedEffect(currentAppRoute, session.authPhase) {
        if (session.authPhase == AuthPhase.AUTHENTICATED && currentAppRoute != null) {
            if (viewModel.activeRoute.value != currentAppRoute) {
                viewModel.navigate(currentAppRoute)
            }
        }
    }

    LaunchedEffect(Unit) {
        viewModel.snackbar.collect { msg ->
            snackbarHostState.showSnackbar(msg, duration = SnackbarDuration.Short)
        }
    }

    val account = session.account
    val isAuthenticatedDest = session.authPhase == AuthPhase.AUTHENTICATED && account != null && currentAppRoute != null
    val isAdmin = account != null && Rbac.isAdmin(account)
    val canPublish = account != null && Rbac.canPublish(account)
    val draft = session.draftState
    val hasDraftActions = draft.canUndo || draft.canRedo || draft.pendingActionCount > 0 || draft.hasUnpublishedChanges

    fun navigateTopTab(route: AppRoute) {
        if (account == null) return
        val adminOnly = route in setOf(AppRoute.CONFIG, AppRoute.ROUTER, AppRoute.LOGS, AppRoute.SETTINGS)
        if (adminOnly && !Rbac.isAdmin(account)) return
        val dest = NavRoutes.fromAppRoute(route)
        if (currentDest == dest) return
        viewModel.navigate(route)
        navController.navigate(dest) {
            popUpTo(NavRoutes.OVERVIEW) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    fun navigateSecondary(route: AppRoute) {
        if (account == null) return
        val adminOnly = route in setOf(AppRoute.CONFIG, AppRoute.ROUTER, AppRoute.LOGS, AppRoute.SETTINGS)
        if (adminOnly && !Rbac.isAdmin(account)) return
        val dest = NavRoutes.fromAppRoute(route)
        if (currentDest == dest) return
        viewModel.navigate(route)
        navController.navigate(dest) {
            launchSingleTop = true
        }
    }

    fun navigateBackToOverviewOrPop(nav: NavHostController) {
        if (!nav.popBackStack()) {
            navigateTopTab(AppRoute.OVERVIEW)
        }
    }

    Scaffold(
        containerColor = c.canvas,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            if (isAuthenticatedDest && currentAppRoute != null) {
                val useBackHeader = currentAppRoute in setOf(
                    AppRoute.ROUTER,
                    AppRoute.LOGS,
                    AppRoute.SETTINGS,
                ) || (currentAppRoute == AppRoute.ACCOUNT && isAdmin)

                if (useBackHeader) {
                    val backTitle = when (currentAppRoute) {
                        AppRoute.ROUTER -> "Router Telemetry"
                        AppRoute.LOGS -> "Audit Log"
                        AppRoute.SETTINGS -> "Settings"
                        AppRoute.ACCOUNT -> "Account & Preferences"
                        else -> ""
                    }
                    StitchBackTopBar(
                        title = backTitle,
                        onBack = { navigateBackToOverviewOrPop(navController) },
                    )
                } else {
                    val mainTitle = when (currentAppRoute) {
                        AppRoute.OVERVIEW -> "Overview"
                        AppRoute.DEVICES -> "Devices"
                        AppRoute.CONFIG -> "Config"
                        AppRoute.ACCOUNT -> "Account & Preferences"
                        else -> "Overview"
                    }
                    val showDraftControls = canPublish && currentAppRoute in setOf(
                        AppRoute.OVERVIEW,
                        AppRoute.DEVICES,
                        AppRoute.CONFIG,
                    )
                    StitchTopBar(
                        title = mainTitle,
                        showDraftControls = showDraftControls,
                        hasDraftActions = hasDraftActions,
                        hasUnpublishedChanges = draft.hasUnpublishedChanges,
                        canUndo = draft.canUndo,
                        canRedo = draft.canRedo,
                        busyAction = busyAction,
                        onHistoryClick = { viewModel.openDraftDrawer() },
                        onUndo = { viewModel.undoDraft() },
                        onRedo = { viewModel.redoDraft() },
                        onPublish = { confirmPublishOpen = true },
                    )
                }
            }
        },
        bottomBar = {
            if (isAuthenticatedDest && currentAppRoute != null) {
                StitchBottomBar(
                    isAdmin = isAdmin,
                    activeRoute = currentAppRoute,
                    moreSheetOpen = moreSheetOpen,
                    onSelectRoute = { navigateTopTab(it) },
                    onOpenMore = { moreSheetOpen = true },
                )
            }
        },
    ) { padding ->
        NavHost(
            navController = navController,
            startDestination = NavRoutes.BOOTING,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            composable(NavRoutes.BOOTING) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(c.canvas),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(strokeWidth = 2.dp, color = c.primary)
                }
            }

            composable(NavRoutes.CONNECT_SERVER) {
                ConnectServerScreen(
                    loading = onboardingLoading,
                    error = onboardingError,
                    onConnect = { viewModel.connectServer(it) },
                )
            }

            composable(NavRoutes.SIGN_IN) {
                SignInScreen(
                    serverUrl = session.serverUrl.orEmpty(),
                    loading = onboardingLoading,
                    bannerMessage = session.authBannerMessage,
                    error = onboardingError,
                    onStartGoogleSignIn = { viewModel.startGoogleSignIn(onLaunchSignInBrowser) },
                    onChangeServer = { viewModel.changeServer() },
                )
            }

            composable(NavRoutes.OVERVIEW) {
                val acc = account ?: return@composable
                OverviewScreen(
                    account = acc,
                    state = overviewState,
                    draftState = draft,
                    onRefresh = { viewModel.loadOverview(forceRefresh = true) },
                    onToggleGroup = { g, en -> viewModel.toggleGroupFromOverview(g, en) },
                    onOpenDevices = { groupId ->
                        viewModel.setDeviceGroupFilter(groupId)
                        navigateTopTab(AppRoute.DEVICES)
                    },
                )
            }

            composable(NavRoutes.DEVICES) {
                val acc = account ?: return@composable
                DevicesScreen(
                    account = acc,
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
            }

            composable(NavRoutes.CONFIG) {
                if (!isAdmin) return@composable
                ConfigScreen(
                    state = configState,
                    onRefresh = { viewModel.loadConfig(forceRefresh = true) },
                    onInspectVersion = { viewModel.inspectVersion(it) },
                    onClearInspectVersion = { viewModel.clearInspectedVersion() },
                    onApplyVersion = { viewModel.applyConfigVersion(it) },
                    onNotify = { msg -> scope.launch { snackbarHostState.showSnackbar(msg) } },
                )
            }

            composable(NavRoutes.ROUTER) {
                if (!isAdmin) return@composable
                RouterScreen(
                    serverUrl = session.serverUrl.orEmpty(),
                    state = routerState,
                    onRefresh = { viewModel.loadRouter(forceRefresh = true) },
                    onSimulateSync = { viewModel.simulateRouterSync() },
                    onNotify = { msg -> scope.launch { snackbarHostState.showSnackbar(msg) } },
                )
            }

            composable(NavRoutes.LOGS) {
                if (!isAdmin) return@composable
                AuditLogScreen(
                    state = logsState,
                    onRefresh = { viewModel.loadLogs(forceRefresh = true, resetOffset = true) },
                    onFilterTarget = { viewModel.loadLogs(forceRefresh = true, resetOffset = true, targetType = it) },
                    onSearch = { viewModel.loadLogs(forceRefresh = true, resetOffset = true, searchQuery = it) },
                    onLoadMore = { viewModel.loadMoreLogs() },
                )
            }

            composable(NavRoutes.SETTINGS) {
                val acc = account ?: return@composable
                if (!isAdmin) return@composable
                SettingsScreen(
                    currentAccount = acc,
                    state = settingsState,
                    onRefresh = { viewModel.loadSettings(forceRefresh = true) },
                    onToggleAllowAll = { viewModel.toggleAllowAllMode(it) },
                    onSaveTemplate = { viewModel.saveBaseFirewallTemplate(it) },
                    onSaveAccount = { id, email, name, role, st, perms ->
                        viewModel.saveAccount(id, email, name, role, st, perms)
                    },
                    onDeleteAccount = { viewModel.deleteAccount(it) },
                    onNotify = { msg -> scope.launch { snackbarHostState.showSnackbar(msg) } },
                )
            }

            composable(NavRoutes.ACCOUNT) {
                val acc = account ?: return@composable
                AccountScreen(
                    account = acc,
                    serverUrl = session.serverUrl.orEmpty(),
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

    if (moreSheetOpen && account != null) {
        MoreMenuBottomSheet(
            account = account,
            items = listOf(
                MoreMenuItem("Router Telemetry", "Sync logs, resources & setup script", Icons.Outlined.Router) {
                    navigateSecondary(AppRoute.ROUTER)
                },
                MoreMenuItem("Audit Log", "Device, group & config activity", Icons.Outlined.History) {
                    navigateSecondary(AppRoute.LOGS)
                },
                MoreMenuItem("Settings", "Allow All mode, accounts & template", Icons.Outlined.Settings) {
                    navigateSecondary(AppRoute.SETTINGS)
                },
            ),
            onOpenAccount = { navigateSecondary(AppRoute.ACCOUNT) },
            onDismiss = { moreSheetOpen = false },
        )
    }
}
