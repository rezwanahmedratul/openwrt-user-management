package io.github.rezwanahmedratul.openwrtmanager.domain

import androidx.compose.runtime.Immutable
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
enum class AccountRole {
    ADMIN,
    MANAGER,
    MEMBER,
}

@Serializable
enum class AccountStatus {
    ACTIVE,
    DISABLED,
}

@Serializable
enum class PermissionLevel {
    VIEW,
    MANAGE,
}

@Serializable
enum class SyncStatus {
    applied,
    failed,
    rolled_back,
}

@Immutable
@Serializable
data class GroupPermission(
    val id: String = "",
    val accountId: String = "",
    val groupId: String,
    val groupName: String? = null,
    val permission: PermissionLevel,
)

@Immutable
@Serializable
data class Account(
    val id: String,
    val email: String,
    val firebaseUid: String? = null,
    val name: String,
    val avatarUrl: String? = null,
    val role: AccountRole,
    val status: AccountStatus,
    val tokenVersion: Int = 1,
    val createdAt: String = "",
    val updatedAt: String = "",
    val groupPermissions: List<GroupPermission> = emptyList(),
)

@Immutable
@Serializable
data class Group(
    val id: String,
    val name: String,
    val description: String = "",
    val enabled: Boolean = true,
    val startDate: String? = null,
    val stopDate: String? = null,
    val startTime: String? = null,
    val stopTime: String? = null,
    val weekdays: List<String> = emptyList(),
    val createdAt: String = "",
    val updatedAt: String = "",
    val deviceCount: Int = 0,
    val allowedCount: Int = 0,
)

