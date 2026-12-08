package io.github.rezwanahmedratul.openwrtmanager.domain

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.UUID

sealed interface ClientPublishOp {
    fun toJsonObject(): JsonObject

    data class GroupCreate(
        val clientId: String,
        val name: String,
        val description: String,
        val enabled: Boolean,
        val startDate: String?,
        val stopDate: String?,
        val startTime: String?,
        val stopTime: String?,
        val weekdays: List<String>,
    ) : ClientPublishOp {
        override fun toJsonObject(): JsonObject = buildJsonObject {
            put("kind", "group.create")
            put("clientId", clientId)
            put("name", name)
            put("description", description)
            put("enabled", enabled)
            if (startDate != null) put("startDate", startDate) else put("startDate", JsonNull)
            if (stopDate != null) put("stopDate", stopDate) else put("stopDate", JsonNull)
            if (startTime != null) put("startTime", startTime) else put("startTime", JsonNull)
            if (stopTime != null) put("stopTime", stopTime) else put("stopTime", JsonNull)
            put("weekdays", JsonArray(weekdays.map { JsonPrimitive(it) }))
        }
    }

    data class GroupUpdate(
        val id: String,
        val name: String? = null,
        val description: String? = null,
        val enabled: Boolean? = null,
        val includeSchedule: Boolean = false,
        val startDate: String? = null,
        val stopDate: String? = null,
        val startTime: String? = null,
        val stopTime: String? = null,
        val weekdays: List<String>? = null,
    ) : ClientPublishOp {
        override fun toJsonObject(): JsonObject = buildJsonObject {
            put("kind", "group.update")
            put("id", id)
            put("patch", buildJsonObject {
                if (name != null) put("name", name)
                if (description != null) put("description", description)
                if (enabled != null) put("enabled", enabled)
                if (includeSchedule) {
                    if (startDate != null) put("startDate", startDate) else put("startDate", JsonNull)
                    if (stopDate != null) put("stopDate", stopDate) else put("stopDate", JsonNull)
                    if (startTime != null) put("startTime", startTime) else put("startTime", JsonNull)
                    if (stopTime != null) put("stopTime", stopTime) else put("stopTime", JsonNull)
                    put("weekdays", JsonArray((weekdays ?: emptyList()).map { JsonPrimitive(it) }))
                }
            })
        }
    }

    data class GroupDelete(val id: String) : ClientPublishOp {
        override fun toJsonObject(): JsonObject = buildJsonObject {
            put("kind", "group.delete")
            put("id", id)
        }
    }

    data class DeviceCreate(
        val clientId: String,
        val mac: String,
        val name: String,
        val enabled: Boolean,
        val groupId: String?,
    ) : ClientPublishOp {
        override fun toJsonObject(): JsonObject = buildJsonObject {
            put("kind", "device.create")
            put("clientId", clientId)
            put("mac", mac)
            put("name", name)
            put("enabled", enabled)
            if (groupId != null) put("groupId", groupId) else put("groupId", JsonNull)
        }
    }

    data class DeviceUpdate(
        val id: String,
        val mac: String? = null,
        val name: String? = null,
        val enabled: Boolean? = null,
        val updateGroup: Boolean = false,
        val groupId: String? = null,
    ) : ClientPublishOp {
        override fun toJsonObject(): JsonObject = buildJsonObject {
            put("kind", "device.update")
            put("id", id)
            put("patch", buildJsonObject {
                if (mac != null) put("mac", mac)
                if (name != null) put("name", name)
                if (enabled != null) put("enabled", enabled)
                if (updateGroup) {
                    if (groupId != null) put("groupId", groupId) else put("groupId", JsonNull)
                }
            })
        }
    }

    data class DeviceDelete(val id: String) : ClientPublishOp {
        override fun toJsonObject(): JsonObject = buildJsonObject {
            put("kind", "device.delete")
            put("id", id)
        }
    }

