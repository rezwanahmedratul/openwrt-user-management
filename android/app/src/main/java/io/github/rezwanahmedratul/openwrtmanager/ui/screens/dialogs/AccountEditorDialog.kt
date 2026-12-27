package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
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
    val cs = MaterialTheme.colorScheme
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
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            // Email pill field
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "EMAIL",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                )
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                    shape = CircleShape,
                    color = if (editing == null) cs.surfaceContainerHigh else cs.surfaceContainer,
                    tonalElevation = 0.dp,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 18.dp, vertical = 13.dp),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        if (email.isEmpty()) {
                            Text(
                                text = "operator@example.com",
                                style = StitchMonoText.sm,
                                color = cs.onSurfaceVariant.copy(alpha = 0.7f),
                            )
                        }
                        BasicTextField(
                            value = email,
                            onValueChange = {
                                email = it
                                emailError = null
                            },
                            enabled = editing == null,
                            singleLine = true,
                            textStyle = StitchMonoText.sm.copy(
                                color = if (editing == null) cs.onSurface else cs.onSurfaceVariant,
                            ),
                            cursorBrush = SolidColor(cs.primary),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                if (!emailError.isNullOrBlank()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.ErrorOutline,
                            contentDescription = null,
                            tint = cs.error,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = emailError!!,
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.error,
                        )
                    }
                }
            }

            // Display Name pill field
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "DISPLAY NAME",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                )
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                    shape = CircleShape,
                    color = cs.surfaceContainerHigh,
                    tonalElevation = 0.dp,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 18.dp, vertical = 13.dp),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        if (name.isEmpty()) {
                            Text(
                                text = "e.g. Alex Chen",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant.copy(alpha = 0.7f),
                            )
                        }
                        BasicTextField(
                            value = name,
                            onValueChange = { name = it },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyMedium.copy(color = cs.onSurface),
                            cursorBrush = SolidColor(cs.primary),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            // Canonical Role Pill Control (Admin / Manager / Member)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "ROLE",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(CircleShape)
                        .background(cs.surfaceContainerHigh)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    listOf(
                        AccountRole.ADMIN to "Admin",
                        AccountRole.MANAGER to "Manager",
                        AccountRole.MEMBER to "Member",
                    ).forEach { (rOption, label) ->
                        val selected = role == rOption
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(36.dp)
                                .clip(CircleShape)
                                .background(if (selected) cs.primaryContainer else Color.Transparent)
                                .clickable { role = rOption },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }

            // Active Status Switch Card (Edit Account only)
            if (editing != null) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp),
                    color = cs.surfaceContainerHigh,
                    tonalElevation = 0.dp,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = "Active Status",
                                style = MaterialTheme.typography.titleMedium,
                                color = cs.onSurface,
                            )
                            Text(
                                text = "Allow operator sign-in",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant,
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
            }

            // Group Permissions Matrix (None / View / Manage, hidden for ADMIN)
            if (role != AccountRole.ADMIN && groups.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "GROUP PERMISSIONS",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = cs.onSurfaceVariant,
                    )
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(20.dp),
                        color = cs.surfaceContainerHigh,
                        tonalElevation = 0.dp,
                    ) {
                        Column {
                            groups.forEachIndexed { idx, g ->
                                val current = permMap[g.id]
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = g.name,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier
                                            .weight(1f)
                                            .padding(end = 8.dp),
                                    )
                                    Row(
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .background(cs.surfaceContainerHighest)
                                            .padding(3.dp),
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
                                                    .clip(CircleShape)
                                                    .background(if (selected) cs.primaryContainer else Color.Transparent)
                                                    .clickable {
                                                        permMap = if (level == null) {
                                                            permMap - g.id
                                                        } else {
                                                            permMap + (g.id to level)
                                                        }
                                                    }
                                                    .padding(horizontal = 9.dp, vertical = 5.dp),
                                            ) {
                                                Text(
                                                    text = label,
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                                                )
                                            }
                                        }
                                    }
                                }
                                if (idx < groups.lastIndex) {
                                    HorizontalDivider(
                                        color = cs.outlineVariant.copy(alpha = 0.45f),
                                        thickness = 1.dp,
                                        modifier = Modifier.padding(horizontal = 12.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error!!)
            }

            // Footer Pill Actions
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Button(
                    onClick = onDismiss,
                    enabled = !saving,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.surfaceContainerHighest,
                        contentColor = cs.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
                ) {
                    Text("Cancel", style = MaterialTheme.typography.labelLarge)
                }
                Button(
                    onClick = {
                        val trimmedEmail = email.trim()
                        if (editing == null && !Validators.isValidEmail(trimmedEmail)) {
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
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.primaryContainer,
                        contentColor = cs.onPrimaryContainer,
                        disabledContainerColor = cs.surfaceContainerHigh,
                        disabledContentColor = cs.onSurfaceVariant.copy(alpha = 0.55f),
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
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
