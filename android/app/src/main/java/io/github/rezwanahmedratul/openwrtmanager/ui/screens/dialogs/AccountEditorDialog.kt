package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText
import kotlinx.coroutines.launch

@Composable
fun AccountEditorDialog(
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
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val scope = rememberCoroutineScope()

    var email by remember(editing) { mutableStateOf(editing?.email.orEmpty()) }
    var name by remember(editing) { mutableStateOf(editing?.name.orEmpty()) }
    var role by remember(editing) { mutableStateOf(editing?.role ?: AccountRole.MANAGER) }
    var status by remember(editing) { mutableStateOf(editing?.status ?: AccountStatus.ACTIVE) }
    var permMap by remember(editing) {
        mutableStateOf<Map<String, PermissionLevel>>(
            editing?.groupPermissions?.associate { it.groupId to it.permission }.orEmpty()
        )
    }
    var emailError by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    StitchDialogCard(
        title = if (editing == null) "Invite Account" else "Edit Account",
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(s.lg)) {
            StitchTextInput(
                value = email,
                onValueChange = {
                    email = it
                    emailError = null
                },
                label = "Email",
                placeholder = "operator@example.com",
                enabled = editing == null,
                containerColor = c.canvas,
                textStyle = StitchMonoText.sm,
                errorText = emailError,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            )

            StitchTextInput(
                value = name,
                onValueChange = { name = it },
                label = "Display Name",
                placeholder = "e.g. Alex Chen",
                containerColor = c.canvas,
            )

            // Role Segmented Control (Admin / Manager / Member)
            Column(verticalArrangement = Arrangement.spacedBy(s.xs)) {
                Text(
                    text = "Role",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.onSurface,
                )
                StitchSegmentedControl(
                    options = listOf(
                        AccountRole.ADMIN to "Admin",
                        AccountRole.MANAGER to "Manager",
                        AccountRole.MEMBER to "Member",
                    ),
                    selected = role,
                    onSelect = { role = it },
                    containerColor = c.canvas,
                )
            }

            // Active Status Switch Card (Edit Account only per POST /admin/accounts contract)
            if (editing != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(r.md))
                        .background(c.canvas)
                        .border(1.dp, c.outline, RoundedCornerShape(r.md))
                        .padding(horizontal = s.md, vertical = s.md),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = s.md),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = "Active Status",
                            style = MaterialTheme.typography.titleMedium,
                            color = c.onSurface,
                        )
                        Text(
                            text = "Allow operator sign-in",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.onSurfaceSecondary,
                        )
                    }
                    StitchSwitch(
                        checked = status == AccountStatus.ACTIVE,
                        onCheckedChange = {
                            status = if (it) AccountStatus.ACTIVE else AccountStatus.DISABLED
                        },
                    )
                }
            }

            // Group Permissions Matrix (hidden for ADMIN)
            if (role != AccountRole.ADMIN && groups.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                    Text(
                        text = "Group Permissions",
                        style = MaterialTheme.typography.labelMedium,
                        color = c.onSurface,
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(r.md))
                            .background(c.canvas)
                            .border(1.dp, c.outline, RoundedCornerShape(r.md)),
                    ) {
                        groups.forEachIndexed { idx, g ->
                            val current = permMap[g.id]
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = s.md, vertical = s.sm),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = g.name,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = c.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = s.sm),
                                )
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(r.sm))
                                        .background(c.surface)
                                        .border(1.dp, c.outline, RoundedCornerShape(r.sm))
                                        .padding(2.dp),
                                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    listOf(
                                        null to "None",
                                        PermissionLevel.VIEW to "View",
                                        PermissionLevel.MANAGE to "Manage",
                                    ).forEach { (level, label) ->
                                        val selected = current == level
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(r.xs))
                                                .background(if (selected) c.surfaceElevated else Color.Transparent)
                                                .clickable {
                                                    permMap = if (level == null) {
                                                        permMap - g.id
                                                    } else {
                                                        permMap + (g.id to level)
                                                    }
                                                }
                                                .padding(horizontal = s.sm, vertical = 4.dp),
                                        ) {
                                            Text(
                                                text = label,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (selected) c.onSurface else c.onSurfaceMuted,
                                            )
                                        }
                                    }
                                }
                            }
                            if (idx < groups.lastIndex) {
                                HorizontalDivider(color = c.outline, thickness = 1.dp)
                            }
                        }
                    }
                }
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error!!)
            }

            // Footer 2-col Actions
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = s.sm),
                horizontalArrangement = Arrangement.spacedBy(s.sm),
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !saving,
                    shape = RoundedCornerShape(r.md),
                    border = BorderStroke(1.dp, c.outlineStrong),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = c.surfaceElevated,
                        contentColor = c.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp),
                ) {
                    Text("Cancel", style = MaterialTheme.typography.labelLarge)
                }
                Button(
                    onClick = {
                        val trimmedEmail = email.trim()
                        if (editing == null && !trimmedEmail.matches(Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$"))) {
                            emailError = "Enter a valid email address."
                            return@Button
                        }
                        saving = true
                        error = null
                        scope.launch {
                            val perms: List<GroupPermissionInput> = if (role == AccountRole.ADMIN) {
                                emptyList()
                            } else {
                                permMap.entries.map { GroupPermissionInput(it.key, it.value) }
                            }
                            onSave(editing?.id, trimmedEmail, name.trim(), role, status, perms)
                                .onSuccess { onDismiss() }
                                .onFailure { error = it.message ?: "Unable to save account." }
                            saving = false
                        }
                    },
                    enabled = !saving,
                    shape = RoundedCornerShape(r.md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.primary,
                        contentColor = c.onPrimary,
                        disabledContainerColor = c.surfaceElevated,
                        disabledContentColor = c.onSurfaceMuted,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp),
                ) {
                    Text(
                        text = if (saving) "Saving…" else if (editing == null) "Send Invite" else "Save",
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }
    }
}
