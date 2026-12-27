package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.BuildConfig
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateStatus
import io.github.rezwanahmedratul.openwrtmanager.data.AppUpdateUiState
import io.github.rezwanahmedratul.openwrtmanager.domain.Account
import io.github.rezwanahmedratul.openwrtmanager.domain.AccountRole
import io.github.rezwanahmedratul.openwrtmanager.domain.Rbac
import io.github.rezwanahmedratul.openwrtmanager.domain.ThemeMode
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ConfirmActionDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.components.InitialsAvatar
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
    val s = LocalStitchSpacing.current
    val cs = MaterialTheme.colorScheme
    var confirmSignOutLocal by remember { mutableStateOf(false) }
    var confirmSignOutAll by remember { mutableStateOf(false) }
    var confirmChangeServer by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = s.xl),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        // M3 Expressive Identity Card
        item(key = "identity") {
            val roleBg = when (account.role) {
                AccountRole.ADMIN -> cs.primaryContainer
                AccountRole.MANAGER -> cs.tertiaryContainer
                AccountRole.MEMBER -> cs.surfaceContainerHighest
            }
            val roleFg = when (account.role) {
                AccountRole.ADMIN -> cs.onPrimaryContainer
                AccountRole.MANAGER -> cs.onTertiaryContainer
                AccountRole.MEMBER -> cs.onSurfaceVariant
            }
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                color = cs.surfaceContainer,
                tonalElevation = 0.dp,
            ) {
                Row(
                    modifier = Modifier.padding(18.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        InitialsAvatar(name = account.name, size = 50.dp, avatarUrl = account.avatarUrl)
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = account.name,
                                style = MaterialTheme.typography.titleMedium,
                                color = cs.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = account.email,
                                style = StitchMonoText.xs,
                                color = cs.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    Surface(
                        shape = CircleShape,
                        color = roleBg,
                    ) {
                        Text(
                            text = Rbac.roleLabel(account.role),
                            style = MaterialTheme.typography.labelMedium,
                            color = roleFg,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }
            }
        }

        // Access Scope
        item(key = "access_scope") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "ACCESS SCOPE",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    color = cs.surfaceContainer,
                    tonalElevation = 0.dp,
                ) {
                    Column {
                        if (Rbac.isAdmin(account)) {
                            ScopeRow("Devices & Groups", "Full control")
                            HorizontalDivider(
                                color = cs.outlineVariant.copy(alpha = 0.45f),
                                modifier = Modifier.padding(horizontal = 16.dp),
                            )
                            ScopeRow("Config & Publish", "Stage & publish")
                            HorizontalDivider(
                                color = cs.outlineVariant.copy(alpha = 0.45f),
                                modifier = Modifier.padding(horizontal = 16.dp),
                            )
                            ScopeRow("Accounts & Firewall", "Manage all")
                        } else if (account.groupPermissions.isEmpty()) {
                            Box(modifier = Modifier.padding(16.dp)) {
                                Text(
                                    text = "No groups assigned.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant,
                                )
                            }
                        } else {
                            account.groupPermissions.forEachIndexed { idx, perm ->
                                ScopeRow(
                                    label = perm.groupName ?: perm.groupId,
                                    value = perm.permission.name,
                                )
                                if (idx < account.groupPermissions.lastIndex) {
                                    HorizontalDivider(
                                        color = cs.outlineVariant.copy(alpha = 0.45f),
                                        modifier = Modifier.padding(horizontal = 16.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Pill Appearance Segmented Control
        item(key = "appearance") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "APPEARANCE",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(CircleShape)
                        .background(cs.surfaceContainer)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    listOf(
                        ThemeMode.SYSTEM to "System",
                        ThemeMode.DARK to "Dark",
                        ThemeMode.LIGHT to "Light",
                    ).forEach { (mode, label) ->
                        val selected = themeMode == mode
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(40.dp)
                                .clip(CircleShape)
                                .background(if (selected) cs.primaryContainer else Color.Transparent)
                                .clickable { onSetThemeMode(mode) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelLarge,
                                color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }

        // Server Instance
        item(key = "server_instance") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "SERVER INSTANCE",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    color = cs.surfaceContainer,
                    tonalElevation = 0.dp,
                ) {
                    Row(
                        modifier = Modifier.padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                text = "Connected URL",
                                style = MaterialTheme.typography.labelSmall,
                                color = cs.onSurfaceVariant,
                            )
                            Text(
                                text = serverUrl,
                                style = StitchMonoText.sm,
                                color = cs.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Button(
                            onClick = { confirmChangeServer = true },
                            shape = CircleShape,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = cs.surfaceContainerHighest,
                                contentColor = cs.onSurface,
                            ),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
                            modifier = Modifier.height(38.dp),
                        ) {
                            Text("Change", style = MaterialTheme.typography.labelMedium)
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
                    if (BuildConfig.DEBUG) "Auto-prompts disabled in debug" else "Checks automatically"
            }
            val badgeBg = when (appUpdateState.status) {
                AppUpdateStatus.CHECKING,
                AppUpdateStatus.AVAILABLE,
                AppUpdateStatus.AWAITING_INSTALL_PERMISSION,
                AppUpdateStatus.DOWNLOADING,
                AppUpdateStatus.VERIFYING -> cs.primaryContainer
                AppUpdateStatus.UP_TO_DATE -> cs.tertiaryContainer
                AppUpdateStatus.ERROR -> cs.errorContainer
                AppUpdateStatus.IDLE -> cs.surfaceContainerHighest
            }
            val badgeFg = when (appUpdateState.status) {
                AppUpdateStatus.CHECKING,
                AppUpdateStatus.AVAILABLE,
                AppUpdateStatus.AWAITING_INSTALL_PERMISSION,
                AppUpdateStatus.DOWNLOADING,
                AppUpdateStatus.VERIFYING -> cs.onPrimaryContainer
                AppUpdateStatus.UP_TO_DATE -> cs.onTertiaryContainer
                AppUpdateStatus.ERROR -> cs.error
                AppUpdateStatus.IDLE -> cs.onSurfaceVariant
            }

            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "APP UPDATE",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    color = cs.surfaceContainer,
                    tonalElevation = 0.dp,
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(end = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = "Installed Version",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = cs.onSurfaceVariant,
                                )
                                Text(
                                    text = versionLabel,
                                    style = StitchMonoText.sm,
                                    color = cs.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Surface(
                                shape = CircleShape,
                                color = badgeBg,
                            ) {
                                Text(
                                    text = statusText,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = badgeFg,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                )
                            }
                        }

                        if (appUpdateState.status == AppUpdateStatus.ERROR && !appUpdateState.errorMessage.isNullOrBlank()) {
                            Text(
                                text = appUpdateState.errorMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.error,
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Button(
                                onClick = onCheckForUpdates,
                                enabled = !isBusy,
                                shape = CircleShape,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = cs.surfaceContainerHighest,
                                    contentColor = cs.onSurface,
                                ),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(44.dp),
                            ) {
                                Text(
                                    text = if (appUpdateState.status == AppUpdateStatus.CHECKING) "Checking…" else "Check for Updates",
                                    style = MaterialTheme.typography.labelLarge,
                                )
                            }
                            if (appUpdateState.availableUpdate != null &&
                                (appUpdateState.status == AppUpdateStatus.AVAILABLE ||
                                    appUpdateState.status == AppUpdateStatus.AWAITING_INSTALL_PERMISSION)
                            ) {
                                Button(
                                    onClick = onOpenUpdatePrompt,
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = cs.primaryContainer,
                                        contentColor = cs.onPrimaryContainer,
                                    ),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(44.dp),
                                ) {
                                    Text(
                                        text = "Apply v${appUpdateState.availableUpdate.versionName}",
                                        style = MaterialTheme.typography.labelLarge,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Session Management (preserving BOTH Sign Out & Coral Rose Sign Out All Devices)
        item(key = "session") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "SESSION MANAGEMENT",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = {
                            if (hasAnyLocalEdits) confirmSignOutLocal = true else onSignOutLocal()
                        },
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = cs.surfaceContainerHigh,
                            contentColor = cs.onSurface,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp),
                    ) {
                        Text("Sign Out", style = MaterialTheme.typography.labelLarge)
                    }
                    Button(
                        onClick = { confirmSignOutAll = true },
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = cs.error,
                            contentColor = cs.onError,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp),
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
    val cs = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = cs.onSurface,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            style = MaterialTheme.typography.labelMedium,
            color = cs.onSurfaceVariant,
        )
    }
}
