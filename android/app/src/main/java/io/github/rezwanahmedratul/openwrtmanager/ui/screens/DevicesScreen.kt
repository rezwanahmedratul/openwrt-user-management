package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.DevicesUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalOpenWrtColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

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
    val c = LocalOpenWrtColors.current
    val admin = Rbac.isAdmin(account)
    val canAddAnyDevice = admin || state.groups.any { Rbac.canManageGroup(account, it.id) }

    var editingDevice by remember { mutableStateOf<Device?>(null) }
    var showDeviceSheet by remember { mutableStateOf(false) }
    var deletingDevice by remember { mutableStateOf<Device?>(null) }

    var editingGroup by remember { mutableStateOf<Group?>(null) }
    var showGroupSheet by remember { mutableStateOf(false) }
    var deletingGroup by remember { mutableStateOf<Group?>(null) }

    var showBulkImportSheet by remember { mutableStateOf(false) }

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
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            item(key = "actions_bar") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (canAddAnyDevice) {
                        Button(
                            onClick = {
                                editingDevice = null
                                showDeviceSheet = true
                            },
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Device")
                        }
                        OutlinedButton(
                            onClick = { showBulkImportSheet = true },
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Icon(Icons.Outlined.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Import", color = c.ink)
                        }
                    }
                    if (admin) {
                        OutlinedButton(
                            onClick = {
                                editingGroup = null
                                showGroupSheet = true
                            },
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Icon(Icons.Outlined.GroupAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Group", color = c.ink)
                        }
                    }
                }
            }

            item(key = "search") {
                OutlinedTextField(
                    value = state.searchQuery,
                    onValueChange = onSearchChange,
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    placeholder = { Text("Search name, MAC, or group") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                    trailingIcon = if (state.searchQuery.isNotEmpty()) {
                        {
                            IconButton(onClick = { onSearchChange("") }) {
                                Icon(Icons.Outlined.Close, contentDescription = "Clear search")
                            }
                        }
                    } else {
                        null
                    },
                    shape = RoundedCornerShape(12.dp),
                )
            }

            item(key = "group_filters") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        FilterChip(
                            selected = state.selectedGroupFilter == "ALL",
                            onClick = { onGroupFilterChange("ALL") },
                            label = { Text("All (${state.devices.size})") },
                        )
                    }
                    if (admin) {
                        val ungroupedCount = state.devices.count { it.groupId == null }
                        item {
                            FilterChip(
                                selected = state.selectedGroupFilter == "UNGROUPED",
                                onClick = { onGroupFilterChange("UNGROUPED") },
                                label = { Text("Ungrouped ($ungroupedCount)") },
                            )
                        }
                    }
                    items(state.groups, key = { it.id }) { g ->
                        FilterChip(
                            selected = state.selectedGroupFilter == g.id,
                            onClick = { onGroupFilterChange(g.id) },
                            label = { Text("${g.name} (${g.deviceCount})") },
                        )
                    }
                }
            }

            item(key = "status_filters") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("ALL" to "Any status", "ALLOWED" to "Allowed", "BLOCKED" to "Blocked").forEach { (key, label) ->
                        FilterChip(
                            selected = state.statusFilter == key,
                            onClick = { onStatusFilterChange(key) },
                            label = { Text(label) },
                        )
                    }
                }
            }

            if (selectedGroupObj != null) {
                item(key = "selected_group_card") {
                    val canEditSelected = Rbac.canEditGroup(account, selectedGroupObj.id)
                    val sched = Formatters.scheduleSummary(selectedGroupObj)
                    HairlineCard(contentPadding = PaddingValues(14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(selectedGroupObj.name, style = MaterialTheme.typography.titleMedium, color = c.ink)
                                if (selectedGroupObj.description.isNotBlank()) {
                                    Text(selectedGroupObj.description, style = MaterialTheme.typography.bodySmall, color = c.inkMuted)
                                }
                                Text(
                                    text = sched ?: "No schedule restrictions",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.inkSubtle,
                                )
                            }
                            Row {
                                if (canEditSelected) {
                                    IconButton(onClick = {
                                        editingGroup = selectedGroupObj
                                        showGroupSheet = true
                                    }) {
                                        Icon(Icons.Outlined.Edit, contentDescription = "Edit group", tint = c.ink)
                                    }
                                }
                                if (admin) {
                                    IconButton(onClick = { deletingGroup = selectedGroupObj }) {
                                        Icon(Icons.Outlined.Delete, contentDescription = "Delete group", tint = c.statusErr)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (state.loading && state.devices.isEmpty()) {
                item(key = "loading") {
                    Box(Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp)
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
                    HairlineCard(contentPadding = PaddingValues(14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(device.name, style = MaterialTheme.typography.titleMedium, color = c.ink)
                                Text(
                                    text = device.mac,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = MonoFontFamily,
                                    color = c.inkMuted,
                                )
                                Text(
                                    text = device.groupName ?: "Ungrouped",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.inkSubtle,
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                if (canManage) {
                                    IconButton(onClick = {
                                        editingDevice = device
                                        showDeviceSheet = true
                                    }) {
                                        Icon(Icons.Outlined.Edit, contentDescription = "Edit device", tint = c.inkMuted)
                                    }
                                    IconButton(onClick = { deletingDevice = device }) {
                                        Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete device", tint = c.statusErr)
                                    }
                                }
                                Switch(
                                    checked = device.enabled,
                                    enabled = canManage,
                                    onCheckedChange = { onToggleDevice(device, it) },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDeviceSheet) {
        DeviceEditorBottomSheet(
            account = account,
            editing = editingDevice,
            groups = state.groups,
            defaultGroupId = selectedGroupObj?.id,
            onCheckDuplicate = onCheckDuplicate,
            onSave = onSaveDevice,
            onDismiss = { showDeviceSheet = false },
        )
    }

    if (showGroupSheet) {
        GroupEditorBottomSheet(
            editing = editingGroup,
            onSave = onSaveGroup,
            onDismiss = { showGroupSheet = false },
        )
    }

    if (showBulkImportSheet) {
        BulkImportBottomSheet(
            account = account,
            groups = state.groups,
            defaultGroupId = selectedGroupObj?.id,
            onRunImport = onBulkImport,
            onDismiss = { showBulkImportSheet = false },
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DeviceEditorBottomSheet(
    account: Account,
    editing: Device?,
    groups: List<Group>,
    defaultGroupId: String?,
    onCheckDuplicate: suspend (mac: String?, name: String?, excludeId: String?) -> DuplicateCheckResponse?,
    onSave: suspend (editingId: String?, mac: String, name: String, enabled: Boolean, groupId: String?) -> Result<Device>,
    onDismiss: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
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
            editing?.groupId ?: defaultGroupId?.takeIf { id -> manageableGroups.any { it.id == id } }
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

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        contentColor = c.ink,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = if (editing == null) "Add Device" else "Edit Device",
                style = MaterialTheme.typography.titleMedium,
                color = c.ink,
            )

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("MAC Address (supports Smart Paste)", style = MaterialTheme.typography.labelMedium, color = c.inkMuted)
                MacSegmentInput(
                    octets = octets,
                    onOctetsChange = { octets = it },
                    onSmartPasteName = { pastedName -> if (name.isBlank()) name = pastedName },
                )
                dupStatus?.mac?.takeIf { fullMac != null && it.message.isNotBlank() }?.let { status ->
                    Text(
                        text = status.message,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (status.exists) c.statusErr else c.statusOk,
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Device Name (ethers)") },
                    shape = RoundedCornerShape(12.dp),
                )
                if (sanitizedName.isNotEmpty() && sanitizedName != name) {
                    Text(
                        text = "Saved as: $sanitizedName",
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = MonoFontFamily,
                        color = c.inkSubtle,
                    )
                }
                dupStatus?.name?.takeIf { sanitizedName.isNotEmpty() && it.message.isNotBlank() }?.let { status ->
                    Text(
                        text = status.message,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (status.exists) c.statusErr else c.statusOk,
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Group", style = MaterialTheme.typography.labelMedium, color = c.inkMuted)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (admin) {
                        item {
                            FilterChip(
                                selected = selectedGroupId == null,
                                onClick = { selectedGroupId = null },
                                label = { Text("Ungrouped") },
                            )
                        }
                    }
                    items(manageableGroups, key = { it.id }) { g ->
                        FilterChip(
                            selected = selectedGroupId == g.id,
                            onClick = { selectedGroupId = g.id },
                            label = { Text(g.name) },
                        )
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Allow Internet Access", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                Switch(checked = enabled, onCheckedChange = { enabled = it })
            }

            if (!error.isNullOrBlank()) ErrorBanner(error!!)

            val hasDup = dupStatus?.mac?.exists == true || dupStatus?.name?.exists == true
            Button(
                onClick = {
                    val mac = fullMac
                    if (mac == null) {
                        error = "Enter a valid 6-octet MAC address."
                        return@Button
                    }
                    if (sanitizedName.isEmpty()) {
                        error = "Enter a valid device name."
                        return@Button
                    }
                    scope.launch {
                        saving = true
                        error = null
                        val res = onSave(editing?.id, mac, sanitizedName, enabled, selectedGroupId)
                        saving = false
                        res.onSuccess { onDismiss() }
                            .onFailure { error = it.message ?: "Unable to save device." }
                    }
                },
                enabled = !saving && !hasDup && fullMac != null && sanitizedName.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
            ) {
                Text(if (saving) "Saving…" else if (editing == null) "Add Device" else "Save Changes")
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun GroupEditorBottomSheet(
    editing: Group?,
    onSave: suspend (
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
    onDismiss: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    val scope = rememberCoroutineScope()

    var name by remember(editing) { mutableStateOf(editing?.name.orEmpty()) }
    var description by remember(editing) { mutableStateOf(editing?.description.orEmpty()) }
    var enabled by remember(editing) { mutableStateOf(editing?.enabled ?: true) }
    var startDate by remember(editing) { mutableStateOf(editing?.startDate.orEmpty()) }
    var stopDate by remember(editing) { mutableStateOf(editing?.stopDate.orEmpty()) }
    var startTime by remember(editing) { mutableStateOf(editing?.startTime.orEmpty()) }
    var stopTime by remember(editing) { mutableStateOf(editing?.stopTime.orEmpty()) }
    var weekdays by remember(editing) { mutableStateOf(editing?.weekdays ?: emptyList()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        contentColor = c.ink,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = if (editing == null) "New Group" else "Edit Group",
                style = MaterialTheme.typography.titleMedium,
                color = c.ink,
            )

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Group Name") },
                shape = RoundedCornerShape(12.dp),
            )
            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Description (optional)") },
                shape = RoundedCornerShape(12.dp),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Group Enabled", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                Switch(checked = enabled, onCheckedChange = { enabled = it })
            }

            Text("Local-Time Schedule (optional)", style = MaterialTheme.typography.labelMedium, color = c.inkMuted)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = startTime,
                    onValueChange = { startTime = it },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    label = { Text("Start HH:MM") },
                    shape = RoundedCornerShape(12.dp),
                )
                OutlinedTextField(
                    value = stopTime,
                    onValueChange = { stopTime = it },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    label = { Text("Stop HH:MM") },
                    shape = RoundedCornerShape(12.dp),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = startDate,
                    onValueChange = { startDate = it },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    label = { Text("Start Date") },
                    placeholder = { Text("YYYY-MM-DD") },
                    shape = RoundedCornerShape(12.dp),
                )
                OutlinedTextField(
                    value = stopDate,
                    onValueChange = { stopDate = it },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    label = { Text("Stop Date") },
                    placeholder = { Text("YYYY-MM-DD") },
                    shape = RoundedCornerShape(12.dp),
                )
            }

            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(Validators.ALL_WEEKDAYS) { day ->
                    val selected = day in weekdays
                    FilterChip(
                        selected = selected,
                        onClick = {
                            weekdays = if (selected) weekdays - day else weekdays + day
                        },
                        label = { Text(day) },
                    )
                }
            }

            if (!error.isNullOrBlank()) ErrorBanner(error!!)

            Button(
                onClick = {
                    val cleanName = name.trim()
                    if (cleanName.isEmpty()) {
                        error = "Group name is required."
                        return@Button
                    }
                    val schedCheck = Validators.validateGroupSchedule(startDate, stopDate, startTime, stopTime)
                    if (!schedCheck.valid) {
                        error = schedCheck.error
                        return@Button
                    }
                    scope.launch {
                        saving = true
                        error = null
                        val res = onSave(
                            editing?.id,
                            cleanName,
                            description.trim(),
                            enabled,
                            startDate.trim().ifEmpty { null },
                            stopDate.trim().ifEmpty { null },
                            startTime.trim().ifEmpty { null },
                            stopTime.trim().ifEmpty { null },
                            weekdays,
                        )
                        saving = false
                        res.onSuccess { onDismiss() }
                            .onFailure { error = it.message ?: "Unable to save group." }
                    }
                },
                enabled = !saving && name.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
            ) {
                Text(if (saving) "Saving…" else if (editing == null) "Create Group" else "Save Changes")
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BulkImportBottomSheet(
    account: Account,
    groups: List<Group>,
    defaultGroupId: String?,
    onRunImport: suspend (text: String, groupId: String?, enabled: Boolean, dryRun: Boolean) -> Result<BulkImportResponse>,
    onDismiss: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val admin = Rbac.isAdmin(account)
    val manageableGroups = remember(groups, account) {
        groups.filter { Rbac.canManageGroup(account, it.id) }
    }

    var text by remember { mutableStateOf("") }
    var selectedGroupId by remember {
        mutableStateOf(
            defaultGroupId?.takeIf { id -> manageableGroups.any { it.id == id } }
                ?: if (admin) null else manageableGroups.firstOrNull()?.id
        )
    }
    var enabled by remember { mutableStateOf(true) }
    var previewReport by remember { mutableStateOf<BulkImportResponse?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
            }.onSuccess { content ->
                if (!content.isNullOrBlank()) {
                    text = content
                    previewReport = null
                }
            }.onFailure {
                error = "Unable to read selected file."
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        contentColor = c.ink,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Bulk Import Devices", style = MaterialTheme.typography.titleMedium, color = c.ink)
                TextButton(onClick = { filePicker.launch(arrayOf("text/*", "*/*")) }) {
                    Icon(Icons.Outlined.FolderOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Pick File")
                }
            }

            OutlinedTextField(
                value = text,
                onValueChange = {
                    text = it
                    previewReport = null
                },
                modifier = Modifier.fillMaxWidth().height(140.dp),
                label = { Text("Paste <MAC> <Name> lines or ethers file") },
                placeholder = { Text("AA:BB:CC:DD:EE:01 Living_Room_TV", fontFamily = MonoFontFamily) },
                shape = RoundedCornerShape(12.dp),
            )

            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (admin) {
                    item {
                        FilterChip(
                            selected = selectedGroupId == null,
                            onClick = { selectedGroupId = null },
                            label = { Text("Ungrouped") },
                        )
                    }
                }
                items(manageableGroups, key = { it.id }) { g ->
                    FilterChip(
                        selected = selectedGroupId == g.id,
                        onClick = { selectedGroupId = g.id },
                        label = { Text(g.name) },
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Allow imported devices", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                Switch(checked = enabled, onCheckedChange = { enabled = it })
            }

            previewReport?.let { rep ->
                val validCount = rep.report.count { it.status == "valid" }
                HairlineCard(contentPadding = PaddingValues(12.dp)) {
                    Text(
                        "Dry-run: $validCount valid · ${rep.report.size - validCount} skipped",
                        style = MaterialTheme.typography.labelMedium,
                        color = c.ink,
                    )
                    Spacer(Modifier.height(6.dp))
                    rep.report.take(8).forEach { line ->
                        Text(
                            text = "L${line.lineNumber}: ${line.mac ?: "—"} ${line.name} (${line.status})",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = MonoFontFamily,
                            color = if (line.status == "valid") c.statusOk else c.statusWarn,
                        )
                    }
                }
            }

            if (!error.isNullOrBlank()) ErrorBanner(error!!)

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            busy = true
                            error = null
                            val res = onRunImport(text, selectedGroupId, enabled, true)
                            busy = false
                            res.onSuccess { previewReport = it }
                                .onFailure { error = it.message ?: "Validation failed." }
                        }
                    },
                    enabled = !busy && text.isNotBlank(),
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text("Validate")
                }
                Button(
                    onClick = {
                        scope.launch {
                            busy = true
                            error = null
                            val res = onRunImport(text, selectedGroupId, enabled, false)
                            busy = false
                            res.onSuccess { onDismiss() }
                                .onFailure { error = it.message ?: "Import failed." }
                        }
                    },
                    enabled = !busy && text.isNotBlank(),
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
                ) {
                    Text(if (busy) "Working…" else "Import")
                }
            }
        }
    }
}
