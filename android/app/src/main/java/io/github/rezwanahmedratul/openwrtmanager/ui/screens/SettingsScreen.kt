package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PowerSettingsNew
import androidx.compose.material.icons.outlined.RestartAlt
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.SettingsUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.AccountEditorDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    currentAccount: Account,
    state: SettingsUiState,
    onRefresh: () -> Unit,
    onToggleAllowAll: (Boolean) -> Unit,
    onStageAllowAllDuration: (AllowAllDurationUnit, Int) -> Unit,
    onStageAllowAllUntil: (String) -> Unit,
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
    onNotify: (String) -> Unit,
    onRequestReboot: () -> Unit = {},
    onCancelReboot: () -> Unit = {},
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val cs = MaterialTheme.colorScheme
    val clipboard = LocalClipboardManager.current
    val isAdmin = Rbac.isAdmin(currentAccount)
    val canReboot = Rbac.canRebootRouter(currentAccount)

    var templateDraft by remember(state.settings?.baseFirewallTemplate) {
        mutableStateOf(state.settings?.baseFirewallTemplate.orEmpty())
    }
    var editingAccount by remember { mutableStateOf<Account?>(null) }
    var showAccountDialog by remember { mutableStateOf(false) }
    var deletingAccount by remember { mutableStateOf<Account?>(null) }
    var confirmEnableAllowAll by remember { mutableStateOf(false) }
    var confirmRebootRouter by remember { mutableStateOf(false) }

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            if (state.loading && isAdmin && state.settings == null) {
                item(key = "loading") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(s.xl),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(strokeWidth = 2.5.dp, color = cs.primary)
                    }
                }
                return@LazyColumn
            }

            // Access Control section (component owned by Theme/Components thread)
            item(key = "allow_all") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = "ACCESS CONTROL",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = cs.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 4.dp),
                    )
                    AccessControlCard(
                        currentAccount = currentAccount,
                        accessControl = state.accessControl,
                        pendingDuration = state.pendingAllowAllDuration,
                        saving = state.savingSettings,
                        onToggleIndefinite = if (isAdmin) {
                            { next ->
                                if (next) {
                                    confirmEnableAllowAll = true
                                } else {
                                    onToggleAllowAll(false)
                                }
                            }
                        } else null,
                        onStageDuration = onStageAllowAllDuration,
                        onStageUntil = onStageAllowAllUntil,
                        onTurnOff = { onToggleAllowAll(false) },
                    )
                }
            }

            if (isAdmin) {
                state.settings?.let { settings ->
                    // ADMIN Accounts section (canonical Admin / Manager / Member badges)
                    item(key = "accounts") {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "ACCOUNTS (${state.accounts.size})",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = cs.onSurfaceVariant,
                                )
                                Button(
                                    onClick = {
                                        editingAccount = null
                                        showAccountDialog = true
                                    },
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = cs.primaryContainer,
                                        contentColor = cs.onPrimaryContainer,
                                    ),
                                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                                    modifier = Modifier.height(34.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.PersonAdd,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text("Invite", style = MaterialTheme.typography.labelMedium)
                                }
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                state.accounts.forEach { acc ->
                                    val isSelf = acc.id == currentAccount.id
                                    val roleBg = when (acc.role) {
                                        AccountRole.ADMIN -> cs.tertiaryContainer
                                        AccountRole.MANAGER -> cs.primaryContainer
                                        AccountRole.MEMBER -> cs.surfaceContainerHighest
                                    }
                                    val roleFg = when (acc.role) {
                                        AccountRole.ADMIN -> cs.onTertiaryContainer
                                        AccountRole.MANAGER -> cs.onPrimaryContainer
                                        AccountRole.MEMBER -> cs.onSurfaceVariant
                                    }
                                    Surface(
                                        modifier = Modifier.fillMaxWidth(),
                                        shape = RoundedCornerShape(24.dp),
                                        color = cs.surfaceContainer,
                                        tonalElevation = 0.dp,
                                    ) {
                                        Column(
                                            modifier = Modifier.padding(16.dp),
                                            verticalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                InitialsAvatar(
                                                    name = acc.name,
                                                    size = 44.dp,
                                                    textStyle = MaterialTheme.typography.titleMedium,
                                                    avatarUrl = acc.avatarUrl,
                                                )
                                                Column(
                                                    modifier = Modifier.weight(1f),
                                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                                ) {
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                    ) {
                                                        Text(
                                                            text = acc.name,
                                                            style = MaterialTheme.typography.titleMedium,
                                                            color = cs.onSurface,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                            modifier = Modifier.weight(1f, fill = false),
                                                        )
                                                        if (isSelf) {
                                                            Surface(
                                                                shape = CircleShape,
                                                                color = cs.surfaceContainerHighest,
                                                            ) {
                                                                Text(
                                                                    text = "You",
                                                                    style = MaterialTheme.typography.labelSmall,
                                                                    color = cs.onSurfaceVariant,
                                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                                                )
                                                            }
                                                        }
                                                    }
                                                    Text(
                                                        text = acc.email,
                                                        style = StitchMonoText.xs,
                                                        color = cs.onSurfaceVariant,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    if (acc.status != AccountStatus.ACTIVE) {
                                                        Text(
                                                            text = "Disabled",
                                                            style = MaterialTheme.typography.labelSmall,
                                                            color = c.warning,
                                                        )
                                                    }
                                                }
                                            }

                                            HorizontalDivider(
                                                color = cs.outlineVariant.copy(alpha = 0.45f),
                                                thickness = 1.dp,
                                            )

                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Surface(
                                                    shape = CircleShape,
                                                    color = roleBg,
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                                    ) {
                                                        if (acc.role == AccountRole.ADMIN) {
                                                            Icon(
                                                                imageVector = Icons.Outlined.Shield,
                                                                contentDescription = null,
                                                                tint = roleFg,
                                                                modifier = Modifier.size(13.dp),
                                                            )
                                                        }
                                                        Text(
                                                            text = Rbac.roleLabel(acc.role),
                                                            style = MaterialTheme.typography.labelSmall,
                                                            color = roleFg,
                                                        )
                                                    }
                                                }

                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    Button(
                                                        onClick = {
                                                            editingAccount = acc
                                                            showAccountDialog = true
                                                        },
                                                        shape = CircleShape,
                                                        colors = ButtonDefaults.buttonColors(
                                                            containerColor = cs.surfaceContainerHighest,
                                                            contentColor = cs.onSurface,
                                                        ),
                                                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                                        modifier = Modifier.height(34.dp),
                                                    ) {
                                                        Icon(
                                                            imageVector = Icons.Outlined.Edit,
                                                            contentDescription = null,
                                                            modifier = Modifier.size(14.dp),
                                                        )
                                                        Spacer(Modifier.width(4.dp))
                                                        Text("Manage", style = MaterialTheme.typography.labelMedium)
                                                    }
                                                    if (!isSelf) {
                                                        Box(
                                                            modifier = Modifier
                                                                .size(34.dp)
                                                                .clip(CircleShape)
                                                                .background(cs.errorContainer)
                                                                .clickable { deletingAccount = acc },
                                                            contentAlignment = Alignment.Center,
                                                        ) {
                                                            Icon(
                                                                imageVector = Icons.Outlined.DeleteOutline,
                                                                contentDescription = "Delete account",
                                                                tint = cs.error,
                                                                modifier = Modifier.size(17.dp),
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // ADMIN Base Firewall Template section
                    item(key = "template") {
                        val dirty = templateDraft != settings.baseFirewallTemplate
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "BASE FIREWALL TEMPLATE",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = cs.onSurfaceVariant,
                                )
                                Button(
                                    onClick = { templateDraft = settings.baseFirewallTemplate },
                                    enabled = dirty && !state.savingSettings,
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = cs.surfaceContainerHigh,
                                        contentColor = cs.onSurface,
                                        disabledContainerColor = cs.surfaceContainer,
                                        disabledContentColor = cs.onSurfaceVariant.copy(alpha = 0.5f),
                                    ),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                    modifier = Modifier.height(32.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.RestartAlt,
                                        contentDescription = null,
                                        modifier = Modifier.size(15.dp),
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text("Reset", style = MaterialTheme.typography.labelMedium)
                                }
                            }

                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(24.dp),
                                color = cs.surfaceContainer,
                                tonalElevation = 0.dp,
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(
                                                text = "Base Firewall Config",
                                                style = MaterialTheme.typography.titleMedium,
                                                color = cs.onSurface,
                                            )
                                            Text(
                                                text = "/etc/config/firewall",
                                                style = StitchMonoText.xs,
                                                color = cs.onSurfaceVariant,
                                            )
                                        }
                                        Box(
                                            modifier = Modifier
                                                .size(36.dp)
                                                .clip(CircleShape)
                                                .background(cs.surfaceContainerHigh)
                                                .clickable {
                                                    clipboard.setText(AnnotatedString(templateDraft))
                                                    onNotify("Copied firewall template")
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                imageVector = Icons.Outlined.ContentCopy,
                                                contentDescription = "Copy template",
                                                tint = cs.onSurfaceVariant,
                                                modifier = Modifier.size(18.dp),
                                            )
                                        }
                                    }

                                    BasicTextField(
                                        value = templateDraft,
                                        onValueChange = { templateDraft = it },
                                        textStyle = StitchMonoText.sm.copy(color = cs.onSurface),
                                        cursorBrush = SolidColor(cs.primary),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(min = 180.dp)
                                            .clip(RoundedCornerShape(16.dp))
                                            .background(cs.surfaceContainerLowest)
                                            .padding(14.dp),
                                    )

                                    Button(
                                        onClick = { onSaveTemplate(templateDraft) },
                                        enabled = dirty && !state.savingSettings,
                                        shape = CircleShape,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = cs.primaryContainer,
                                            contentColor = cs.onPrimaryContainer,
                                            disabledContainerColor = cs.surfaceContainerHighest,
                                            disabledContentColor = cs.onSurfaceVariant.copy(alpha = 0.55f),
                                        ),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(48.dp),
                                    ) {
                                        Text(
                                            text = if (state.savingSettings) "Saving…" else "Save Template",
                                            style = MaterialTheme.typography.labelLarge,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // System section (Router Reboot for ADMIN and MANAGE MANAGER)
            if (canReboot) {
                item(key = "system_reboot") {
                    val pending = state.pendingReboot
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(
                            text = "SYSTEM",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = cs.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )

                        if (pending != null) {
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(24.dp),
                                color = c.warningContainer,
                                tonalElevation = 0.dp,
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.Top,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(40.dp)
                                                .clip(CircleShape)
                                                .background(c.warning.copy(alpha = 0.2f)),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                imageVector = Icons.Outlined.Schedule,
                                                contentDescription = null,
                                                tint = c.onWarningContainer,
                                                modifier = Modifier.size(20.dp),
                                            )
                                        }
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Text(
                                                text = "Reboot queued — waiting for router",
                                                style = MaterialTheme.typography.titleMedium,
                                                color = c.onWarningContainer,
                                            )
                                            val requester = pending.requestedByName?.takeIf { it.isNotBlank() } ?: "Operator"
                                            val expiry = if (pending.expiresAt.isNotBlank()) {
                                                Formatters.dateTime12h(pending.expiresAt)
                                            } else {
                                                "—"
                                            }
                                            Text(
                                                text = "Requested by $requester · Expires $expiry",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = c.onWarningContainer.copy(alpha = 0.85f),
                                            )
                                        }
                                    }

                                    Button(
                                        onClick = onCancelReboot,
                                        enabled = !state.rebootBusy,
                                        shape = CircleShape,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = cs.surfaceContainer,
                                            contentColor = cs.onSurface,
                                            disabledContainerColor = cs.surfaceContainer.copy(alpha = 0.6f),
                                            disabledContentColor = cs.onSurfaceVariant,
                                        ),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(48.dp),
                                    ) {
                                        Text(
                                            text = if (state.rebootBusy) "Cancelling…" else "Cancel Reboot",
                                            style = MaterialTheme.typography.labelLarge,
                                        )
                                    }
                                }
                            }
                        } else {
                            Button(
                                onClick = { confirmRebootRouter = true },
                                enabled = !state.rebootBusy,
                                shape = CircleShape,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = cs.error,
                                    contentColor = cs.onError,
                                    disabledContainerColor = cs.errorContainer,
                                    disabledContentColor = cs.onErrorContainer,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(52.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PowerSettingsNew,
                                    contentDescription = null,
                                    modifier = Modifier.size(20.dp),
                                )
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = if (state.rebootBusy) "Queuing Reboot…" else "Reboot Router",
                                    style = MaterialTheme.typography.labelLarge,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAccountDialog) {
        AccountEditorDialog(
            editing = editingAccount,
            groups = state.groups,
            onSave = onSaveAccount,
            onDismiss = { showAccountDialog = false },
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

    if (confirmRebootRouter) {
        ConfirmActionDialog(
            title = "Reboot Router?",
            message = "Queues a remote reboot. The router will restart on its next 2-minute sync check, temporarily interrupting network access for all devices.",
            confirmLabel = "Queue Reboot",
            isDestructive = true,
            onConfirm = {
                confirmRebootRouter = false
                onRequestReboot()
            },
            onDismiss = { confirmRebootRouter = false },
        )
    }
}
