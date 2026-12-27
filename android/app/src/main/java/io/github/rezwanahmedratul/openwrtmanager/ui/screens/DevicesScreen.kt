package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.CreateNewFolder
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.UploadFile
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.DevicesUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.BulkImportDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.DeviceEditorDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.GroupEditorDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DevicesScreen(
    account: Account,
    state: DevicesUiState,
    onRefresh: () -> Unit,
    onSearchChange: (String) -> Unit,
    onGroupFilterChange: (String) -> Unit,
    onStatusFilterChange: (String) -> Unit,
    onToggleDevice: (Device, Boolean) -> Unit,
    onCheckDuplicate: suspend (mac: String?, name: String?, excludeId: String?) -> DuplicateCheckResponse?,
    onSaveDevice: suspend (editingId: String?, mac: String, name: String, enabled: Boolean, groupId: String?) -> Result<Device>,
    onDeleteDevice: (Device) -> Unit,
    onBulkImport: suspend (text: String, groupId: String?, enabled: Boolean, dryRun: Boolean) -> Result<BulkImportResponse>,
    onSaveGroup: suspend (
        editingId: String?,
        name: String,
        description: String,
        enabled: Boolean,
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
        weekdays: List<String>,
    ) -> Result<Group>,
    onDeleteGroup: (Group) -> Unit,
) {
    val s = LocalStitchSpacing.current
    val cs = MaterialTheme.colorScheme
    val admin = Rbac.isAdmin(account)
    val canAddAnyDevice = admin || state.groups.any { Rbac.canManageGroup(account, it.id) }

    var editingDevice by remember { mutableStateOf<Device?>(null) }
    var showDeviceDialog by remember { mutableStateOf(false) }
    var deletingDevice by remember { mutableStateOf<Device?>(null) }

    var editingGroup by remember { mutableStateOf<Group?>(null) }
    var showGroupDialog by remember { mutableStateOf(false) }
    var deletingGroup by remember { mutableStateOf<Group?>(null) }

    var showBulkImportDialog by remember { mutableStateOf(false) }

    val filteredDevices = remember(state.devices, state.selectedGroupFilter, state.statusFilter, state.searchQuery) {
        DeviceFilter.filter(
            devices = state.devices,
            selectedGroupFilter = state.selectedGroupFilter,
            statusFilter = state.statusFilter,
            searchQuery = state.searchQuery,
        )
    }

    val selectedGroupObj = state.groups.firstOrNull { it.id == state.selectedGroupFilter }

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            // M3 Expressive Pill Action Row (+ Device, Import, Group)
            if (canAddAnyDevice || admin) {
                item(key = "actions_bar") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (canAddAnyDevice) {
                            Button(
                                onClick = {
                                    editingDevice = null
                                    showDeviceDialog = true
                                },
                                shape = CircleShape,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = cs.primaryContainer,
                                    contentColor = cs.onPrimaryContainer,
                                ),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(42.dp),
                            ) {
                                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Device", style = MaterialTheme.typography.labelLarge, maxLines = 1)
                            }
                            Button(
                                onClick = { showBulkImportDialog = true },
                                shape = CircleShape,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = cs.primaryContainer,
                                    contentColor = cs.onPrimaryContainer,
                                ),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(42.dp),
                            ) {
                                Icon(Icons.Outlined.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Import", style = MaterialTheme.typography.labelLarge, maxLines = 1)
                            }
                        }
                        if (admin) {
                            Button(
                                onClick = {
                                    editingGroup = null
                                    showGroupDialog = true
                                },
                                shape = CircleShape,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = cs.surfaceContainerHigh,
                                    contentColor = cs.onSurface,
                                ),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(42.dp),
                            ) {
                                Icon(Icons.Outlined.CreateNewFolder, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Group", style = MaterialTheme.typography.labelLarge, maxLines = 1)
                            }
                        }
                    }
                }
            }

            // Rounded Pill Search, Group Filter Chips & Pill Segmented Status Control
            item(key = "search_and_filters") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                        shape = CircleShape,
                        color = cs.surfaceContainer,
                        tonalElevation = 0.dp,
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Search,
                                contentDescription = null,
                                tint = cs.onSurfaceVariant,
                                modifier = Modifier.size(20.dp),
                            )
                            Box(modifier = Modifier.weight(1f)) {
                                if (state.searchQuery.isEmpty()) {
                                    Text(
                                        text = "Search devices or MAC...",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = cs.onSurfaceVariant,
                                    )
                                }
                                BasicTextField(
                                    value = state.searchQuery,
                                    onValueChange = onSearchChange,
                                    singleLine = true,
                                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = cs.onSurface),
                                    cursorBrush = SolidColor(cs.primary),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }

                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        item {
                            ExpressiveGroupChip(
                                label = "All (${state.devices.size})",
                                selected = state.selectedGroupFilter == "ALL",
                                onClick = { onGroupFilterChange("ALL") },
                            )
                        }
                        if (admin) {
                            val ungroupedCount = state.devices.count { it.groupId == null }
                            item {
                                ExpressiveGroupChip(
                                    label = "Ungrouped ($ungroupedCount)",
                                    selected = state.selectedGroupFilter == "UNGROUPED",
                                    onClick = { onGroupFilterChange("UNGROUPED") },
                                )
                            }
                        }
                        items(state.groups, key = { it.id }) { g ->
                            ExpressiveGroupChip(
                                label = "${g.name} (${g.deviceCount})",
                                selected = state.selectedGroupFilter == g.id,
                                onClick = { onGroupFilterChange(g.id) },
                            )
                        }
                    }

                    PillSegmentedStatusControl(
                        options = listOf("ALL" to "Any", "ALLOWED" to "Allowed", "BLOCKED" to "Blocked"),
                        selected = state.statusFilter,
                        onSelect = onStatusFilterChange,
                    )
                }
            }

            // Selected Group Summary Card (PRESERVED)
            if (selectedGroupObj != null) {
                item(key = "selected_group_card") {
                    val canEditSelected = Rbac.canEditGroup(account, selectedGroupObj.id)
                    val sched = Formatters.scheduleSummary(selectedGroupObj)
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
                                    text = selectedGroupObj.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = cs.onSurface,
                                )
                                if (selectedGroupObj.description.isNotBlank()) {
                                    Text(
                                        text = selectedGroupObj.description,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurfaceVariant,
                                    )
                                }
                                Text(
                                    text = sched ?: "No schedule restrictions",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant,
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (canEditSelected) {
                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(cs.primaryContainer)
                                            .clickable {
                                                editingGroup = selectedGroupObj
                                                showGroupDialog = true
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Edit,
                                            contentDescription = "Edit group",
                                            tint = cs.onPrimaryContainer,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                                if (admin) {
                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(cs.errorContainer)
                                            .clickable { deletingGroup = selectedGroupObj },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Delete,
                                            contentDescription = "Delete group",
                                            tint = cs.error,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Device Cards
            if (state.loading && state.devices.isEmpty()) {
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
            } else if (filteredDevices.isEmpty()) {
                item(key = "empty") {
                    EmptyStateCard(
                        title = "No matching devices",
                        subtitle = "Adjust filters or add a new device.",
                    )
                }
            } else {
                items(filteredDevices, key = { it.id }) { device ->
                    val canManage = Rbac.canManageGroup(account, device.groupId)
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
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = 12.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Text(
                                        text = device.name,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = cs.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = device.mac,
                                        style = StitchMonoText.sm,
                                        color = cs.onSurfaceVariant,
                                    )
                                }
                                StitchSwitch(
                                    checked = device.enabled,
                                    enabled = canManage,
                                    onCheckedChange = { onToggleDevice(device, it) },
                                )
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
                                Row(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    // Explicit Allowed / Blocked status badge PRESERVED
                                    Surface(
                                        shape = CircleShape,
                                        color = if (device.enabled) cs.tertiaryContainer else cs.errorContainer,
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Icon(
                                                imageVector = if (device.enabled) {
                                                    Icons.Outlined.CheckCircle
                                                } else {
                                                    Icons.Outlined.Block
                                                },
                                                contentDescription = null,
                                                tint = if (device.enabled) cs.onTertiaryContainer else cs.error,
                                                modifier = Modifier.size(12.dp),
                                            )
                                            Text(
                                                text = if (device.enabled) "Allowed" else "Blocked",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (device.enabled) cs.onTertiaryContainer else cs.error,
                                                maxLines = 1,
                                            )
                                        }
                                    }

                                    // Group pill
                                    Surface(
                                        shape = CircleShape,
                                        color = cs.surfaceContainerHigh,
                                    ) {
                                        Text(
                                            text = device.groupName ?: "Ungrouped",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = cs.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                        )
                                    }
                                }

                                if (canManage) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(
                                            text = "Edit",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = cs.primary,
                                            modifier = Modifier
                                                .clip(CircleShape)
                                                .clickable {
                                                    editingDevice = device
                                                    showDeviceDialog = true
                                                }
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                        )
                                        Text(
                                            text = "Delete",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = cs.error,
                                            modifier = Modifier
                                                .clip(CircleShape)
                                                .clickable { deletingDevice = device }
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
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

    if (showDeviceDialog) {
        DeviceEditorDialog(
            account = account,
            editing = editingDevice,
            groups = state.groups,
            defaultGroupId = selectedGroupObj?.id,
            onCheckDuplicate = onCheckDuplicate,
            onSave = onSaveDevice,
            onDismiss = { showDeviceDialog = false },
        )
    }

    if (showGroupDialog) {
        GroupEditorDialog(
            editing = editingGroup,
            onSave = onSaveGroup,
            onDismiss = { showGroupDialog = false },
        )
    }

    if (showBulkImportDialog) {
        BulkImportDialog(
            account = account,
            groups = state.groups,
            defaultGroupId = selectedGroupObj?.id,
            onRunImport = onBulkImport,
            onDismiss = { showBulkImportDialog = false },
        )
    }

    deletingDevice?.let { target ->
        ConfirmActionDialog(
            title = "Delete ${target.name}?",
            message = "Removes ${target.mac} from the draft configuration. You can undo before publishing.",
            confirmLabel = "Delete",
            isDestructive = true,
            onConfirm = {
                onDeleteDevice(target)
                deletingDevice = null
            },
            onDismiss = { deletingDevice = null },
        )
    }

    deletingGroup?.let { target ->
        ConfirmActionDialog(
            title = "Delete group ${target.name}?",
            message = "Devices in this group will become Ungrouped. You can undo before publishing.",
            confirmLabel = "Delete",
            isDestructive = true,
            onConfirm = {
                onDeleteGroup(target)
                if (state.selectedGroupFilter == target.id) {
                    onGroupFilterChange("ALL")
                }
                deletingGroup = null
            },
            onDismiss = { deletingGroup = null },
        )
    }
}

@Composable
private fun ExpressiveGroupChip(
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
        color = if (selected) cs.primaryContainer else cs.surfaceContainer,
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

@Composable
private fun PillSegmentedStatusControl(
    options: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit,
) {
    val cs = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(CircleShape)
            .background(cs.surfaceContainer)
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEach { (value, label) ->
            val isSelected = value == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(36.dp)
                    .clip(CircleShape)
                    .background(if (isSelected) cs.primary else Color.Transparent)
                    .clickable { onSelect(value) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (isSelected) cs.onPrimary else cs.onSurfaceVariant,
                    maxLines = 1,
                )
            }
        }
    }
}
