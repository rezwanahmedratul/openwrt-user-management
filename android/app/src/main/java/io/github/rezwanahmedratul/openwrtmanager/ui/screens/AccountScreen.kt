package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.BuildConfig
import io.github.rezwanahmedratul.openwrtmanager.domain.Account
import io.github.rezwanahmedratul.openwrtmanager.domain.Rbac
import io.github.rezwanahmedratul.openwrtmanager.domain.ThemeMode
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateStatus
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ConfirmActionDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.components.InitialsAvatar
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchSegmentedControl
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@Composable
fun AccountScreen(
    account: Account,
    serverUrl: String,
    themeMode: ThemeMode,
    hasAnyLocalEdits: Boolean = false,
    appUpdateState: AppUpdateUiState = AppUpdateUiState(),
    onSetThemeMode: (ThemeMode) -> Unit,
    onChangeServer: () -> Unit,
    onCheckForUpdates: () -> Unit = {},
    onOpenUpdatePrompt: () -> Unit = {},
    onSignOutLocal: () -> Unit,
    onSignOutAll: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    var confirmSignOutLocal by remember { mutableStateOf(false) }
    var confirmSignOutAll by remember { mutableStateOf(false) }
    var confirmChangeServer by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = s.lg, vertical = s.xl),
        verticalArrangement = Arrangement.spacedBy(s.xl),
    ) {
        // Identity Card
        item(key = "identity") {
            StitchCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = s.md),
                        horizontalArrangement = Arrangement.spacedBy(s.md),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        InitialsAvatar(name = account.name, size = 48.dp, avatarUrl = account.avatarUrl)
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = account.name,
                                style = MaterialTheme.typography.titleMedium,
                                color = c.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = account.email,
                                style = StitchMonoText.xs,
                                color = c.onSurfaceSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(c.surfaceElevated)
                            .border(1.dp, c.outline, CircleShape)
                            .padding(horizontal = s.md, vertical = s.xs),
                    ) {
                        Text(
                            text = Rbac.roleLabel(account.role),
                            style = MaterialTheme.typography.labelSmall,
                            color = c.onSurface,
                        )
                    }
                }
            }
        }

        // Access Scope
        item(key = "access_scope") {
            Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                Text(
                    text = "Access Scope",
                    style = MaterialTheme.typography.titleLarge,
                    color = c.onSurface,
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(r.lg))
                        .background(c.surface)
                        .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
                ) {
                    if (Rbac.isAdmin(account)) {
                        ScopeRow("Devices & Groups", "Full control")
                        HorizontalDivider(color = c.outline, thickness = 1.dp)
                        ScopeRow("Config & Publish", "Stage & publish")
                        HorizontalDivider(color = c.outline, thickness = 1.dp)
                        ScopeRow("Accounts & Firewall", "Manage all")
                    } else if (account.groupPermissions.isEmpty()) {
                        Box(modifier = Modifier.padding(s.lg)) {
                            Text(
                                text = "No groups assigned.",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.onSurfaceSecondary,
                            )
                        }
                    } else {
                        account.groupPermissions.forEachIndexed { idx, perm ->
                            ScopeRow(
                                label = perm.groupName ?: perm.groupId,
                                value = perm.permission.name,
                            )
                            if (idx < account.groupPermissions.lastIndex) {
                                HorizontalDivider(color = c.outline, thickness = 1.dp)
                            }
                        }
                    }
                }
            }
        }

        // Appearance
        item(key = "appearance") {
            Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                Text(
                    text = "Appearance",
                    style = MaterialTheme.typography.titleLarge,
                    color = c.onSurface,
                )
                StitchSegmentedControl(
                    options = listOf(
                        ThemeMode.SYSTEM to "System",
                        ThemeMode.DARK to "Dark",
                        ThemeMode.LIGHT to "Light",
                    ),
                    selected = themeMode,
                    onSelect = onSetThemeMode,
                    itemHeight = 36.dp,
                )
            }
        }

        // Server Instance
        item(key = "server_instance") {
            Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                Text(
                    text = "Server Instance",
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
                                text = "Connected URL",
                                style = MaterialTheme.typography.labelSmall,
                                color = c.onSurfaceMuted,
                            )
                            Text(
                                text = serverUrl,
                                style = StitchMonoText.sm,
                                color = c.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        OutlinedButton(
                            onClick = { confirmChangeServer = true },
                            shape = RoundedCornerShape(r.sm),
                            border = BorderStroke(1.dp, c.outline),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = c.surfaceElevated,
                                contentColor = c.onSurface,
                            ),
                            contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Text("Change", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }
        }

        // App Update
        item(key = "app_update") {
            val cleanVersion = BuildConfig.VERSION_NAME.removeSuffix("-debug")
            val versionLabel = if (BuildConfig.DEBUG) "v$cleanVersion (debug)" else "v$cleanVersion"
            val isBusy = appUpdateState.status == AppUpdateStatus.CHECKING ||
                appUpdateState.status == AppUpdateStatus.DOWNLOADING ||
                appUpdateState.status == AppUpdateStatus.VERIFYING
            val availableVer = appUpdateState.availableUpdate?.versionName

            val statusText = when (appUpdateState.status) {
                AppUpdateStatus.CHECKING -> "Checking…"
                AppUpdateStatus.UP_TO_DATE -> "Up to date"
                AppUpdateStatus.AVAILABLE,
                AppUpdateStatus.AWAITING_INSTALL_PERMISSION ->
                    if (availableVer != null) "v$availableVer available" else "Update available"
                AppUpdateStatus.DOWNLOADING ->
                    if (availableVer != null) "Downloading v$availableVer…" else "Downloading…"
                AppUpdateStatus.VERIFYING -> "Verifying checksum…"
                AppUpdateStatus.ERROR -> "Check failed"
                AppUpdateStatus.IDLE ->
                    if (BuildConfig.DEBUG) "Auto-prompts disabled in debug" else "Checks automatically on launch"
            }
            val statusColor = when (appUpdateState.status) {
                AppUpdateStatus.AVAILABLE,
                AppUpdateStatus.AWAITING_INSTALL_PERMISSION,
                AppUpdateStatus.DOWNLOADING,
                AppUpdateStatus.VERIFYING -> c.primary
                AppUpdateStatus.ERROR -> c.danger
                else -> c.onSurfaceSecondary
            }

            Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                Text(
                    text = "App Update",
                    style = MaterialTheme.typography.titleLarge,
                    color = c.onSurface,
                )
                StitchCard {
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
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
                                    text = "Installed Version",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.onSurfaceMuted,
                                )
                                Text(
                                    text = versionLabel,
                                    style = StitchMonoText.sm,
                                    color = c.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Text(
                                text = statusText,
                                style = MaterialTheme.typography.labelMedium,
                                color = statusColor,
                            )
                        }

                        if (appUpdateState.status == AppUpdateStatus.ERROR && !appUpdateState.errorMessage.isNullOrBlank()) {
                            Text(
                                text = appUpdateState.errorMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = c.danger,
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(s.sm),
                        ) {
                            OutlinedButton(
                                onClick = onCheckForUpdates,
                                enabled = !isBusy,
                                shape = RoundedCornerShape(r.md),
                                border = BorderStroke(1.dp, c.outline),
                                colors = ButtonDefaults.outlinedButtonColors(
                                    containerColor = c.surfaceElevated,
                                    contentColor = c.onSurface,
                                ),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(40.dp),
                            ) {
                                Text(
                                    text = if (appUpdateState.status == AppUpdateStatus.CHECKING) "Checking…" else "Check for Updates",
                                    style = MaterialTheme.typography.labelMedium,
                                )
                            }
                            if (appUpdateState.availableUpdate != null &&
                                (appUpdateState.status == AppUpdateStatus.AVAILABLE ||
                                    appUpdateState.status == AppUpdateStatus.AWAITING_INSTALL_PERMISSION)
                            ) {
                                Button(
                                    onClick = onOpenUpdatePrompt,
                                    shape = RoundedCornerShape(r.md),
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = c.primary,
                                        contentColor = c.onPrimary,
                                    ),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(40.dp),
                                ) {
                                    Text(
                                        text = "Apply v${appUpdateState.availableUpdate.versionName}",
                                        style = MaterialTheme.typography.labelMedium,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Session Management
        item(key = "session") {
            Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                Text(
                    text = "Session Management",
                    style = MaterialTheme.typography.titleLarge,
                    color = c.onSurface,
                )
                Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                    OutlinedButton(
                        onClick = {
                            if (hasAnyLocalEdits) confirmSignOutLocal = true else onSignOutLocal()
                        },
                        shape = RoundedCornerShape(r.md),
                        border = BorderStroke(1.dp, c.outlineStrong),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = c.surface,
                            contentColor = c.onSurface,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                    ) {
                        Text("Sign Out", style = MaterialTheme.typography.labelLarge)
                    }
                    Button(
                        onClick = { confirmSignOutAll = true },
                        shape = RoundedCornerShape(r.md),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = c.dangerContainer,
                            contentColor = c.onDangerContainer,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                    ) {
                        Text("Sign Out All Devices", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }

    val draftWarn = if (hasAnyLocalEdits) {
        "\n\nYou have unpublished local changes that will be discarded."
    } else ""

    if (confirmSignOutLocal) {
        ConfirmActionDialog(
            title = "Sign out?",
            message = "Signs out of this device and discards your unpublished local changes.",
            confirmLabel = "Discard & Sign Out",
            isDestructive = true,
            onConfirm = {
                confirmSignOutLocal = false
                onSignOutLocal()
            },
            onDismiss = { confirmSignOutLocal = false },
        )
    }

    if (confirmSignOutAll) {
        ConfirmActionDialog(
            title = "Sign out all devices?",
            message = "Immediately revokes every browser and Android session for ${account.email}.$draftWarn",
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
            message = "Signs out of this device and clears cached data so you can connect to another Server Instance URL.$draftWarn",
            confirmLabel = "Change",
            onConfirm = {
                confirmChangeServer = false
                onChangeServer()
            },
            onDismiss = { confirmChangeServer = false },
        )
    }
}

@Composable
private fun ScopeRow(
    label: String,
    value: String,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(s.lg),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = c.onSurface,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            style = MaterialTheme.typography.labelMedium,
            color = c.onSurfaceSecondary,
        )
    }
}
