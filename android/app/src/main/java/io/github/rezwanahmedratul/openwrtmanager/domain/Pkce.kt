package io.github.rezwanahmedratul.openwrtmanager.domain

import kotlinx.serialization.Serializable
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

@Serializable
data class PkceSession(
    val codeVerifier: String,
    val codeChallenge: String,
    val state: String,
    val createdAtMs: Long = System.currentTimeMillis(),
)

object Pkce {
    const val CALLBACK_SCHEME = "openwrtmanager"
    const val CALLBACK_HOST = "auth"
    const val CALLBACK_PATH = "/callback"

    private val secureRandom = SecureRandom()

    fun generate(): PkceSession {
        val verifierBytes = ByteArray(32).also { secureRandom.nextBytes(it) }
        val stateBytes = ByteArray(24).also { secureRandom.nextBytes(it) }
        val verifier = base64Url(verifierBytes)
        val challenge = computeS256Challenge(verifier)
        val state = base64Url(stateBytes)
        return PkceSession(
            codeVerifier = verifier,
            codeChallenge = challenge,
            state = state,
        )
    }

    fun computeS256Challenge(verifier: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(verifier.toByteArray(Charsets.US_ASCII))
        return base64Url(digest)
    }

    fun buildMobileLoginUrl(serverUrl: String, pkce: PkceSession): String {
        val base = serverUrl.trimEnd('/')
        val encodedState = URLEncoder.encode(pkce.state, "UTF-8")
        val encodedChallenge = URLEncoder.encode(pkce.codeChallenge, "UTF-8")
        return "$base/login?mobile=1&state=$encodedState&code_challenge=$encodedChallenge"
    }

    private fun base64Url(bytes: ByteArray): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
}
