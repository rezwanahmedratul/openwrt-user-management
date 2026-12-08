package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.DevicesUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.BulkImportDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.DeviceEditorDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs.GroupEditorDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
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
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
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
        val q = state.searchQuery.trim().lowercase()
        state.devices.filter { d ->
            val groupMatch = when (state.selectedGroupFilter) {
                "ALL" -> true
                "UNGROUPED" -> d.groupId == null
                else -> d.groupId == state.selectedGroupFilter
            }
            val statusMatch = when (state.statusFilter) {
                "ALLOWED" -> d.enabled
                "BLOCKED" -> !d.enabled
                else -> true
            }
            val searchMatch = q.isEmpty() ||
                d.name.lowercase().contains(q) ||
                d.mac.lowercase().contains(q) ||
                (d.groupName?.lowercase()?.contains(q) == true)
            groupMatch && statusMatch && searchMatch
        }
    }

    val selectedGroupObj = state.groups.firstOrNull { it.id == state.selectedGroupFilter }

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

            // Top Role-Gated Action Row (3-col Stitch grid)
            if (canAddAnyDevice || admin) {
                item(key = "actions_bar") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(s.sm),
                    ) {
                        if (canAddAnyDevice) {
                            Button(
                                onClick = {
                                    editingDevice = null
                                    showDeviceDialog = true
                                },
                                shape = RoundedCornerShape(r.md),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = c.primary,
                                    contentColor = c.onPrimary,
                                ),
                                contentPadding = PaddingValues(horizontal = s.sm, vertical = s.xs),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(40.dp),
                            ) {
                                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(s.xs))
                                Text("Device", style = MaterialTheme.typography.labelMedium, maxLines = 1)
                            }
                            OutlinedButton(
                                onClick = { showBulkImportDialog = true },
                                shape = RoundedCornerShape(r.md),
                                border = BorderStroke(1.dp, c.outlineStrong),
                                colors = ButtonDefaults.outlinedButtonColors(
                                    containerColor = c.surface,
                                    contentColor = c.onSurface,
                                ),
                                contentPadding = PaddingValues(horizontal = s.sm, vertical = s.xs),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(40.dp),
                            ) {
                                Icon(Icons.Outlined.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(s.xs))
                                Text("Import", style = MaterialTheme.typography.labelMedium, maxLines = 1)
                            }
                        }
                        if (admin) {
                            OutlinedButton(
                                onClick = {
                                    editingGroup = null
                                    showGroupDialog = true
                                },
                                shape = RoundedCornerShape(r.md),
                                border = BorderStroke(1.dp, c.outlineStrong),
                                colors = ButtonDefaults.outlinedButtonColors(
                                    containerColor = c.surface,
                                    contentColor = c.onSurface,
                                ),
                                contentPadding = PaddingValues(horizontal = s.sm, vertical = s.xs),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(40.dp),
                            ) {
                                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(s.xs))
                                Text("Group", style = MaterialTheme.typography.labelMedium, maxLines = 1)
                            }
                        }
                    }
                }
            }

            // Search & Filters
            item(key = "search_and_filters") {
                Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                    StitchTextInput(
                        value = state.searchQuery,
                        onValueChange = onSearchChange,
                        placeholder = "Search devices or MAC...",
                        containerColor = c.surface,
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Outlined.Search,
                                contentDescription = null,
                                tint = c.onSurfaceMuted,
                                modifier = Modifier.size(18.dp),
                            )
                        },
                    )

                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(s.sm),
                    ) {
                        item {
                            GroupFilterChip(
                                label = "All (${state.devices.size})",
                                selected = state.selectedGroupFilter == "ALL",
                                onClick = { onGroupFilterChange("ALL") },
                            )
                        }
                        if (admin) {
                            val ungroupedCount = state.devices.count { it.groupId == null }
                            item {
                                GroupFilterChip(
                                    label = "Ungrouped ($ungroupedCount)",
                                    selected = state.selectedGroupFilter == "UNGROUPED",
                                    onClick = { onGroupFilterChange("UNGROUPED") },
                                )
                            }
                        }
                        items(state.groups, key = { it.id }) { g ->
                            GroupFilterChip(
                                label = "${g.name} (${g.deviceCount})",
                                selected = state.selectedGroupFilter == g.id,
                                onClick = { onGroupFilterChange(g.id) },
                            )
                        }
                    }

                    StitchSegmentedControl(
                        options = listOf("ALL" to "Any", "ALLOWED" to "Allowed", "BLOCKED" to "Blocked"),
                        selected = state.statusFilter,
                        onSelect = onStatusFilterChange,
                        itemHeight = 32.dp,
                    )
                }
            }

            // Selected Group Banner
            if (selectedGroupObj != null) {
                item(key = "selected_group_card") {
                    val canEditSelected = Rbac.canEditGroup(account, selectedGroupObj.id)
                    val sched = Formatters.scheduleSummary(selectedGroupObj)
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
                                    text = selectedGroupObj.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = c.onSurface,
                                )
                                if (selectedGroupObj.description.isNotBlank()) {
                                    Text(
                                        text = selectedGroupObj.description,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = c.onSurfaceSecondary,
                                    )
                                }
                                Text(
                                    text = sched ?: "No schedule restrictions",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = c.onSurfaceSecondary,
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(s.xs)) {
                                if (canEditSelected) {
                                    Box(
                                        modifier = Modifier
                                            .size(32.dp)
                                            .clip(RoundedCornerShape(r.sm))
                                            .background(c.surfaceElevated)
                                            .border(1.dp, c.outline, RoundedCornerShape(r.sm))
                                            .clickable {
                                                editingGroup = selectedGroupObj
                                                showGroupDialog = true
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Edit,
                                            contentDescription = "Edit group",
                                            tint = c.onSurface,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                                if (admin) {
                                    Box(
                                        modifier = Modifier
                                            .size(32.dp)
                                            .clip(RoundedCornerShape(r.sm))
                                            .background(c.surfaceElevated)
                                            .border(1.dp, c.outline, RoundedCornerShape(r.sm))
                                            .clickable { deletingGroup = selectedGroupObj },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Delete,
                                            contentDescription = "Delete group",
                                            tint = c.onSurfaceSecondary,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Device List
            if (state.loading && state.devices.isEmpty()) {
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
                    StitchCard {
                        Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = s.md),
                                    verticalArrangement = Arrangement.spacedBy(s.xs),
                                ) {
                                    Text(
                                        text = device.name,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = c.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = device.mac,
                                        style = StitchMonoText.sm,
                                        color = c.onSurfaceMuted,
                                    )
                                    if (state.selectedGroupFilter == "ALL") {
                                        Text(
                                            text = device.groupName ?: "Ungrouped",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = c.onSurfaceSecondary,
                                        )
                                    }
                                }
                                StitchSwitch(
                                    checked = device.enabled,
                                    enabled = canManage,
                                    onCheckedChange = { onToggleDevice(device, it) },
                                )
                            }

                            HorizontalDivider(color = c.outline, thickness = 1.dp)

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (device.enabled) "Allowed" else "Blocked",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (device.enabled) c.onSurface else c.onSurfaceMuted,
                                )
                                if (canManage) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(s.xs)) {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(r.sm))
                                                .clickable {
                                                    editingDevice = device
                                                    showDeviceDialog = true
                                                }
                                                .padding(horizontal = s.sm, vertical = s.xs),
                                        ) {
                                            Text(
                                                text = "Edit",
                                                style = MaterialTheme.typography.labelMedium,
                                                color = c.onSurfaceSecondary,
                                            )
                                        }
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(r.sm))
                                                .clickable { deletingDevice = device }
                                                .padding(horizontal = s.sm, vertical = s.xs),
                                        ) {
                                            Text(
                                                text = "Delete",
                                                style = MaterialTheme.typography.labelMedium,
                                                color = c.onSurfaceMuted,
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
private fun GroupFilterChip(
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
            .background(if (selected) c.surfaceElevated else c.surface)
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
