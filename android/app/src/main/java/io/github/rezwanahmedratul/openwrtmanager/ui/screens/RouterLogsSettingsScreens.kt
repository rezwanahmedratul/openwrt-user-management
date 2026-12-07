package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.LogsUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.RouterUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.SettingsUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalOpenWrtColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RouterScreen(
    serverUrl: String,
    state: RouterUiState,
    onRefresh: () -> Unit,
    onSimulateSync: () -> Unit,
    onNotify: (String) -> Unit,
) {
    val c = LocalOpenWrtColors.current
    val clipboard = LocalClipboardManager.current

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item { ErrorBanner(state.error) }
            }

            val data = state.data
            if (state.loading && data == null) {
                item {
                    Box(Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp)
                    }
                }
                return@LazyColumn
            }

            if (data != null) {
                item(key = "telemetry") {
                    val hb = data.heartbeat
                    HairlineCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Router Telemetry", style = MaterialTheme.typography.titleMedium, color = c.ink)
                            Button(
                                onClick = onSimulateSync,
                                enabled = !state.simulating,
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            ) {
                                Text(if (state.simulating) "Syncing…" else "Simulate Sync", fontSize = 12.sp)
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        if (hb == null) {
                            Text("No Router Heartbeat recorded yet.", style = MaterialTheme.typography.bodySmall, color = c.inkMuted)
                        } else {
                            Text(
                                text = "OpenWrt ${hb.openwrtVersion.ifBlank { "unknown" }} · WAN ${hb.wanStatus}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = c.ink,
                            )
                            Text(
                                text = "Applied v${hb.configVersion} / Published v${data.latestPublished?.version ?: 0} · ${Formatters.relativeTime(hb.createdAt)}",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = MonoFontFamily,
                                color = c.inkMuted,
                            )
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = "Uptime ${Formatters.uptime(hb.uptime)} · CPU ${"%.0f".format(hb.cpuUsage)}% · RAM ${"%.0f".format(hb.memoryUsage)}% · Disk ${Formatters.kilobytes(hb.diskFree)} · ${hb.clientCount} leases",
                                style = MaterialTheme.typography.labelSmall,
                                fontFamily = MonoFontFamily,
                                color = c.inkSubtle,
                            )
                            if (!hb.lastError.isNullOrBlank()) {
                                Spacer(Modifier.height(6.dp))
                                Text("Last error: ${hb.lastError}", style = MaterialTheme.typography.bodySmall, color = c.statusErr)
                            }
                        }
                    }
                }

                item(key = "sync_snippet") {
                    val snippet = """
                        chmod +x /root/sync-config.sh
                        chmod 600 /root/openwrt-sync-env.sh

                        # /etc/crontabs/root
                        */5 * * * * . /root/openwrt-sync-env.sh && /root/sync-config.sh >> /tmp/sync-config.log 2>&1

                        # Test heartbeat
                        . /root/openwrt-sync-env.sh && /root/sync-config.sh heartbeat
                    """.trimIndent()
                    HairlineCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Router Setup Script", style = MaterialTheme.typography.titleMedium, color = c.ink)
                            TextButton(onClick = {
                                clipboard.setText(AnnotatedString(snippet))
                                onNotify("Copied setup script")
                            }) {
                                Text("Copy", color = c.inkMuted)
                            }
                        }
                        Text(
                            text = "Configured for $serverUrl",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.inkSubtle,
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = snippet,
                            fontFamily = MonoFontFamily,
                            fontSize = 11.sp,
                            color = c.inkMuted,
                        )
                    }
                }

                item(key = "sync_logs_header") {
                    Text(
                        text = "Router Sync Logs (${data.syncTotal})",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.ink,
                    )
                }

                if (data.syncLogs.isEmpty()) {
                    item { EmptyStateCard("No sync logs yet", "Run sync-config.sh on your router or tap Simulate Sync.") }
                } else {
                    items(data.syncLogs, key = { it.id }) { log ->
                        val color = when (log.status) {
                            SyncStatus.applied -> c.statusOk
                            SyncStatus.rolled_back -> c.statusWarn
                            SyncStatus.failed -> c.statusErr
                        }
                        HairlineCard(contentPadding = PaddingValues(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                StatusDotLabel(
                                    label = "v${log.version} · ${log.status.name}",
                                    dotColor = color,
                                )
                                Text(
                                    text = Formatters.relativeTime(log.createdAt),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.inkSubtle,
                                )
                            }
                            if (!log.error.isNullOrBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(log.error, style = MaterialTheme.typography.bodySmall, color = c.statusErr)
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuditLogsScreen(
    state: LogsUiState,
    onRefresh: () -> Unit,
    onFilterTarget: (String) -> Unit,
    onSearch: (String) -> Unit,
    onLoadMore: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    var searchDraft by remember(state.searchQuery) { mutableStateOf(state.searchQuery) }

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "search_bar") {
                OutlinedTextField(
                    value = searchDraft,
                    onValueChange = { searchDraft = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    placeholder = { Text("Search audit log actions or actors") },
                    trailingIcon = {
                        TextButton(onClick = { onSearch(searchDraft) }) { Text("Go") }
                    },
                    shape = RoundedCornerShape(12.dp),
                )
            }

            item(key = "type_filters") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("ALL", "DEVICE", "GROUP", "CONFIG", "ACCOUNT", "SETTINGS", "ROUTER").forEach { type ->
                        item {
                            FilterChip(
                                selected = state.targetType == type,
                                onClick = { onFilterTarget(type) },
                                label = { Text(type) },
                            )
                        }
                    }
                }
            }

            if (!state.error.isNullOrBlank()) {
                item { ErrorBanner(state.error) }
            }

            if (state.loading && state.items.isEmpty()) {
                item {
                    Box(Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp)
                    }
                }
            } else if (state.items.isEmpty()) {
                item { EmptyStateCard("No audit log entries", "Try clearing your search or target filter.") }
            } else {
                items(state.items, key = { it.id }) { log ->
                    HairlineCard(contentPadding = PaddingValues(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = log.action,
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = MonoFontFamily,
                                color = c.ink,
                            )
                            Text(
                                text = Formatters.relativeTime(log.createdAt),
                                style = MaterialTheme.typography.labelSmall,
                                color = c.inkSubtle,
                            )
                        }
                        Text(
                            text = "${log.actorName ?: log.actorLabel ?: "System"} · ${log.targetType}",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.inkMuted,
                        )
                    }
                }

                if (state.items.size < state.total) {
                    item(key = "load_more") {
                        OutlinedButton(
                            onClick = onLoadMore,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Text("Load More (${state.items.size}/${state.total})", color = c.ink)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    currentAccount: Account,
    state: SettingsUiState,
    onRefresh: () -> Unit,
    onToggleAllowAll: (Boolean) -> Unit,
    onSaveTemplate: (String) -> Unit,
    onSaveAccount: suspend (
        editingId: String?,
        email: String,
        name: String,
        role: AccountRole,
        status: AccountStatus,
        permissions: List<GroupPermissionInput>,
    ) -> Result<Account>,
    onDeleteAccount: (Account) -> Unit,
) {
    val c = LocalOpenWrtColors.current
    var templateDraft by remember(state.settings?.baseFirewallTemplate) {
        mutableStateOf(state.settings?.baseFirewallTemplate.orEmpty())
    }
    var editingAccount by remember { mutableStateOf<Account?>(null) }
    var showAccountSheet by remember { mutableStateOf(false) }
    var deletingAccount by remember { mutableStateOf<Account?>(null) }
    var confirmEnableAllowAll by remember { mutableStateOf(false) }

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item { ErrorBanner(state.error) }
            }

            if (state.loading && state.settings == null) {
                item {
                    Box(Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp)
                    }
                }
                return@LazyColumn
            }

            state.settings?.let { settings ->
                item(key = "allow_all") {
                    HairlineCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                                Text("Allow All Mode", style = MaterialTheme.typography.titleMedium, color = c.ink)
                                Text(
                                    "Grants WAN internet access to all LAN devices regardless of allowlist.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = c.inkMuted,
                                )
                            }
                            Switch(
                                checked = settings.allowAllMode,
                                enabled = !state.savingSettings,
                                onCheckedChange = { next ->
                                    if (next) {
                                        confirmEnableAllowAll = true
                                    } else {
                                        onToggleAllowAll(false)
                                    }
                                },
                            )
                        }
                    }
                }

                item(key = "accounts_header") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Accounts (${state.accounts.size})", style = MaterialTheme.typography.titleMedium, color = c.ink)
                        Button(
                            onClick = {
                                editingAccount = null
                                showAccountSheet = true
                            },
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Text("Invite", fontSize = 12.sp)
                        }
                    }
                }

                items(state.accounts, key = { it.id }) { acc ->
                    val isSelf = acc.id == currentAccount.id
                    HairlineCard(contentPadding = PaddingValues(14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = acc.name + if (isSelf) " (You)" else "",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = c.ink,
                                )
                                Text(acc.email, style = MaterialTheme.typography.bodySmall, fontFamily = MonoFontFamily, color = c.inkMuted)
                                Text(
                                    text = "${Rbac.roleLabel(acc.role)} · ${acc.status.name}" +
                                        if (acc.role != AccountRole.ADMIN) " · ${acc.groupPermissions.size} groups" else "",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (acc.status == AccountStatus.ACTIVE) c.inkSubtle else c.statusWarn,
                                )
                            }
                            Row {
                                IconButton(onClick = {
                                    editingAccount = acc
                                    showAccountSheet = true
                                }) {
                                    Icon(Icons.Outlined.Edit, contentDescription = "Edit account", tint = c.inkMuted)
                                }
                                if (!isSelf) {
                                    IconButton(onClick = { deletingAccount = acc }) {
                                        Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete account", tint = c.statusErr)
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "template") {
                    val dirty = templateDraft != settings.baseFirewallTemplate
                    HairlineCard {
                        Text("Base Firewall Template", style = MaterialTheme.typography.titleMedium, color = c.ink)
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = templateDraft,
                            onValueChange = { templateDraft = it },
                            modifier = Modifier.fillMaxWidth().height(200.dp),
                            textStyle = LocalTextStyle.current.copy(fontFamily = MonoFontFamily, fontSize = 12.sp),
                            shape = RoundedCornerShape(12.dp),
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { templateDraft = settings.baseFirewallTemplate },
                                enabled = dirty && !state.savingSettings,
                                shape = RoundedCornerShape(10.dp),
                            ) {
                                Text("Reset", color = c.inkMuted)
                            }
                            Button(
                                onClick = { onSaveTemplate(templateDraft) },
                                enabled = dirty && !state.savingSettings,
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
                            ) {
                                Text(if (state.savingSettings) "Saving…" else "Save to Draft")
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAccountSheet) {
        AccountEditorBottomSheet(
            editing = editingAccount,
            groups = state.groups,
            onSave = onSaveAccount,
            onDismiss = { showAccountSheet = false },
        )
    }

    deletingAccount?.let { target ->
        ConfirmActionDialog(
            title = "Delete ${target.email}?",
            message = "Removes this account permanently while preserving historical Audit Logs and Published Configs.",
            confirmLabel = "Delete Account",
            isDestructive = true,
            onConfirm = {
                onDeleteAccount(target)
                deletingAccount = null
            },
            onDismiss = { deletingAccount = null },
        )
    }

    if (confirmEnableAllowAll) {
        ConfirmActionDialog(
            title = "Enable Allow All Mode?",
            message = "Grants WAN internet access to all LAN devices regardless of individual allowlist state once published.",
            confirmLabel = "Enable Allow All",
            isDestructive = true,
            onConfirm = {
                confirmEnableAllowAll = false
                onToggleAllowAll(true)
            },
            onDismiss = { confirmEnableAllowAll = false },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AccountEditorBottomSheet(
    editing: Account?,
    groups: List<Group>,
    onSave: suspend (
        editingId: String?,
        email: String,
        name: String,
        role: AccountRole,
        status: AccountStatus,
        permissions: List<GroupPermissionInput>,
    ) -> Result<Account>,
    onDismiss: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    val scope = rememberCoroutineScope()

    var email by remember(editing) { mutableStateOf(editing?.email.orEmpty()) }
    var name by remember(editing) { mutableStateOf(editing?.name.orEmpty()) }
    var role by remember(editing) { mutableStateOf(editing?.role ?: AccountRole.MEMBER) }
    var status by remember(editing) { mutableStateOf(editing?.status ?: AccountStatus.ACTIVE) }
    var permMap by remember(editing) {
        mutableStateOf<Map<String, PermissionLevel>>(
            editing?.groupPermissions?.associate { it.groupId to it.permission }.orEmpty()
        )
    }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        contentColor = c.ink,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = if (editing == null) "Invite Account" else "Edit Account",
                style = MaterialTheme.typography.titleMedium,
                color = c.ink,
            )

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                enabled = editing == null,
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Google Email") },
                shape = RoundedCornerShape(12.dp),
            )
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Display Name") },
                shape = RoundedCornerShape(12.dp),
            )

            Text("Role", style = MaterialTheme.typography.labelMedium, color = c.inkMuted)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AccountRole.entries.forEach { r ->
                    FilterChip(
                        selected = role == r,
                        onClick = { role = r },
                        label = { Text(Rbac.roleLabel(r)) },
                    )
                }
            }

            if (editing != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Account Active", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                    Switch(
                        checked = status == AccountStatus.ACTIVE,
                        onCheckedChange = { status = if (it) AccountStatus.ACTIVE else AccountStatus.DISABLED },
                    )
                }
            }

            if (role != AccountRole.ADMIN) {
                Text("Group Permissions", style = MaterialTheme.typography.labelMedium, color = c.inkMuted)
                groups.forEach { g ->
                    val current = permMap[g.id]
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(g.name, style = MaterialTheme.typography.bodyMedium, color = c.ink, modifier = Modifier.weight(1f))
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            FilterChip(
                                selected = current == null,
                                onClick = { permMap = permMap - g.id },
                                label = { Text("None") },
                            )
                            FilterChip(
                                selected = current == PermissionLevel.VIEW,
                                onClick = { permMap = permMap + (g.id to PermissionLevel.VIEW) },
                                label = { Text("View") },
                            )
                            FilterChip(
                                selected = current == PermissionLevel.MANAGE,
                                onClick = { permMap = permMap + (g.id to PermissionLevel.MANAGE) },
                                label = { Text("Manage") },
                            )
                        }
                    }
                }
            }

            if (!error.isNullOrBlank()) ErrorBanner(error!!)

            Button(
                onClick = {
                    if (editing == null && !email.contains("@")) {
                        error = "Enter a valid Google email address."
                        return@Button
                    }
                    scope.launch {
                        saving = true
                        error = null
                        val perms: List<GroupPermissionInput> = if (role == AccountRole.ADMIN) {
                            emptyList()
                        } else {
                            permMap.entries.map { GroupPermissionInput(it.key, it.value) }
                        }
                        val res = onSave(editing?.id, email.trim(), name.trim(), role, status, perms)
                        saving = false
                        res.onSuccess { onDismiss() }
                            .onFailure { error = it.message ?: "Unable to save account." }
                    }
                },
                enabled = !saving,
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
            ) {
                Text(if (saving) "Saving…" else if (editing == null) "Send Invite" else "Save Changes")
            }
        }
    }
}

