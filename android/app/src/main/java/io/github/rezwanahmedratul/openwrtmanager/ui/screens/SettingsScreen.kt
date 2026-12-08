package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.SettingsUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.AccountEditorDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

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
    onNotify: (String) -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val clipboard = LocalClipboardManager.current

    var templateDraft by remember(state.settings?.baseFirewallTemplate) {
        mutableStateOf(state.settings?.baseFirewallTemplate.orEmpty())
    }
    var editingAccount by remember { mutableStateOf<Account?>(null) }
    var showAccountDialog by remember { mutableStateOf(false) }
    var deletingAccount by remember { mutableStateOf<Account?>(null) }
    var confirmEnableAllowAll by remember { mutableStateOf(false) }

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = s.lg, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(s.xl),
        ) {
            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            if (state.loading && state.settings == null) {
                item(key = "loading") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(s.xl),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(strokeWidth = 2.dp, color = c.primary)
                    }
                }
                return@LazyColumn
            }

            state.settings?.let { settings ->
                // Access Mode -> Allow All Mode
                item(key = "allow_all") {
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                        Text(
                            text = "Access Mode",
                            style = MaterialTheme.typography.titleLarge,
                            color = c.onSurface,
                        )
                        StitchCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = s.md),
                                    verticalArrangement = Arrangement.spacedBy(s.xs),
                                ) {
                                    Text(
                                        text = "Allow All Mode",
                                        style = MaterialTheme.typography.titleMedium,
                                        color = c.onSurface,
                                    )
                                    Text(
                                        text = "All devices have internet access until disabled.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = c.onSurfaceSecondary,
                                    )
                                }
                                StitchSwitch(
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
                }

                // Accounts List (GLOSSARY role names: Admin, Manager, Member)
                item(key = "accounts") {
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "Accounts (${state.accounts.size})",
                                style = MaterialTheme.typography.titleLarge,
                                color = c.onSurface,
                            )
                            Button(
                                onClick = {
                                    editingAccount = null
                                    showAccountDialog = true
                                },
                                shape = RoundedCornerShape(r.md),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = c.primary,
                                    contentColor = c.onPrimary,
                                ),
                                contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                                modifier = Modifier.height(36.dp),
                            ) {
                                Icon(Icons.Outlined.PersonAdd, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(s.xs))
                                Text("Invite", style = MaterialTheme.typography.labelMedium)
                            }
                        }

                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(r.lg))
                                .background(c.surface)
                                .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
                        ) {
                            state.accounts.forEachIndexed { idx, acc ->
                                val isSelf = acc.id == currentAccount.id
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(s.lg),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .weight(1f)
                                            .padding(end = s.sm),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(s.md),
                                    ) {
                                        InitialsAvatar(
                                            name = acc.name,
                                            size = 40.dp,
                                            textStyle = MaterialTheme.typography.labelLarge,
                                            avatarUrl = acc.avatarUrl,
                                        )
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(2.dp),
                                        ) {
                                            Text(
                                                text = acc.name + if (isSelf) " (You)" else "",
                                                style = MaterialTheme.typography.titleMedium,
                                                color = c.onSurface,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = acc.email,
                                                style = StitchMonoText.xs,
                                                color = c.onSurfaceMuted,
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

                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(s.xs),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .clip(CircleShape)
                                                .background(c.surfaceElevated)
                                                .border(1.dp, c.outline, CircleShape)
                                                .padding(horizontal = s.sm, vertical = 2.dp),
                                        ) {
                                            Text(
                                                text = Rbac.roleLabel(acc.role),
                                                style = MaterialTheme.typography.labelSmall,
                                                color = c.onSurfaceSecondary,
                                            )
                                        }
                                        Box(
                                            modifier = Modifier
                                                .size(32.dp)
                                                .clip(RoundedCornerShape(r.sm))
                                                .clickable {
                                                    editingAccount = acc
                                                    showAccountDialog = true
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                imageVector = Icons.Outlined.Edit,
                                                contentDescription = "Edit account",
                                                tint = c.onSurfaceSecondary,
                                                modifier = Modifier.size(16.dp),
                                            )
                                        }
                                        if (!isSelf) {
                                            Box(
                                                modifier = Modifier
                                                    .size(32.dp)
                                                    .clip(RoundedCornerShape(r.sm))
                                                    .clickable { deletingAccount = acc },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Outlined.DeleteOutline,
                                                    contentDescription = "Delete account",
                                                    tint = c.danger,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                                if (idx < state.accounts.lastIndex) {
                                    HorizontalDivider(color = c.outline, thickness = 1.dp)
                                }
                            }
                        }
                    }
                }

                // Base Firewall Template
                item(key = "template") {
                    val dirty = templateDraft != settings.baseFirewallTemplate
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "Base Firewall Template",
                                style = MaterialTheme.typography.titleLarge,
                                color = c.onSurface,
                            )
                            Text(
                                text = "Reset",
                                style = MaterialTheme.typography.labelMedium,
                                color = if (dirty && !state.savingSettings) c.onSurface else c.onSurfaceMuted,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(r.sm))
                                    .clickable(enabled = dirty && !state.savingSettings) {
                                        templateDraft = settings.baseFirewallTemplate
                                    }
                                    .padding(horizontal = s.sm, vertical = s.xs),
                            )
                        }

                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(r.lg))
                                .background(c.surface)
                                .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = s.lg, vertical = s.md),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "/etc/config/firewall",
                                    style = StitchMonoText.xs,
                                    color = c.onSurfaceMuted,
                                )
                                Box(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .clip(RoundedCornerShape(r.sm))
                                        .clickable {
                                            clipboard.setText(AnnotatedString(templateDraft))
                                            onNotify("Copied firewall template")
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.ContentCopy,
                                        contentDescription = "Copy template",
                                        tint = c.onSurfaceSecondary,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }

                            HorizontalDivider(color = c.outline, thickness = 1.dp)

                            BasicTextField(
                                value = templateDraft,
                                onValueChange = { templateDraft = it },
                                textStyle = StitchMonoText.sm.copy(color = c.onSurface),
                                cursorBrush = SolidColor(c.primary),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 180.dp)
                                    .background(c.canvas)
                                    .padding(s.lg),
                            )

                            HorizontalDivider(color = c.outline, thickness = 1.dp)

                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(s.lg),
                            ) {
                                Button(
                                    onClick = { onSaveTemplate(templateDraft) },
                                    enabled = dirty && !state.savingSettings,
                                    shape = RoundedCornerShape(r.md),
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = c.primary,
                                        contentColor = c.onPrimary,
                                        disabledContainerColor = c.surfaceElevated,
                                        disabledContentColor = c.onSurfaceMuted,
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(44.dp),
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
}
