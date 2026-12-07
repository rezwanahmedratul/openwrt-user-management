package io.github.rezwanahmedratul.openwrtmanager.data

import io.github.rezwanahmedratul.openwrtmanager.domain.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.Cache
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class ApiException(
    val status: Int,
    override val message: String,
) : Exception(message)

interface OpenWrtApi {
    suspend fun getAuthConfig(serverUrl: String): AuthConfigResponse
    suspend fun exchangeMobileCode(serverUrl: String, code: String, codeVerifier: String): AuthSessionResponse
    suspend fun refreshSession(serverUrl: String, token: String): AuthSessionResponse
    suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse
    suspend fun logoutLocal(serverUrl: String, token: String)
    suspend fun logoutAll(serverUrl: String, token: String)
    suspend fun getDashboard(serverUrl: String, token: String): DashboardResponse
    suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse
    suspend fun checkDuplicate(serverUrl: String, token: String, mac: String?, name: String?, excludeId: String?): DuplicateCheckResponse
    suspend fun createDevice(serverUrl: String, token: String, mac: String, name: String, enabled: Boolean, groupId: String?): DeviceMutationResponse
    suspend fun updateDevice(
        serverUrl: String,
        token: String,
        id: String,
        mac: String? = null,
        name: String? = null,
        enabled: Boolean? = null,
        updateGroup: Boolean = false,
        groupId: String? = null,
    ): DeviceMutationResponse
    suspend fun deleteDevice(serverUrl: String, token: String, id: String): OkDraftResponse
    suspend fun bulkImportDevices(serverUrl: String, token: String, text: String, groupId: String?, enabled: Boolean, dryRun: Boolean): BulkImportResponse
    suspend fun createGroup(
        serverUrl: String,
        token: String,
        name: String,
        description: String,
        enabled: Boolean,
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
        weekdays: List<String>,
    ): GroupMutationResponse
    suspend fun updateGroup(
        serverUrl: String,
        token: String,
        id: String,
        name: String? = null,
        description: String? = null,
        enabled: Boolean? = null,
        includeSchedule: Boolean = false,
        startDate: String? = null,
        stopDate: String? = null,
        startTime: String? = null,
        stopTime: String? = null,
        weekdays: List<String>? = null,
    ): GroupMutationResponse
    suspend fun deleteGroup(serverUrl: String, token: String, id: String): OkDraftResponse
    suspend fun getDraftActions(serverUrl: String, token: String): DraftActionsResponse
    suspend fun undoDraft(serverUrl: String, token: String): UndoRedoResponse
    suspend fun redoDraft(serverUrl: String, token: String): UndoRedoResponse
    suspend fun publishDraft(serverUrl: String, token: String): PublishResponse
    suspend fun getConfigPreview(serverUrl: String, token: String): ConfigPreviewResponse
    suspend fun getConfigVersions(serverUrl: String, token: String): ConfigVersionsResponse
    suspend fun getConfigVersion(serverUrl: String, token: String, version: Int): ConfigVersionDetailResponse
    suspend fun applyConfigVersion(serverUrl: String, token: String, version: Int): ApplyConfigVersionResponse
    suspend fun getAdminRouter(serverUrl: String, token: String, limit: Int = 20, offset: Int = 0): AdminRouterResponse
    suspend fun simulateRouterSync(serverUrl: String, token: String, limit: Int = 20): AdminRouterResponse
    suspend fun getAdminLogs(serverUrl: String, token: String, limit: Int = 20, offset: Int = 0, targetType: String? = null, search: String? = null): AdminLogsResponse
    suspend fun getAdminAccounts(serverUrl: String, token: String): AdminAccountsResponse
    suspend fun inviteAccount(serverUrl: String, token: String, email: String, name: String?, role: AccountRole, permissions: List<GroupPermissionInput>): AccountMutationResponse
    suspend fun updateAccount(serverUrl: String, token: String, id: String, name: String? = null, role: AccountRole? = null, status: AccountStatus? = null, permissions: List<GroupPermissionInput>? = null): AccountMutationResponse
    suspend fun deleteAccount(serverUrl: String, token: String, id: String)
    suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse
    suspend fun updateAdminSettings(serverUrl: String, token: String, baseFirewallTemplate: String? = null, allowAllMode: Boolean? = null): AdminSettingsResponse
}