    data class SettingsUpdate(
        val baseFirewallTemplate: String? = null,
        val allowAllMode: Boolean? = null,
        val allowAllUntil: String? = null,
        val includeAllowAllUntil: Boolean = false,
        val allowAllDuration: AllowAllDurationSpec? = null,
        val includeAllowAllDuration: Boolean = false,
    ) : ClientPublishOp {
        override fun toJsonObject(): JsonObject = buildJsonObject {
            put("kind", "settings.update")
            put("patch", buildJsonObject {
                if (baseFirewallTemplate != null) put("baseFirewallTemplate", baseFirewallTemplate)
                if (allowAllMode != null) put("allowAllMode", allowAllMode)
                if (includeAllowAllUntil) {
                    if (allowAllUntil != null) put("allowAllUntil", allowAllUntil) else put("allowAllUntil", JsonNull)
                }
                if (includeAllowAllDuration) {
                    if (allowAllDuration != null) {
                        put("allowAllDuration", buildJsonObject {
                            put("unit", if (allowAllDuration.unit == AllowAllDurationUnit.HOURS) "hours" else "days")
                            put("value", allowAllDuration.value)
                        })
                    } else {
                        put("allowAllDuration", JsonNull)
                    }
                }
            })
        }
    }
}

data class LocalDraftAction(
    val id: String,
    val seq: Int,
    val summary: String,
    val actorName: String,
    val createdAt: String,
    val ops: List<ClientPublishOp>,
)

data class LocalDraftBaseState(
    val groups: List<Group> = emptyList(),
    val devices: List<Device> = emptyList(),
    val devicesLoaded: Boolean = false,
    val settings: RouterSettings? = null,
    val dashboard: DashboardResponse? = null,
    val published: ConfigPublishedPayload? = null,
    val latestPublishedVersion: Int = 0,
    val latestPublishedHash: String? = null,
    val routerAppliedVersion: Int? = null,
    val routerOnline: Boolean = false,
    val serverAllowAllMode: Boolean = false,
    val serverAllowAllUntil: String? = null,
    val serverAllowAllSetByRole: AccountRole? = null,
)

data class MergedLocalState(
    val groups: List<Group>,
    val devices: List<Device>,
    val devicesLoaded: Boolean,
    val settings: RouterSettings?,
    val dashboard: DashboardResponse?,
    val draftState: DraftStateSummary,
    val draftActions: List<DraftActionListItem>,
    val activeOps: List<ClientPublishOp>,
    val configPreview: ConfigPreviewResponse?,
    val pendingAllowAllDuration: AllowAllDurationSpec?,
    val hasAnyLocalEdits: Boolean,
    val hasPublishableChanges: Boolean,
)

object LocalDraftEngine {
    fun newLocalId(prefix: String): String =
        "${prefix}_${UUID.randomUUID().toString().replace("-", "").take(12)}"