@Immutable
@Serializable
data class Device(
    val id: String,
    val mac: String,
    val name: String,
    val enabled: Boolean,
    val groupId: String? = null,
    val groupName: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Immutable
@Serializable
enum class AllowAllDurationUnit {
    @SerialName("hours")
    HOURS,
    @SerialName("days")
    DAYS,
}

@Immutable
@Serializable
data class AllowAllDurationSpec(
    val unit: AllowAllDurationUnit,
    val value: Int,
)

@Immutable
@Serializable
data class RouterSettings(
    val id: Int = 1,
    val baseFirewallTemplate: String = "",
    val allowAllMode: Boolean = false,
    val allowAllUntil: String? = null,
    val allowAllSetByRole: AccountRole? = null,
    val hasUnpublishedChanges: Boolean = false,
    val updatedAt: String = "",
)

@Immutable
@Serializable
data class AccessControlSettings(
    val allowAllMode: Boolean = false,
    val allowAllUntil: String? = null,
    val allowAllSetByRole: AccountRole? = null,
)

@Immutable
@Serializable
data class DraftStateSummary(
    val hasUnpublishedChanges: Boolean = false,
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    val undoSummary: String? = null,
    val redoSummary: String? = null,
    val undoBlockedReason: String? = null,
    val redoBlockedReason: String? = null,
    val pendingActionCount: Int = 0,
    val latestPublishedVersion: Int = 0,
    val latestPublishedHash: String? = null,
    val routerAppliedVersion: Int? = null,
    val routerOnline: Boolean = false,
    val allowAllMode: Boolean = false,
    val allowAllUntil: String? = null,
    val allowAllSetByRole: AccountRole? = null,
)

@Immutable
@Serializable
data class DraftActionListItem(
    val id: String,
    val seq: Int,
    val actorId: String? = null,
    val actorName: String? = null,
    val actorLabel: String? = null,
    val actionType: String,
    val summary: String,
    val undone: Boolean = false,
    val undoneByAdmin: Boolean = false,
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    val blockedReason: String? = null,
    val createdAt: String = "",
)

@Immutable
@Serializable
data class PublishedConfigMeta(
    val id: String = "",
    val version: Int,
    val hash: String,
    val publishedById: String? = null,
    val publishedByName: String? = null,
    val publishedByLabel: String? = null,
    val restorable: Boolean = false,
    val restoredFromVersion: Int? = null,
    val createdAt: String = "",
)

@Immutable
@Serializable
data class PublishedConfig(
    val id: String = "",
    val version: Int,
    val hash: String,
    val publishedById: String? = null,
    val publishedByName: String? = null,
    val publishedByLabel: String? = null,
    val restorable: Boolean = false,
    val restoredFromVersion: Int? = null,
    val createdAt: String = "",
    val firewallText: String = "",
    val ethersText: String = "",
)

@Immutable
@Serializable
data class RouterHeartbeat(
    val id: String = "",
    val uptime: Long = 0,
    val openwrtVersion: String = "",
    val configVersion: Int = 0,
    val cpuUsage: Double = 0.0,
    val memoryUsage: Double = 0.0,
    val diskFree: Long = 0,
    val wanStatus: String = "unknown",
    val clientCount: Int = 0,
    val lastError: String? = null,
    val createdAt: String = "",
)

@Immutable
@Serializable
data class RouterSyncLog(
    val id: String,
    val version: Int,
    val status: SyncStatus,
    val error: String? = null,
    val createdAt: String = "",
)

@Immutable
@Serializable
data class AuditLog(
    val id: String,
    val actorId: String? = null,
    val actorName: String? = null,
    val actorEmail: String? = null,
    val actorLabel: String? = null,
    val action: String,
    val targetType: String,
    val targetId: String? = null,
    val details: Map<String, JsonElement> = emptyMap(),
    val createdAt: String = "",
)

@Immutable
@Serializable
data class DuplicateFieldStatus(
    val exists: Boolean = false,
    val hidden: Boolean = false,
    val message: String = "",
    val deviceId: String? = null,
    val deviceName: String? = null,
    val groupName: String? = null,
)

@Immutable
@Serializable
data class DuplicateCheckResponse(
    val mac: DuplicateFieldStatus = DuplicateFieldStatus(),
    val name: DuplicateFieldStatus = DuplicateFieldStatus(),
    val existingMacs: Map<String, DuplicateFieldStatus> = emptyMap(),
    val existingNames: Map<String, DuplicateFieldStatus> = emptyMap(),
)

@Immutable
@Serializable
data class BulkImportParsedLine(
    val lineNumber: Int,
    val raw: String,
    val mac: String? = null,
    val name: String = "",
    val status: String,
    val reason: String? = null,
)

@Immutable
@Serializable
data class BulkImportResponse(
    val importedCount: Int = 0,
    val skippedCount: Int = 0,
    val report: List<BulkImportParsedLine> = emptyList(),
    val draftState: DraftStateSummary = DraftStateSummary(),
)

@Immutable
@Serializable
data class ConfigDraftPayload(
    val firewallText: String = "",
    val ethersText: String = "",
    val hash: String = "",
)

@Immutable
@Serializable
data class ConfigPublishedPayload(
    val version: Int,
    val hash: String,
    val firewallText: String = "",
    val ethersText: String = "",
    val createdAt: String = "",
    val publishedByName: String? = null,
    val restorable: Boolean = false,
    val restoredFromVersion: Int? = null,
)

@Immutable
@Serializable
data class ConfigPreviewResponse(
    val draft: ConfigDraftPayload = ConfigDraftPayload(),
    val published: ConfigPublishedPayload? = null,
    val hasChanges: Boolean = false,
    val allowAllMode: Boolean = false,
    val draftState: DraftStateSummary? = null,
)

@Immutable
@Serializable
data class ServerCapabilities(
    val mobilePkceAuth: Boolean = false,
    val slidingRefresh: Boolean = false,
    val splitLogout: Boolean = false,
)

@Immutable
@Serializable
data class AuthConfigResponse(
    val app: String? = null,
    val apiVersion: Int = 0,
    val capabilities: ServerCapabilities? = null,
    val firebaseConfigured: Boolean = false,
    val projectId: String = "",
    val databaseConfigured: Boolean = true,
)

@Immutable
@Serializable
data class AuthSessionResponse(
    val token: String,
    val expiresAt: String? = null,
    val account: Account,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class SessionStatusResponse(
    val authenticated: Boolean = false,
    val account: Account? = null,
    val draftState: DraftStateSummary? = null,
    val firebaseConfigured: Boolean = false,
    val projectId: String = "",
    val databaseConfigured: Boolean = true,
)

@Immutable
@Serializable
data class DashboardStats(
    val totalDevices: Int = 0,
    val allowedDevices: Int = 0,
    val blockedDevices: Int = 0,
    val totalGroups: Int = 0,
    val activeGroups: Int = 0,
    val ungroupedCount: Int = 0,
)

@Immutable
@Serializable
data class DashboardResponse(
    val stats: DashboardStats = DashboardStats(),
    val groups: List<Group> = emptyList(),
    val draftState: DraftStateSummary = DraftStateSummary(),
    val heartbeat: RouterHeartbeat? = null,
    val syncLogs: List<RouterSyncLog> = emptyList(),
    val recentActivity: List<AuditLog> = emptyList(),
)

@Immutable
@Serializable
data class DevicesResponse(
    val devices: List<Device> = emptyList(),
    val groups: List<Group>? = null,
    val draftState: DraftStateSummary = DraftStateSummary(),
)

@Immutable
@Serializable
data class GroupsResponse(
    val groups: List<Group> = emptyList(),
    val draftState: DraftStateSummary = DraftStateSummary(),
)

@Immutable
@Serializable
data class DeviceMutationResponse(
    val device: Device,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class GroupMutationResponse(
    val group: Group,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class OkDraftResponse(
    val ok: Boolean = true,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class DraftActionSummaryRef(
    val summary: String = "",
)

@Immutable
@Serializable
data class UndoRedoResponse(
    val action: DraftActionSummaryRef = DraftActionSummaryRef(),
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class DraftActionsResponse(
    val actions: List<DraftActionListItem> = emptyList(),
    val draftState: DraftStateSummary = DraftStateSummary(),
)

@Immutable
@Serializable
data class PublishResponse(
    val published: PublishedConfig,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class ConfigVersionsResponse(
    val versions: List<PublishedConfigMeta> = emptyList(),
)

@Immutable
@Serializable
data class ConfigVersionDetailResponse(
    val version: PublishedConfig,
)

@Immutable
@Serializable
data class ApplyConfigVersionResponse(
    val published: PublishedConfig,
    val restoredFromVersion: Int,
    val discardedActionCount: Int = 0,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class AdminAccountsResponse(
    val accounts: List<Account> = emptyList(),
    val groups: List<Group> = emptyList(),
)

@Immutable
@Serializable
data class AccountMutationResponse(
    val account: Account,
)

@Immutable
@Serializable
data class AdminSettingsResponse(
    val settings: RouterSettings,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class AccessControlSettingsResponse(
    val accessControl: AccessControlSettings,
    val draftState: DraftStateSummary,
)

@Immutable
@Serializable
data class AdminLogsResponse(
    val items: List<AuditLog> = emptyList(),
    val total: Int = 0,
)

@Immutable
@Serializable
data class AdminRouterResponse(
    val heartbeat: RouterHeartbeat? = null,
    val syncLogs: List<RouterSyncLog> = emptyList(),
    val syncTotal: Int = 0,
    val latestPublished: PublishedConfigMeta? = null,
    val draftState: DraftStateSummary? = null,
)

@Serializable
data class GroupPermissionInput(
    val groupId: String,
    val permission: PermissionLevel,
)

@Serializable
data class ApiErrorBody(
    val error: String? = null,
)

enum class ThemeMode {
    SYSTEM,
    DARK,
    LIGHT,
}
