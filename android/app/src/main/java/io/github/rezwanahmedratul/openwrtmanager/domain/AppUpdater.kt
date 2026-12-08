package io.github.rezwanahmedratul.openwrtmanager.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.io.File
import java.io.InputStream
import java.security.MessageDigest

/** Semantic version (`major.minor.patch`) used to compare installed builds against `android-v*` tags. */
data class SemVer(
    val major: Int,
    val minor: Int,
    val patch: Int,
) : Comparable<SemVer> {
    override fun compareTo(other: SemVer): Int =
        compareValuesBy(this, other, SemVer::major, SemVer::minor, SemVer::patch)

    override fun toString(): String = "$major.$minor.$patch"

    companion object {
        private val STRICT_PATTERN = Regex("""^(\d+)\.(\d+)\.(\d+)$""")
        private val INSTALLED_PATTERN = Regex("""^v?(\d+)\.(\d+)\.(\d+)(?:-[A-Za-z0-9.]+)?(?:\+[A-Za-z0-9.]+)?$""")

        /** Parses a strict stable `android-v<major>.<minor>.<patch>` GitHub release tag. */
        fun parseReleaseTag(tagName: String): SemVer? {
            if (!tagName.startsWith("android-v")) return null
            val raw = tagName.removePrefix("android-v").trim()
            val match = STRICT_PATTERN.matchEntire(raw) ?: return null
            return SemVer(
                major = match.groupValues[1].toIntOrNull() ?: return null,
                minor = match.groupValues[2].toIntOrNull() ?: return null,
                patch = match.groupValues[3].toIntOrNull() ?: return null,
            )
        }

        /** Parses the installed `BuildConfig.VERSION_NAME`, stripping build suffixes such as `-debug`. */
        fun parseInstalled(versionName: String): SemVer? {
            val match = INSTALLED_PATTERN.matchEntire(versionName.trim()) ?: return null
            return SemVer(
                major = match.groupValues[1].toIntOrNull() ?: return null,
                minor = match.groupValues[2].toIntOrNull() ?: return null,
                patch = match.groupValues[3].toIntOrNull() ?: return null,
            )
        }
    }
}

@Serializable
data class GitHubReleaseAssetDto(
    val name: String,
    @SerialName("browser_download_url") val browserDownloadUrl: String,
    val size: Long = 0L,
    @SerialName("content_type") val contentType: String = "",
)

@Serializable
data class GitHubReleaseDto(
    @SerialName("tag_name") val tagName: String,
    val name: String = "",
    val draft: Boolean = false,
    val prerelease: Boolean = false,
    val assets: List<GitHubReleaseAssetDto> = emptyList(),
)

@Serializable
data class AppUpdateManifestDto(
    val tagName: String,
    val versionName: String = "",
    val apkName: String,
    val apkUrl: String,
    val sha256Url: String,
    val apkSizeBytes: Long = 0L,
)

@Serializable
data class AvailableAppUpdate(
    val tagName: String,
    val versionName: String,
    val apkName: String,
    val apkUrl: String,
    val sha256Url: String,
    val apkSizeBytes: Long,
)

@Serializable
data class CachedAppUpdateCheck(
    val availableUpdate: AvailableAppUpdate? = null,
)

object AppUpdateSelector {
    /**
     * Picks the newest stable `android-v*` release newer than [currentVersionName] that includes
     * both a signed `.apk` asset and its matching `.apk.sha256` checksum asset over HTTPS.
     */
    fun selectLatestUpdate(
        releases: List<GitHubReleaseDto>,
        currentVersionName: String,
    ): AvailableAppUpdate? {
        val currentSemVer = SemVer.parseInstalled(currentVersionName) ?: return null

        var bestVersion: SemVer? = null
        var bestUpdate: AvailableAppUpdate? = null

        for (release in releases) {
            if (release.draft || release.prerelease) continue
            val candidateVer = SemVer.parseReleaseTag(release.tagName) ?: continue
            if (candidateVer <= currentSemVer) continue

            val apkAsset = release.assets.firstOrNull { asset ->
                asset.name.endsWith(".apk", ignoreCase = true) &&
                    !asset.name.endsWith("-unsigned.apk", ignoreCase = true) &&
                    asset.browserDownloadUrl.startsWith("https://")
            } ?: continue

            val shaAsset = release.assets.firstOrNull { asset ->
                asset.name == "${apkAsset.name}.sha256" &&
                    asset.browserDownloadUrl.startsWith("https://")
            } ?: continue

            if (bestVersion == null || candidateVer > bestVersion) {
                bestVersion = candidateVer
                bestUpdate = AvailableAppUpdate(
                    tagName = release.tagName,
                    versionName = candidateVer.toString(),
                    apkName = apkAsset.name,
                    apkUrl = apkAsset.browserDownloadUrl,
                    sha256Url = shaAsset.browserDownloadUrl,
                    apkSizeBytes = apkAsset.size,
                )
            }
        }

        return bestUpdate
    }

    /**
     * Validates a static CDN manifest (`android-latest.json`) and returns an [AvailableAppUpdate]
     * only when it represents a newer signed stable release over HTTPS.
     */
    fun selectFromManifest(
        manifest: AppUpdateManifestDto,
        currentVersionName: String,
    ): AvailableAppUpdate? {
        val currentSemVer = SemVer.parseInstalled(currentVersionName) ?: return null
        val candidateVer = SemVer.parseReleaseTag(manifest.tagName) ?: return null
        if (candidateVer <= currentSemVer) return null
        if (!manifest.apkName.endsWith(".apk", ignoreCase = true) ||
            manifest.apkName.endsWith("-unsigned.apk", ignoreCase = true)
        ) {
            return null
        }
        if (!manifest.apkUrl.startsWith("https://") || !manifest.sha256Url.startsWith("https://")) {
            return null
        }
        return AvailableAppUpdate(
            tagName = manifest.tagName,
            versionName = candidateVer.toString(),
            apkName = manifest.apkName,
            apkUrl = manifest.apkUrl,
            sha256Url = manifest.sha256Url,
            apkSizeBytes = manifest.apkSizeBytes.coerceAtLeast(0L),
        )
    }
}

object Sha256Verifier {
    private val HEX_64 = Regex("""^[0-9a-fA-F]{64}$""")

    /** Extracts the 64-char hex digest from a `sha256sum` line (`<hex>  <filename>` or `<hex>`). */
    fun parseExpectedDigest(sha256Text: String): String? {
        val firstToken = sha256Text.trim().split(Regex("""\s+""")).firstOrNull()?.trim() ?: return null
        if (!HEX_64.matches(firstToken)) return null
        return firstToken.lowercase()
    }

    fun computeSha256(file: File): String =
        file.inputStream().use { computeSha256(it) }

    fun computeSha256(input: InputStream): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(8192)
        while (true) {
            val read = input.read(buffer)
            if (read <= 0) break
            digest.update(buffer, 0, read)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun verifyFile(file: File, expectedSha256Content: String): Boolean {
        if (!file.isFile) return false
        val expected = parseExpectedDigest(expectedSha256Content) ?: return false
        val actual = computeSha256(file)
        return actual == expected
    }
}