    fun applyOps(
        baseGroups: List<Group>,
        baseDevices: List<Device>,
        baseSettings: RouterSettings?,
        ops: List<ClientPublishOp>,
    ): Triple<List<Group>, List<Device>, RouterSettings?> {
        var groups = baseGroups.toMutableList()
        var devices = baseDevices.toMutableList()
        var settings = baseSettings
        val now = Instant.now().toString()

        for (op in ops) {
            when (op) {
                is ClientPublishOp.GroupCreate -> {
                    groups.add(
                        Group(
                            id = op.clientId,
                            name = op.name,
                            description = op.description,
                            enabled = op.enabled,
                            startDate = op.startDate,
                            stopDate = op.stopDate,
                            startTime = op.startTime,
                            stopTime = op.stopTime,
                            weekdays = op.weekdays,
                            createdAt = now,
                            updatedAt = now,
                        )
                    )
                }
                is ClientPublishOp.GroupUpdate -> {
                    groups = groups.map { g ->
                        if (g.id != op.id) g
                        else g.copy(
                            name = op.name ?: g.name,
                            description = op.description ?: g.description,
                            enabled = op.enabled ?: g.enabled,
                            startDate = if (op.includeSchedule) op.startDate else g.startDate,
                            stopDate = if (op.includeSchedule) op.stopDate else g.stopDate,
                            startTime = if (op.includeSchedule) op.startTime else g.startTime,
                            stopTime = if (op.includeSchedule) op.stopTime else g.stopTime,
                            weekdays = if (op.includeSchedule) (op.weekdays ?: emptyList()) else g.weekdays,
                            updatedAt = now,
                        )
                    }.toMutableList()
                }
                is ClientPublishOp.GroupDelete -> {
                    groups = groups.filter { it.id != op.id }.toMutableList()
                    devices = devices.map { d ->
                        if (d.groupId == op.id) d.copy(groupId = null, groupName = null) else d
                    }.toMutableList()
                }
                is ClientPublishOp.DeviceCreate -> {
                    devices.add(
                        Device(
                            id = op.clientId,
                            mac = op.mac,
                            name = op.name,
                            enabled = op.enabled,
                            groupId = op.groupId,
                            groupName = null,
                            createdAt = now,
                            updatedAt = now,
                        )
                    )
                }
                is ClientPublishOp.DeviceUpdate -> {
                    devices = devices.map { d ->
                        if (d.id != op.id) d
                        else d.copy(
                            mac = op.mac ?: d.mac,
                            name = op.name ?: d.name,
                            enabled = op.enabled ?: d.enabled,
                            groupId = if (op.updateGroup) op.groupId else d.groupId,
                            updatedAt = now,
                        )
                    }.toMutableList()
                }
                is ClientPublishOp.DeviceDelete -> {
                    devices = devices.filter { it.id != op.id }.toMutableList()
                }
                is ClientPublishOp.SettingsUpdate -> {
                    if (settings != null) {
                        val nextMode = op.allowAllMode ?: settings.allowAllMode
                        var nextUntil = settings.allowAllUntil
                        var nextRole = settings.allowAllSetByRole
                        if (op.allowAllMode == false) {
                            nextUntil = null
                            nextRole = null
                        } else if (op.includeAllowAllDuration && op.allowAllDuration != null) {
                            nextUntil = null
                        } else if (op.includeAllowAllUntil) {
                            nextUntil = op.allowAllUntil
                        }
                        settings = settings.copy(
                            baseFirewallTemplate = op.baseFirewallTemplate ?: settings.baseFirewallTemplate,
                            allowAllMode = nextMode,
                            allowAllUntil = nextUntil,
                            allowAllSetByRole = nextRole,
                            updatedAt = now,
                        )
                    }
                }
            }
        }

        val groupNames = groups.associate { it.id to it.name }
        val totalCounts = mutableMapOf<String, Int>()
        val allowedCounts = mutableMapOf<String, Int>()
        val normalizedDevices = devices.map { d ->
            val gid = d.groupId?.takeIf { groupNames.containsKey(it) }
            if (gid != null) {
                totalCounts[gid] = (totalCounts[gid] ?: 0) + 1
                if (d.enabled) {
                    allowedCounts[gid] = (allowedCounts[gid] ?: 0) + 1
                }
            }
            d.copy(
                groupId = gid,
                groupName = gid?.let { groupNames[it] },
            )
        }
        val normalizedGroups = groups.map { g ->
            g.copy(
                deviceCount = totalCounts[g.id] ?: 0,
                allowedCount = allowedCounts[g.id] ?: 0,
            )
        }

        return Triple(normalizedGroups, normalizedDevices, settings)
    }

