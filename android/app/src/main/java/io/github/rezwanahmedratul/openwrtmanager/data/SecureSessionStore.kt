package io.github.rezwanahmedratul.openwrtmanager.data

import android.content.Context
import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.integration.android.AndroidKeysetManager
import io.github.rezwanahmedratul.openwrtmanager.domain.PkceSession
import io.github.rezwanahmedratul.openwrtmanager.domain.ThemeMode
import kotlinx.coroutines.flow.first
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val Context.openWrtDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "openwrt_access_prefs"
)

@Serializable
data class StoredCredentials(
    val serverUrl: String,
    val token: String? = null,
    val expiresAtEpochSec: Long? = null,
)

interface SessionStorage {
    suspend fun readCredentials(): StoredCredentials?
    suspend fun writeCredentials(creds: StoredCredentials)
    suspend fun clearTokenKeepingServer(): StoredCredentials?
    suspend fun clearCredentials()
    suspend fun readPendingPkce(): PkceSession?
    suspend fun writePendingPkce(pkce: PkceSession)
    suspend fun clearPendingPkce()
    suspend fun readThemeMode(): ThemeMode
    suspend fun writeThemeMode(mode: ThemeMode)
    suspend fun readSkippedUpdateTag(): String?
    suspend fun writeSkippedUpdateTag(tag: String?)
    suspend fun readLastUpdateCheckEpochMs(): Long
    suspend fun writeLastUpdateCheckEpochMs(epochMs: Long)
}

class SecureSessionStore(context: Context) : SessionStorage {
    private val appContext = context.applicationContext
    private val json = Json { ignoreUnknownKeys = true }

    private val encryptedCredsKey = stringPreferencesKey("encrypted_credentials_v1")
    private val encryptedPendingPkceKey = stringPreferencesKey("encrypted_pending_pkce_v1")
    private val themeModeKey = stringPreferencesKey("theme_mode_v1")
    private val skippedUpdateTagKey = stringPreferencesKey("skipped_update_tag_v1")
    private val lastUpdateCheckEpochMsKey = longPreferencesKey("last_update_check_epoch_ms_v1")

    private val aead: Aead by lazy {
        AeadConfig.register()
        val keysetHandle = AndroidKeysetManager.Builder()
            .withSharedPref(appContext, "openwrt_tink_keyset", "openwrt_tink_prefs")
            .withKeyTemplate(KeyTemplates.get("AES256_GCM"))
            .withMasterKeyUri("android-keystore://openwrt_access_master_key")
            .build()
            .keysetHandle
        keysetHandle.getPrimitive(Aead::class.java)
    }

    override suspend fun readCredentials(): StoredCredentials? =
        readEncrypted(encryptedCredsKey, StoredCredentials.serializer(), CREDENTIALS_AAD)

    override suspend fun writeCredentials(creds: StoredCredentials) =
        writeEncrypted(encryptedCredsKey, StoredCredentials.serializer(), creds, CREDENTIALS_AAD)

    override suspend fun clearTokenKeepingServer(): StoredCredentials? {
        val existing = readCredentials() ?: return null
        val updated = existing.copy(token = null, expiresAtEpochSec = null)
        writeCredentials(updated)
        return updated
    }

    override suspend fun clearCredentials() {
        appContext.openWrtDataStore.edit { prefs ->
            prefs.remove(encryptedCredsKey)
            prefs.remove(encryptedPendingPkceKey)
        }
    }

    override suspend fun readPendingPkce(): PkceSession? =
        readEncrypted(encryptedPendingPkceKey, PkceSession.serializer(), PKCE_AAD)

    override suspend fun writePendingPkce(pkce: PkceSession) =
        writeEncrypted(encryptedPendingPkceKey, PkceSession.serializer(), pkce, PKCE_AAD)

    override suspend fun clearPendingPkce() {
        appContext.openWrtDataStore.edit { prefs ->
            prefs.remove(encryptedPendingPkceKey)
        }
    }

    override suspend fun readThemeMode(): ThemeMode {
        val prefs = appContext.openWrtDataStore.data.first()
        return when (prefs[themeModeKey]) {
            ThemeMode.DARK.name -> ThemeMode.DARK
            ThemeMode.LIGHT.name -> ThemeMode.LIGHT
            else -> ThemeMode.SYSTEM
        }
    }

    override suspend fun writeThemeMode(mode: ThemeMode) {
        appContext.openWrtDataStore.edit { prefs ->
            prefs[themeModeKey] = mode.name
        }
    }

    override suspend fun readSkippedUpdateTag(): String? {
        val prefs = appContext.openWrtDataStore.data.first()
        return prefs[skippedUpdateTagKey]?.takeIf { it.isNotBlank() }
    }

    override suspend fun writeSkippedUpdateTag(tag: String?) {
        appContext.openWrtDataStore.edit { prefs ->
            if (tag.isNullOrBlank()) {
                prefs.remove(skippedUpdateTagKey)
            } else {
                prefs[skippedUpdateTagKey] = tag
            }
        }
    }

    override suspend fun readLastUpdateCheckEpochMs(): Long {
        val prefs = appContext.openWrtDataStore.data.first()
        return prefs[lastUpdateCheckEpochMsKey] ?: 0L
    }

    override suspend fun writeLastUpdateCheckEpochMs(epochMs: Long) {
        appContext.openWrtDataStore.edit { prefs ->
            prefs[lastUpdateCheckEpochMsKey] = epochMs
        }
    }

    private suspend fun <T> readEncrypted(
        key: Preferences.Key<String>,
        serializer: KSerializer<T>,
        aad: ByteArray,
    ): T? {
        val prefs = appContext.openWrtDataStore.data.first()
        val encoded = prefs[key] ?: return null
        return try {
            val cipherBytes = Base64.decode(encoded, Base64.NO_WRAP)
            val plainBytes = aead.decrypt(cipherBytes, aad)
            json.decodeFromString(serializer, plainBytes.toString(Charsets.UTF_8))
        } catch (_: Exception) {
            appContext.openWrtDataStore.edit { it.remove(key) }
            null
        }
    }

    private suspend fun <T> writeEncrypted(
        key: Preferences.Key<String>,
        serializer: KSerializer<T>,
        value: T,
        aad: ByteArray,
    ) {
        val plain = json.encodeToString(serializer, value).toByteArray(Charsets.UTF_8)
        val cipher = aead.encrypt(plain, aad)
        val encoded = Base64.encodeToString(cipher, Base64.NO_WRAP)
        appContext.openWrtDataStore.edit { prefs ->
            prefs[key] = encoded
        }
    }

    companion object {
        private val CREDENTIALS_AAD = "openwrt_access_credentials_v1".toByteArray(Charsets.UTF_8)
        private val PKCE_AAD = "openwrt_access_pending_pkce_v1".toByteArray(Charsets.UTF_8)
    }
}