class ApiClient(cacheDir: File? = null) : OpenWrtApi {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        explicitNulls = true
        coerceInputValues = true
    }

    private val httpClient = OkHttpClient.Builder().apply {
        connectTimeout(12, TimeUnit.SECONDS)
        readTimeout(20, TimeUnit.SECONDS)
        writeTimeout(20, TimeUnit.SECONDS)
        retryOnConnectionFailure(true)
        if (cacheDir != null) {
            cacheDir.mkdirs()
            cache(Cache(cacheDir, HTTP_CACHE_SIZE_BYTES))
        }
    }.build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    override suspend fun getAuthConfig(serverUrl: String): AuthConfigResponse =
        request(
            serverUrl = serverUrl,
            token = null,
            method = "GET",
            path = "/api/auth/config",
            deserializer = AuthConfigResponse.serializer(),
        )

    override suspend fun exchangeMobileCode(
        serverUrl: String,
        code: String,
        codeVerifier: String,
    ): AuthSessionResponse =
        request(
            serverUrl = serverUrl,
            token = null,
            method = "POST",
            path = "/api/auth/mobile-exchange",
            body = buildJsonObject {
                put("code", code)
                put("codeVerifier", codeVerifier)
            },
            deserializer = AuthSessionResponse.serializer(),
        )

    override suspend fun refreshSession(serverUrl: String, token: String): AuthSessionResponse =
        request(
            serverUrl = serverUrl,
            token = token,
            method = "POST",
            path = "/api/auth/refresh",
            body = buildJsonObject {},
            deserializer = AuthSessionResponse.serializer(),
        )

    override suspend fun getSessionStatus(serverUrl: String, token: String): SessionStatusResponse =
        request(
            serverUrl = serverUrl,
            token = token,
            method = "GET",
            path = "/api/auth/session-status",
            deserializer = SessionStatusResponse.serializer(),
        )

    override suspend fun logoutLocal(serverUrl: String, token: String) {
        requestUnit(serverUrl, token, "POST", "/api/auth/logout")
    }

    override suspend fun logoutAll(serverUrl: String, token: String) {
        requestUnit(serverUrl, token, "POST", "/api/auth/logout-all")
    }

    override suspend fun getDashboard(serverUrl: String, token: String): DashboardResponse =
        request(serverUrl, token, "GET", "/api/dashboard", deserializer = DashboardResponse.serializer())

    override suspend fun getDevicesWithGroups(serverUrl: String, token: String): DevicesResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/devices?includeGroups=1",
            deserializer = DevicesResponse.serializer(),
        )

    override suspend fun checkDuplicate(
        serverUrl: String,
        token: String,
        mac: String?,
        name: String?,
        excludeId: String?,
    ): DuplicateCheckResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/devices/check-duplicate",
            body = buildJsonObject {
                if (!mac.isNullOrBlank()) put("mac", mac)
                if (!name.isNullOrBlank()) put("name", name)
                if (!excludeId.isNullOrBlank()) put("excludeId", excludeId)
            },
            deserializer = DuplicateCheckResponse.serializer(),
        )

    override suspend fun createDevice(
        serverUrl: String,
        token: String,
        mac: String,
        name: String,
        enabled: Boolean,
        groupId: String?,
    ): DeviceMutationResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/devices",
            body = buildJsonObject {
                put("mac", mac)
                put("name", name)
                put("enabled", enabled)
                if (groupId != null) put("groupId", groupId) else put("groupId", JsonNull)
            },
            deserializer = DeviceMutationResponse.serializer(),
        )

    override suspend fun updateDevice(
        serverUrl: String,
        token: String,
        id: String,
        mac: String?,
        name: String?,
        enabled: Boolean?,
        updateGroup: Boolean,
        groupId: String?,
    ): DeviceMutationResponse =
        request(
            serverUrl,
            token,
            "PATCH",
            "/api/devices/${encodeSegment(id)}",
            body = buildJsonObject {
                if (mac != null) put("mac", mac)
                if (name != null) put("name", name)
                if (enabled != null) put("enabled", enabled)
                if (updateGroup) {
                    if (groupId != null) put("groupId", groupId) else put("groupId", JsonNull)
                }
            },
            deserializer = DeviceMutationResponse.serializer(),
        )

    override suspend fun deleteDevice(serverUrl: String, token: String, id: String): OkDraftResponse =
        request(
            serverUrl,
            token,
            "DELETE",
            "/api/devices/${encodeSegment(id)}",
            deserializer = OkDraftResponse.serializer(),
        )

    override suspend fun bulkImportDevices(
        serverUrl: String,
        token: String,
        text: String,
        groupId: String?,
        enabled: Boolean,
        dryRun: Boolean,
    ): BulkImportResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/devices/bulk-import",
            body = buildJsonObject {
                put("text", text)
                if (groupId != null) put("groupId", groupId) else put("groupId", JsonNull)
                put("enabled", enabled)
                put("dryRun", dryRun)
            },
            deserializer = BulkImportResponse.serializer(),
        )

    override suspend fun createGroup(
        serverUrl: String,
        token: String,
        name: String,
        description: String,
        enabled: Boolean,
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
        weekdays: List<String>,
    ): GroupMutationResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/groups",
            body = buildGroupPayload(name, description, enabled, startDate, stopDate, startTime, stopTime, weekdays),
            deserializer = GroupMutationResponse.serializer(),
        )

    override suspend fun updateGroup(
        serverUrl: String,
        token: String,
        id: String,
        name: String?,
        description: String?,
        enabled: Boolean?,
        includeSchedule: Boolean,
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
        weekdays: List<String>?,
    ): GroupMutationResponse =
        request(
            serverUrl,
            token,
            "PATCH",
            "/api/groups/${encodeSegment(id)}",
            body = buildJsonObject {
                if (name != null) put("name", name)
                if (description != null) put("description", description)
                if (enabled != null) put("enabled", enabled)
                if (includeSchedule) {
                    putNullableString("startDate", startDate)
                    putNullableString("stopDate", stopDate)
                    putNullableString("startTime", startTime)
                    putNullableString("stopTime", stopTime)
                    put("weekdays", JsonArray((weekdays ?: emptyList()).map { JsonPrimitive(it) }))
                }
            },
            deserializer = GroupMutationResponse.serializer(),
        )

    override suspend fun deleteGroup(serverUrl: String, token: String, id: String): OkDraftResponse =
        request(
            serverUrl,
            token,
            "DELETE",
            "/api/groups/${encodeSegment(id)}",
            deserializer = OkDraftResponse.serializer(),
        )

    override suspend fun getDraftActions(serverUrl: String, token: String): DraftActionsResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/config/draft-actions",
            deserializer = DraftActionsResponse.serializer(),
        )

    override suspend fun undoDraft(serverUrl: String, token: String): UndoRedoResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/config/undo",
            body = buildJsonObject {},
            deserializer = UndoRedoResponse.serializer(),
        )

    override suspend fun redoDraft(serverUrl: String, token: String): UndoRedoResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/config/redo",
            body = buildJsonObject {},
            deserializer = UndoRedoResponse.serializer(),
        )

    override suspend fun publishDraft(serverUrl: String, token: String): PublishResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/config/publish",
            body = buildJsonObject {},
            deserializer = PublishResponse.serializer(),
        )

    override suspend fun getConfigPreview(serverUrl: String, token: String): ConfigPreviewResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/config/preview",
            deserializer = ConfigPreviewResponse.serializer(),
        )

    override suspend fun getConfigVersions(serverUrl: String, token: String): ConfigVersionsResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/config/versions",
            deserializer = ConfigVersionsResponse.serializer(),
        )

    override suspend fun getConfigVersion(serverUrl: String, token: String, version: Int): ConfigVersionDetailResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/config/versions/$version",
            deserializer = ConfigVersionDetailResponse.serializer(),
        )

    override suspend fun applyConfigVersion(serverUrl: String, token: String, version: Int): ApplyConfigVersionResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/config/versions/$version/apply",
            body = buildJsonObject {},
            deserializer = ApplyConfigVersionResponse.serializer(),
        )

    override suspend fun getAdminRouter(serverUrl: String, token: String, limit: Int, offset: Int): AdminRouterResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/admin/router?limit=$limit&offset=$offset",
            deserializer = AdminRouterResponse.serializer(),
        )

    override suspend fun simulateRouterSync(serverUrl: String, token: String, limit: Int): AdminRouterResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/admin/router/simulate-sync?limit=$limit",
            body = buildJsonObject {},
            deserializer = AdminRouterResponse.serializer(),
        )

    override suspend fun getAdminLogs(
        serverUrl: String,
        token: String,
        limit: Int,
        offset: Int,
        targetType: String?,
        search: String?,
    ): AdminLogsResponse {
        val params = mutableListOf("limit=$limit", "offset=$offset")
        if (!targetType.isNullOrBlank() && targetType != "ALL") {
            params.add("targetType=${encodeSegment(targetType)}")
        }
        if (!search.isNullOrBlank()) {
            params.add("search=${encodeSegment(search)}")
        }
        return request(
            serverUrl,
            token,
            "GET",
            "/api/admin/logs?${params.joinToString("&")}",
            deserializer = AdminLogsResponse.serializer(),
        )
    }

    override suspend fun getAdminAccounts(serverUrl: String, token: String): AdminAccountsResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/admin/accounts",
            deserializer = AdminAccountsResponse.serializer(),
        )

    override suspend fun inviteAccount(
        serverUrl: String,
        token: String,
        email: String,
        name: String?,
        role: AccountRole,
        permissions: List<GroupPermissionInput>,
    ): AccountMutationResponse =
        request(
            serverUrl,
            token,
            "POST",
            "/api/admin/accounts",
            body = buildJsonObject {
                put("email", email)
                if (!name.isNullOrBlank()) put("name", name)
                put("role", role.name)
                put("permissions", buildPermissionsArray(permissions))
            },
            deserializer = AccountMutationResponse.serializer(),
        )

    override suspend fun updateAccount(
        serverUrl: String,
        token: String,
        id: String,
        name: String?,
        role: AccountRole?,
        status: AccountStatus?,
        permissions: List<GroupPermissionInput>?,
    ): AccountMutationResponse =
        request(
            serverUrl,
            token,
            "PATCH",
            "/api/admin/accounts/${encodeSegment(id)}",
            body = buildJsonObject {
                if (name != null) put("name", name)
                if (role != null) put("role", role.name)
                if (status != null) put("status", status.name)
                if (permissions != null) put("permissions", buildPermissionsArray(permissions))
            },
            deserializer = AccountMutationResponse.serializer(),
        )

    override suspend fun deleteAccount(serverUrl: String, token: String, id: String) {
        requestUnit(serverUrl, token, "DELETE", "/api/admin/accounts/${encodeSegment(id)}")
    }

    override suspend fun getAdminSettings(serverUrl: String, token: String): AdminSettingsResponse =
        request(
            serverUrl,
            token,
            "GET",
            "/api/admin/settings",
            deserializer = AdminSettingsResponse.serializer(),
        )

    override suspend fun updateAdminSettings(
        serverUrl: String,
        token: String,
        baseFirewallTemplate: String?,
        allowAllMode: Boolean?,
    ): AdminSettingsResponse =
        request(
            serverUrl,
            token,
            "PATCH",
            "/api/admin/settings",
            body = buildJsonObject {
                if (baseFirewallTemplate != null) put("baseFirewallTemplate", baseFirewallTemplate)
                if (allowAllMode != null) put("allowAllMode", allowAllMode)
            },
            deserializer = AdminSettingsResponse.serializer(),
        )

    private fun buildGroupPayload(
        name: String,
        description: String,
        enabled: Boolean,
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
        weekdays: List<String>,
    ): JsonObject = buildJsonObject {
        put("name", name)
        put("description", description)
        put("enabled", enabled)
        putNullableString("startDate", startDate)
        putNullableString("stopDate", stopDate)
        putNullableString("startTime", startTime)
        putNullableString("stopTime", stopTime)
        put("weekdays", JsonArray(weekdays.map { JsonPrimitive(it) }))
    }

    private fun buildPermissionsArray(permissions: List<GroupPermissionInput>): JsonArray =
        buildJsonArray {
            permissions.forEach { perm ->
                add(
                    buildJsonObject {
                        put("groupId", perm.groupId)
                        put("permission", perm.permission.name)
                    }
                )
            }
        }

    private fun kotlinx.serialization.json.JsonObjectBuilder.putNullableString(
        key: String,
        value: String?,
    ) {
        val clean = value?.trim().orEmpty().ifEmpty { null }
        if (clean != null) put(key, clean) else put(key, JsonNull)
    }

    private suspend fun requestUnit(
        serverUrl: String,
        token: String?,
        method: String,
        path: String,
        body: JsonObject? = null,
    ) = withContext(Dispatchers.IO) {
        executeRaw(serverUrl, token, method, path, body)
        Unit
    }

    private suspend fun <T> request(
        serverUrl: String,
        token: String?,
        method: String,
        path: String,
        body: JsonObject? = null,
        deserializer: DeserializationStrategy<T>,
    ): T = withContext(Dispatchers.IO) {
        val text = executeRaw(serverUrl, token, method, path, body)
        if (text.trimStart().startsWith("<")) {
            throw ApiException(
                502,
                "Server returned HTML instead of JSON. Use the base Vercel URL (e.g. https://your-app.vercel.app) and ensure Vercel Deployment Protection is disabled.",
            )
        }
        try {
            json.decodeFromString(deserializer, text)
        } catch (e: Exception) {
            throw ApiException(502, "Unexpected response from server.")
        }
    }

    private fun executeRaw(
        serverUrl: String,
        token: String?,
        method: String,
        path: String,
        body: JsonObject?,
    ): String {
        val url = "${serverUrl.trimEnd('/')}$path"
        val reqBuilder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .header("X-Requested-With", "OpenWrtAccessManager")

        if (!token.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer $token")
        }

        val requestBody = when {
            body != null -> body.toString().toRequestBody(jsonMediaType)
            method == "POST" || method == "PATCH" || method == "PUT" ->
                "{}".toRequestBody(jsonMediaType)
            else -> null
        }

        reqBuilder.method(method, requestBody)

        val response = try {
            httpClient.newCall(reqBuilder.build()).execute()
        } catch (e: IOException) {
            throw ApiException(0, "Unable to reach server. Check your connection.")
        }

        response.use { res ->
            val rawText = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val parsedErr = try {
                    json.decodeFromString(ApiErrorBody.serializer(), rawText).error
                } catch (_: Exception) {
                    null
                }
                throw ApiException(
                    status = res.code,
                    message = parsedErr?.takeIf { it.isNotBlank() }
                        ?: "Request failed (${res.code})",
                )
            }
            return rawText
        }
    }

    private fun encodeSegment(value: String): String =
        URLEncoder.encode(value, "UTF-8").replace("+", "%20")

    companion object {
        private const val HTTP_CACHE_SIZE_BYTES = 5L * 1024 * 1024
    }
}