    fun buildMergedState(
        base: LocalDraftBaseState,
        history: List<LocalDraftAction>,
        cursor: Int,
    ): MergedLocalState {
        val safeCursor = cursor.coerceIn(0, history.size)
        val activeHistory = history.subList(0, safeCursor)
        val activeOps = activeHistory.flatMap { it.ops }

        val sourceGroups = base.groups.ifEmpty { base.dashboard?.groups.orEmpty() }
        val sourceDevices = base.devices

        val (groups, devices, settings) = applyOps(
            sourceGroups,
            sourceDevices,
            base.settings,
            activeOps,
        )

        var effectiveAllowAll = settings?.allowAllMode ?: base.serverAllowAllMode
        var effectiveAllowAllUntil = base.serverAllowAllUntil
        var effectiveAllowAllSetByRole = base.serverAllowAllSetByRole
        var pendingAllowAllDuration: AllowAllDurationSpec? = null
        for (op in activeOps) {
            if (op is ClientPublishOp.SettingsUpdate) {
                if (op.allowAllMode != null) {
                    effectiveAllowAll = op.allowAllMode
                }
                if (op.allowAllMode == false) {
                    effectiveAllowAllUntil = null
                    effectiveAllowAllSetByRole = null
                    pendingAllowAllDuration = null
                } else if (op.includeAllowAllDuration) {
                    pendingAllowAllDuration = op.allowAllDuration
                    if (op.allowAllDuration != null) {
                        effectiveAllowAllUntil = null
                    }
                } else if (op.includeAllowAllUntil) {
                    effectiveAllowAllUntil = op.allowAllUntil
                    pendingAllowAllDuration = null
                }
            }
        }

        val devicesForDiffBase = if (base.devicesLoaded) {
            sourceDevices
        } else {
            sourceGroups.mapIndexedNotNull { idx, g ->
                if (g.allowedCount > 0) {
                    Device(
                        id = "placeholder_${g.id}",
                        mac = "00:00:00:00:%02X:%02X".format((idx shr 8) and 0xFF, idx and 0xFF),
                        name = "placeholder_${g.id}",
                        enabled = true,
                        groupId = g.id,
                    )
                } else null
            }
        }
        val devicesForDiffEffective = if (base.devicesLoaded) {
            devices
        } else {
            applyOps(sourceGroups, devicesForDiffBase, base.settings, activeOps).second
        }

        val baseTpl = base.settings?.baseFirewallTemplate.orEmpty()
        val effectiveTpl = settings?.baseFirewallTemplate ?: baseTpl
        val baseFw = ConfigGenerator.generateFirewall(baseTpl, sourceGroups, devicesForDiffBase, base.serverAllowAllMode)
        val baseEth = ConfigGenerator.generateEthers(devicesForDiffBase)
        val effFw = ConfigGenerator.generateFirewall(effectiveTpl, groups, devicesForDiffEffective, effectiveAllowAll)
        val effEth = ConfigGenerator.generateEthers(devicesForDiffEffective)

        val configPreview = base.settings?.let { st ->
            val fullFw = ConfigGenerator.generateFirewall(
                settings?.baseFirewallTemplate ?: st.baseFirewallTemplate,
                groups,
                devices,
                effectiveAllowAll,
            )
            val fullHash = ConfigGenerator.computeConfigHash(fullFw, effEth)
            val textChanged = if (base.published == null) {
                true
            } else if (base.devicesLoaded) {
                fullFw != base.published.firewallText || effEth != base.published.ethersText
            } else {
                baseFw != effFw || baseEth != effEth
            }
            val hasDiff = base.published == null || (activeOps.isNotEmpty() && textChanged)
            ConfigPreviewResponse(
                draft = ConfigDraftPayload(
                    firewallText = if (activeOps.isEmpty() && base.published != null) base.published.firewallText else fullFw,
                    ethersText = if (activeOps.isEmpty() && base.published != null) base.published.ethersText else effEth,
                    hash = if (activeOps.isEmpty() && base.published != null) base.published.hash else fullHash,
                ),
                published = base.published,
                hasChanges = hasDiff,
                allowAllMode = effectiveAllowAll,
            )
        }

        val hasAllowAllMetaChange = effectiveAllowAll != base.serverAllowAllMode ||
            effectiveAllowAllUntil != base.serverAllowAllUntil ||
            pendingAllowAllDuration != null

        val hasPublishableChanges = activeOps.isNotEmpty() && (
            (if (configPreview != null && base.published != null) {
                configPreview.hasChanges
            } else {
                baseFw != effFw || baseEth != effEth
            }) || hasAllowAllMetaChange
        )

        val canUndo = safeCursor > 0
        val canRedo = safeCursor < history.size
        val draftState = DraftStateSummary(
            hasUnpublishedChanges = hasPublishableChanges,
            canUndo = canUndo,
            canRedo = canRedo,
            undoSummary = if (canUndo) history[safeCursor - 1].summary else null,
            redoSummary = if (canRedo) history[safeCursor].summary else null,
            pendingActionCount = safeCursor,
            latestPublishedVersion = base.latestPublishedVersion,
            latestPublishedHash = base.latestPublishedHash,
            routerAppliedVersion = base.routerAppliedVersion,
            routerOnline = base.routerOnline,
            allowAllMode = effectiveAllowAll,
            allowAllUntil = effectiveAllowAllUntil,
            allowAllSetByRole = effectiveAllowAllSetByRole,
        )

        val dashboard = base.dashboard?.let { dash ->
            val mergedGroups = if (base.devicesLoaded || sourceGroups.isEmpty()) {
                groups
            } else {
                val origMap = sourceGroups.associateBy { it.id }
                groups.map { g ->
                    val orig = origMap[g.id]
                    if (orig != null) g.copy(deviceCount = orig.deviceCount, allowedCount = orig.allowedCount) else g
                }
            }
            val stats = if (base.devicesLoaded) {
                DashboardStats(
                    totalDevices = devices.size,
                    allowedDevices = devices.count { it.enabled },
                    blockedDevices = devices.count { !it.enabled },
                    totalGroups = mergedGroups.size,
                    activeGroups = mergedGroups.count { it.enabled },
                    ungroupedCount = devices.count { it.groupId == null },
                )
            } else {
                dash.stats.copy(
                    totalGroups = mergedGroups.size,
                    activeGroups = mergedGroups.count { it.enabled },
                )
            }
            dash.copy(
                stats = stats,
                groups = mergedGroups,
                draftState = draftState,
            )
        }

        val draftActions = history.indices.reversed().map { idx ->
            val item = history[idx]
            val undone = idx >= safeCursor
            DraftActionListItem(
                id = item.id,
                seq = item.seq,
                actorId = null,
                actorName = item.actorName,
                actorLabel = item.actorName,
                actionType = "local",
                summary = item.summary,
                undone = undone,
                undoneByAdmin = false,
                canUndo = !undone && idx == safeCursor - 1,
                canRedo = undone && idx == safeCursor,
                createdAt = item.createdAt,
            )
        }

        return MergedLocalState(
            groups = groups,
            devices = devices,
            devicesLoaded = base.devicesLoaded,
            settings = settings,
            dashboard = dashboard,
            draftState = draftState,
            draftActions = draftActions,
            activeOps = activeOps,
            configPreview = configPreview,
            pendingAllowAllDuration = pendingAllowAllDuration,
            hasAnyLocalEdits = history.isNotEmpty(),
            hasPublishableChanges = hasPublishableChanges,
        )
    }

