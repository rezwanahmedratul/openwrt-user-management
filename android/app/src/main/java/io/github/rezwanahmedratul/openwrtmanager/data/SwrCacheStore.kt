package io.github.rezwanahmedratul.openwrtmanager.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

@Serializable
data class CachedSliceEnvelope<T>(
    val cachedAtMs: Long,
    val data: T,
)

interface CacheStorage {
    suspend fun <T> read(
        key: String,
        serializer: KSerializer<T>,
        freshTtlMs: Long,
        maxStaleMs: Long = SwrCacheStore.TtlMs.MAX_STALE,
    ): SwrCacheStore.ReadResult<T>?

    suspend fun <T> write(
        key: String,
        serializer: KSerializer<T>,
        value: T,
    )

    suspend fun invalidate(vararg keys: String)
    suspend fun clearAll()
}

class SwrCacheStore(
    private val cacheDir: File,
) : CacheStorage {
    constructor(context: Context) : this(File(context.applicationContext.cacheDir, "swr_cache"))

    init {
        cacheDir.mkdirs()
    }
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    object Keys {
        const val SESSION = "session"
        const val DASHBOARD = "dashboard"
        const val DEVICES = "devices"
        const val GROUPS = "groups"
        const val CONFIG_PREVIEW = "config_preview"
        const val CONFIG_VERSIONS = "config_versions"
        const val ROUTER = "router"
        const val SETTINGS = "settings"
        const val ACCESS_CONTROL = "access_control"
        const val ACCOUNTS = "accounts"
        const val APP_UPDATE = "app_update"

        fun configVersion(version: Int): String = "config_version_$version"
    }

    object TtlMs {
        const val SESSION = 7L * 24 * 60 * 60 * 1000
        const val DASHBOARD = 60_000L
        const val ENTITIES = 120_000L
        const val PREVIEW = 60_000L
        const val VERSIONS = 5L * 60_000L
        const val TELEMETRY = 30_000L
        const val MAX_STALE = 24L * 60 * 60 * 1000
    }

    data class ReadResult<T>(
        val data: T,
        val isFresh: Boolean,
    )

    override suspend fun <T> read(
        key: String,
        serializer: KSerializer<T>,
        freshTtlMs: Long,
        maxStaleMs: Long,
    ): ReadResult<T>? = withContext(Dispatchers.IO) {
        val file = sliceFile(key)
        if (!file.exists()) return@withContext null
        try {
            val raw = file.readText(Charsets.UTF_8)
            val envelope = json.decodeFromString(CachedSliceEnvelope.serializer(serializer), raw)
            val age = System.currentTimeMillis() - envelope.cachedAtMs
            if (age < 0 || age > maxStaleMs) {
                file.delete()
                return@withContext null
            }
            ReadResult(data = envelope.data, isFresh = age <= freshTtlMs)
        } catch (_: Exception) {
            file.delete()
            null
        }
    }

    override suspend fun <T> write(
        key: String,
        serializer: KSerializer<T>,
        value: T,
    ) = withContext(Dispatchers.IO) {
        try {
            cacheDir.mkdirs()
            val envelope = CachedSliceEnvelope(
                cachedAtMs = System.currentTimeMillis(),
                data = value,
            )
            val encoded = json.encodeToString(CachedSliceEnvelope.serializer(serializer), envelope)
            val target = sliceFile(key)
            val temp = File(cacheDir, "$key.tmp")
            temp.writeText(encoded, Charsets.UTF_8)
            if (!temp.renameTo(target)) {
                target.writeText(encoded, Charsets.UTF_8)
                temp.delete()
            }
        } catch (_: Exception) {
            // Non-fatal cache write error
        }
    }

    override suspend fun invalidate(vararg keys: String) = withContext(Dispatchers.IO) {
        for (key in keys) {
            sliceFile(key).delete()
        }
    }

    override suspend fun clearAll(): Unit = withContext(Dispatchers.IO) {
        cacheDir.listFiles()?.forEach { it.delete() }
    }

    private fun sliceFile(key: String): File {
        val safeKey = key.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        return File(cacheDir, "$safeKey.json")
    }
}
