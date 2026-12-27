package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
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
    val cs = MaterialTheme.colorScheme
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
        Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
            // 6-Segment MAC Input
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "MAC ADDRESS",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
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
                        color = if (macStatus.exists) cs.error else c.success,
                    )
                }
            }

            // Pill Device Name Input
            val nameHelper = when {
                nameStatus != null -> nameStatus.message
                sanitizedName.isNotEmpty() && sanitizedName != name.trim() -> "Saved as: $sanitizedName"
                else -> null
            }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "DEVICE NAME",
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
                                text = "e.g. Studio_iMac_27",
                                style = StitchMonoText.md,
                                color = cs.onSurfaceVariant.copy(alpha = 0.7f),
                            )
                        }
                        BasicTextField(
                            value = name,
                            onValueChange = { name = it },
                            singleLine = true,
                            textStyle = StitchMonoText.md.copy(color = cs.onSurface),
                            cursorBrush = SolidColor(cs.primary),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                if (nameStatus?.exists == true) {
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
                            text = nameStatus.message,
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.error,
                        )
                    }
                } else if (!nameHelper.isNullOrBlank()) {
                    Text(
                        text = nameHelper,
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant,
                    )
                }
            }

            // Pill Group Chip Selector
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "GROUP",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (admin) {
                        item {
                            DialogPillChip(
                                label = "Ungrouped",
                                selected = selectedGroupId == null,
                                onClick = { selectedGroupId = null },
                            )
                        }
                    }
                    items(manageableGroups, key = { it.id }) { g ->
                        DialogPillChip(
                            label = g.name,
                            selected = selectedGroupId == g.id,
                            onClick = { selectedGroupId = g.id },
                        )
                    }
                }
            }

            // Tonal Allow Internet Access Switch Card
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
                            text = "Allow Internet Access",
                            style = MaterialTheme.typography.titleMedium,
                            color = cs.onSurface,
                        )
                        Text(
                            text = "Grant WAN access for this device",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant,
                        )
                    }
                    StitchSwitch(
                        checked = enabled,
                        onCheckedChange = { enabled = it },
                    )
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
                        text = if (saving) "Saving…" else if (editing == null) "Add Device" else "Save",
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }
    }
}

@Composable
private fun DialogPillChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val cs = MaterialTheme.colorScheme
    Surface(
        modifier = Modifier
            .heightIn(min = 36.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick),
        shape = CircleShape,
        color = if (selected) cs.primaryContainer else cs.surfaceContainerHigh,
        tonalElevation = 0.dp,
    ) {
        Box(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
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