    fun normalizePublishOps(ops: List<ClientPublishOp>): List<ClientPublishOp> {
        val createdDevIds = mutableSetOf<String>()
        val deletedDevIds = mutableSetOf<String>()
        for (op in ops) {
            if (op is ClientPublishOp.DeviceCreate) createdDevIds.add(op.clientId)
            if (op is ClientPublishOp.DeviceDelete && op.id in createdDevIds) {
                deletedDevIds.add(op.id)
            }
        }
        return ops.filter { op ->
            when (op) {
                is ClientPublishOp.DeviceCreate -> op.clientId !in deletedDevIds
                is ClientPublishOp.DeviceUpdate -> op.id !in deletedDevIds
                is ClientPublishOp.DeviceDelete -> op.id !in deletedDevIds
                else -> true
            }
        }
    }

    /**
     * Returns true when every effective local mutation in [ops] is already reflected
     * in the server's [baseGroups], [baseDevices], and [baseSettings].
     */
    fun areOpsAlreadyApplied(
        baseGroups: List<Group>,
        baseDevices: List<Device>,
        baseSettings: RouterSettings?,
        ops: List<ClientPublishOp>,
    ): Boolean {
        val normalized = normalizePublishOps(ops)
        if (normalized.isEmpty()) return false

        val createdGroups = linkedMapOf<String, Group>()
        val createdDevices = linkedMapOf<String, Device>()
        val deletedExistingGroupIds = mutableSetOf<String>()
        val deletedExistingDeviceIds = mutableSetOf<String>()
        val existingGroupUpdates = linkedMapOf<String, ClientPublishOp.GroupUpdate>()
        val existingDeviceUpdates = linkedMapOf<String, ClientPublishOp.DeviceUpdate>()
        val settingsUpdates = mutableListOf<ClientPublishOp.SettingsUpdate>()

        for (op in normalized) {
            when (op) {
                is ClientPublishOp.GroupCreate -> {
                    createdGroups[op.clientId] = Group(
                        id = op.clientId,
                        name = op.name.trim(),
                        description = op.description.trim(),
                        enabled = op.enabled,
                        startDate = op.startDate?.takeIf { it.isNotBlank() },
                        stopDate = op.stopDate?.takeIf { it.isNotBlank() },
                        startTime = op.startTime?.takeIf { it.isNotBlank() },
                        stopTime = op.stopTime?.takeIf { it.isNotBlank() },
                        weekdays = op.weekdays,
                    )
                }
                is ClientPublishOp.GroupUpdate -> {
                    val created = createdGroups[op.id]
                    if (created != null) {
                        createdGroups[op.id] = created.copy(
                            name = op.name?.trim() ?: created.name,
                            description = op.description?.trim() ?: created.description,
                            enabled = op.enabled ?: created.enabled,
                            startDate = if (op.includeSchedule) op.startDate?.takeIf { it.isNotBlank() } else created.startDate,
                            stopDate = if (op.includeSchedule) op.stopDate?.takeIf { it.isNotBlank() } else created.stopDate,
                            startTime = if (op.includeSchedule) op.startTime?.takeIf { it.isNotBlank() } else created.startTime,
                            stopTime = if (op.includeSchedule) op.stopTime?.takeIf { it.isNotBlank() } else created.stopTime,
                            weekdays = if (op.includeSchedule) (op.weekdays ?: emptyList()) else created.weekdays,
                        )
                    } else {
                        val prev = existingGroupUpdates[op.id]
                        existingGroupUpdates[op.id] = if (prev == null) {
                            op
                        } else {
                            ClientPublishOp.GroupUpdate(
                                id = op.id,
                                name = op.name ?: prev.name,
                                description = op.description ?: prev.description,
                                enabled = op.enabled ?: prev.enabled,
                                includeSchedule = prev.includeSchedule || op.includeSchedule,
                                startDate = if (op.includeSchedule) op.startDate else prev.startDate,
                                stopDate = if (op.includeSchedule) op.stopDate else prev.stopDate,
                                startTime = if (op.includeSchedule) op.startTime else prev.startTime,
                                stopTime = if (op.includeSchedule) op.stopTime else prev.stopTime,
                                weekdays = if (op.includeSchedule) op.weekdays else prev.weekdays,
                            )
                        }
                    }
                }
                is ClientPublishOp.GroupDelete -> {
                    if (createdGroups.remove(op.id) != null) {
                        for ((devId, dev) in createdDevices) {
                            if (dev.groupId == op.id) {
                                createdDevices[devId] = dev.copy(groupId = null)
                            }
                        }
                    } else {
                        existingGroupUpdates.remove(op.id)
                        deletedExistingGroupIds.add(op.id)
                    }
                }
                is ClientPublishOp.DeviceCreate -> {
                    createdDevices[op.clientId] = Device(
                        id = op.clientId,
                        mac = op.mac,
                        name = op.name,
                        enabled = op.enabled,
                        groupId = op.groupId?.takeIf { it.isNotBlank() },
                    )
                }
                is ClientPublishOp.DeviceUpdate -> {
                    val created = createdDevices[op.id]
                    if (created != null) {
                        createdDevices[op.id] = created.copy(
                            mac = op.mac ?: created.mac,
                            name = op.name ?: created.name,
                            enabled = op.enabled ?: created.enabled,
                            groupId = if (op.updateGroup) op.groupId?.takeIf { it.isNotBlank() } else created.groupId,
                        )
                    } else {
                        val prev = existingDeviceUpdates[op.id]
                        existingDeviceUpdates[op.id] = if (prev == null) {
                            op
                        } else {
                            ClientPublishOp.DeviceUpdate(
                                id = op.id,
                                mac = op.mac ?: prev.mac,
                                name = op.name ?: prev.name,
                                enabled = op.enabled ?: prev.enabled,
                                updateGroup = prev.updateGroup || op.updateGroup,
                                groupId = if (op.updateGroup) op.groupId else prev.groupId,
                            )
                        }
                    }
                }
                is ClientPublishOp.DeviceDelete -> {
                    if (createdDevices.remove(op.id) == null) {
                        existingDeviceUpdates.remove(op.id)
                        deletedExistingDeviceIds.add(op.id)
                    }
                }
                is ClientPublishOp.SettingsUpdate -> settingsUpdates.add(op)
            }
        }

        if (createdGroups.isEmpty() &&
            createdDevices.isEmpty() &&
            deletedExistingGroupIds.isEmpty() &&
            deletedExistingDeviceIds.isEmpty() &&
            existingGroupUpdates.isEmpty() &&
            existingDeviceUpdates.isEmpty() &&
            settingsUpdates.isEmpty()
        ) {
            return false
        }

        val groupIdMap = mutableMapOf<String, String>()
        for ((clientId, g) in createdGroups) {
            val srv = baseGroups.firstOrNull { it.name.equals(g.name, ignoreCase = true) } ?: return false
            if (srv.enabled != g.enabled ||
                srv.description != g.description ||
                srv.startDate?.takeIf { it.isNotBlank() } != g.startDate ||
                srv.stopDate?.takeIf { it.isNotBlank() } != g.stopDate ||
                srv.startTime?.takeIf { it.isNotBlank() } != g.startTime ||
                srv.stopTime?.takeIf { it.isNotBlank() } != g.stopTime ||
                srv.weekdays != g.weekdays
            ) {
                return false
            }
            groupIdMap[clientId] = srv.id
        }

        for ((_, d) in createdDevices) {
            val normMac = Validators.normalizeMac(d.mac) ?: return false
            val normName = Validators.sanitizeEthersName(d.name)
            if (normName.isEmpty()) return false
            val srv = baseDevices.firstOrNull { Validators.normalizeMac(it.mac) == normMac } ?: return false
            val expectedGroupId = d.groupId?.let { groupIdMap[it] ?: it }
            if (srv.enabled != d.enabled ||
                srv.groupId != expectedGroupId ||
                !srv.name.equals(normName, ignoreCase = true)
            ) {
                return false
            }
        }

        if (deletedExistingGroupIds.any { id -> baseGroups.any { it.id == id } }) return false
        if (deletedExistingDeviceIds.any { id -> baseDevices.any { it.id == id } }) return false

        for ((id, upd) in existingGroupUpdates) {
            val srv = baseGroups.firstOrNull { it.id == id } ?: return false
            if (upd.name != null && !srv.name.equals(upd.name.trim(), ignoreCase = true)) return false
            if (upd.description != null && srv.description != upd.description.trim()) return false
            if (upd.enabled != null && srv.enabled != upd.enabled) return false
            if (upd.includeSchedule) {
                if (srv.startDate?.takeIf { it.isNotBlank() } != upd.startDate?.takeIf { it.isNotBlank() } ||
                    srv.stopDate?.takeIf { it.isNotBlank() } != upd.stopDate?.takeIf { it.isNotBlank() } ||
                    srv.startTime?.takeIf { it.isNotBlank() } != upd.startTime?.takeIf { it.isNotBlank() } ||
                    srv.stopTime?.takeIf { it.isNotBlank() } != upd.stopTime?.takeIf { it.isNotBlank() } ||
                    srv.weekdays != (upd.weekdays ?: emptyList<String>())
                ) {
                    return false
                }
            }
        }

        for ((id, upd) in existingDeviceUpdates) {
            val srv = baseDevices.firstOrNull { it.id == id } ?: return false
            if (upd.mac != null) {
                val normMac = Validators.normalizeMac(upd.mac) ?: return false
                if (Validators.normalizeMac(srv.mac) != normMac) return false
            }
            if (upd.name != null) {
                val normName = Validators.sanitizeEthersName(upd.name)
                if (!srv.name.equals(normName, ignoreCase = true)) return false
            }
            if (upd.enabled != null && srv.enabled != upd.enabled) return false
            if (upd.updateGroup) {
                val expectedGid = upd.groupId?.takeIf { it.isNotBlank() }?.let { groupIdMap[it] ?: it }
                if (srv.groupId != expectedGid) return false
            }
        }

        for (op in settingsUpdates) {
            val srv = baseSettings ?: return false
            if (op.baseFirewallTemplate != null && srv.baseFirewallTemplate != op.baseFirewallTemplate) {
                return false
            }
            if (op.allowAllMode != null && srv.allowAllMode != op.allowAllMode) return false
            if (op.includeAllowAllDuration && op.allowAllDuration != null) {
                if (!srv.allowAllMode || srv.allowAllUntil == null) return false
            }
            if (op.includeAllowAllUntil && srv.allowAllUntil != op.allowAllUntil) return false
        }

        return true
    }
}