@Composable
fun AccountScreen(
    account: Account,
    serverUrl: String,
    themeMode: ThemeMode,
    onSetThemeMode: (ThemeMode) -> Unit,
    onChangeServer: () -> Unit,
    onSignOutLocal: () -> Unit,
    onSignOutAll: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    var confirmSignOutAll by remember { mutableStateOf(false) }
    var confirmChangeServer by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "identity") {
            val initials = remember(account.name) {
                account.name
                    .split(" ")
                    .filter { it.isNotBlank() }
                    .mapNotNull { it.firstOrNull()?.uppercaseChar() }
                    .joinToString("")
                    .take(2)
                    .ifEmpty { "OP" }
            }
            HairlineCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .background(c.surface2)
                            .border(1.dp, c.hairline, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = initials,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = c.ink,
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(account.name, style = MaterialTheme.typography.titleMedium, color = c.ink)
                        Text(account.email, style = MaterialTheme.typography.bodySmall, fontFamily = MonoFontFamily, color = c.inkMuted)
                    }
                    Text(
                        text = Rbac.roleLabel(account.role),
                        style = MaterialTheme.typography.labelMedium,
                        color = c.inkSubtle,
                    )
                }
            }
        }

        item(key = "access") {
            HairlineCard {
                Text("Access Scope", style = MaterialTheme.typography.titleMedium, color = c.ink)
                Spacer(Modifier.height(6.dp))
                if (Rbac.isAdmin(account)) {
                    Text("Full admin access across all groups, Ungrouped devices, and router configs.", style = MaterialTheme.typography.bodySmall, color = c.inkMuted)
                } else if (account.groupPermissions.isEmpty()) {
                    Text("No groups assigned.", style = MaterialTheme.typography.bodySmall, color = c.inkMuted)
                } else {
                    account.groupPermissions.forEach { perm ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(perm.groupName ?: perm.groupId, style = MaterialTheme.typography.bodyMedium, color = c.ink)
                            Text(perm.permission.name, style = MaterialTheme.typography.labelSmall, fontFamily = MonoFontFamily, color = c.inkMuted)
                        }
                    }
                }
            }
        }

        item(key = "appearance") {
            HairlineCard {
                Text("Appearance", style = MaterialTheme.typography.titleMedium, color = c.ink)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(ThemeMode.SYSTEM to "System", ThemeMode.DARK to "Dark", ThemeMode.LIGHT to "Light").forEach { (mode, label) ->
                        FilterChip(
                            selected = themeMode == mode,
                            onClick = { onSetThemeMode(mode) },
                            label = { Text(label) },
                        )
                    }
                }
            }
        }

        item(key = "server_instance") {
            HairlineCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Server Instance", style = MaterialTheme.typography.titleMedium, color = c.ink)
                        Text(serverUrl, style = MaterialTheme.typography.bodySmall, fontFamily = MonoFontFamily, color = c.inkMuted)
                    }
                    TextButton(onClick = { confirmChangeServer = true }) {
                        Text("Change", color = c.ink)
                    }
                }
            }
        }

        item(key = "sessions") {
            HairlineCard {
                Text("Session", style = MaterialTheme.typography.titleMedium, color = c.ink)
                Spacer(Modifier.height(4.dp))
                Text(
                    "Sign Out clears only this Android device. Sign Out All Devices revokes every desktop and mobile session immediately.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.inkMuted,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedButton(
                    onClick = onSignOutLocal,
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(Icons.Outlined.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sign Out", color = c.ink)
                }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = { confirmSignOutAll = true },
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(Icons.Outlined.GppBad, contentDescription = null, tint = c.statusErr, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sign Out All Devices", color = c.statusErr)
                }
            }
        }
    }

    if (confirmSignOutAll) {
        ConfirmActionDialog(
            title = "Sign out all devices?",
            message = "Immediately revokes every browser and Android session for ${account.email}.",
            confirmLabel = "Revoke All",
            isDestructive = true,
            onConfirm = {
                confirmSignOutAll = false
                onSignOutAll()
            },
            onDismiss = { confirmSignOutAll = false },
        )
    }

    if (confirmChangeServer) {
        ConfirmActionDialog(
            title = "Change Server Instance?",
            message = "Signs out of this device and clears cached data so you can connect to another Vercel URL.",
            confirmLabel = "Change Server",
            onConfirm = {
                confirmChangeServer = false
                onChangeServer()
            },
            onDismiss = { confirmChangeServer = false },
        )
    }
}
