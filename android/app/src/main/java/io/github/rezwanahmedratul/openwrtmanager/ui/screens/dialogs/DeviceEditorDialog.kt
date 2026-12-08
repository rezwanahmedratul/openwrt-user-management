package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun DeviceEditorDialog(
    account: Account,
    editing: Device?,
    groups: List<Group>,
    defaultGroupId: String?,
    onCheckDuplicate: suspend (mac: String?, name: String?, excludeId: String?) -> DuplicateCheckResponse?,
    onSave: suspend (editingId: String?, mac: String, name: String, enabled: Boolean, groupId: String?) -> Result<Device>,
    onDismiss: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val scope = rememberCoroutineScope()
    val admin = Rbac.isAdmin(account)
    val manageableGroups = remember(groups, account) {
        groups.filter { Rbac.canManageGroup(account, it.id) }
    }

    var octets by remember(editing) { mutableStateOf(Validators.macToOctets(editing?.mac)) }
    var name by remember(editing) { mutableStateOf(editing?.name.orEmpty()) }
    var enabled by remember(editing) { mutableStateOf(editing?.enabled ?: true) }
    var selectedGroupId by remember(editing) {
        mutableStateOf(
            editing?.groupId
                ?: defaultGroupId?.takeIf { id -> manageableGroups.any { it.id == id } }
                ?: if (admin) null else manageableGroups.firstOrNull()?.id
        )
    }
    var dupStatus by remember { mutableStateOf<DuplicateCheckResponse?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val fullMac = remember(octets) {
        if (octets.all { it.length == 2 }) Validators.normalizeMac(octets.joinToString(":")) else null
    }
    val sanitizedName = remember(name) { Validators.sanitizeEthersName(name) }

    LaunchedEffect(fullMac, sanitizedName) {
        if (fullMac == null && sanitizedName.isEmpty()) {
            dupStatus = null
            return@LaunchedEffect
        }
        delay(250)
        dupStatus = onCheckDuplicate(fullMac, sanitizedName.ifEmpty { null }, editing?.id)
    }

    val macStatus = dupStatus?.mac?.takeIf { fullMac != null && it.message.isNotBlank() }
    val nameStatus = dupStatus?.name?.takeIf { sanitizedName.isNotEmpty() && it.message.isNotBlank() }
    val canSubmit = !saving && fullMac != null && sanitizedName.isNotEmpty() &&
        dupStatus?.mac?.exists != true && dupStatus?.name?.exists != true

    StitchDialogCard(
        title = if (editing == null) "Add Device" else "Edit Device",
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(s.lg)) {
            // 6-Segment MAC Input
            Column(verticalArrangement = Arrangement.spacedBy(s.xs)) {
                Text(
                    text = "MAC Address",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.onSurface,
                )
                MacSegmentInput(
                    octets = octets,
                    onOctetsChange = { octets = it },
                    onSmartPasteName = { pastedName -> if (name.isBlank()) name = pastedName },
                )
                if (macStatus != null) {
                    Text(
                        text = macStatus.message,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (macStatus.exists) c.danger else c.success,
                    )
                }
            }

            // Device Name Input
            val nameHelper = when {
                nameStatus != null -> nameStatus.message
                sanitizedName.isNotEmpty() && sanitizedName != name.trim() -> "Saved as: $sanitizedName"
                else -> null
            }
            StitchTextInput(
                value = name,
                onValueChange = { name = it },
                label = "Device Name",
                placeholder = "e.g. Studio_iMac_27",
                containerColor = c.canvas,
                textStyle = StitchMonoText.md,
                errorText = if (nameStatus?.exists == true) nameStatus.message else null,
                helperText = if (nameStatus?.exists != true) nameHelper else null,
            )

            // Group Chip Selector
            Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                Text(
                    text = "Group",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.onSurface,
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(s.sm)) {
                    if (admin) {
                        item {
                            DialogChoiceChip(
                                label = "Ungrouped",
                                selected = selectedGroupId == null,
                                onClick = { selectedGroupId = null },
                            )
                        }
                    }
                    items(manageableGroups, key = { it.id }) { g ->
                        DialogChoiceChip(
                            label = g.name,
                            selected = selectedGroupId == g.id,
                            onClick = { selectedGroupId = g.id },
                        )
                    }
                }
            }

            // Allow Internet Access Switch Card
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
                        text = "Allow Internet Access",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.onSurface,
                    )
                    Text(
                        text = "Grant WAN access for this device",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurfaceSecondary,
                    )
                }
                StitchSwitch(
                    checked = enabled,
                    onCheckedChange = { enabled = it },
                )
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error!!)
            }

            // Footer 2-col actions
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
                        val macValue = fullMac ?: return@Button
                        saving = true
                        error = null
                        scope.launch {
                            onSave(editing?.id, macValue, sanitizedName, enabled, selectedGroupId)
                                .onSuccess { onDismiss() }
                                .onFailure { error = it.message ?: "Failed to save device" }
                            saving = false
                        }
                    },
                    enabled = canSubmit,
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
                        text = if (saving) "Saving…" else if (editing == null) "Add Device" else "Save",
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }
    }
}

@Composable
private fun DialogChoiceChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    Box(
        modifier = Modifier
            .heightIn(min = 36.dp)
            .clip(CircleShape)
            .background(if (selected) c.surfaceElevated else c.canvas)
            .border(1.dp, if (selected) c.outlineStrong else c.outline, CircleShape)
            .clickable(onClick = onClick)
            .padding(horizontal = s.md, vertical = s.xs),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = if (selected) c.onSurface else c.onSurfaceSecondary,
            maxLines = 1,
        )
    }
}
