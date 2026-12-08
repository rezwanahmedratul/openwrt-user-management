package io.github.rezwanahmedratul.openwrtmanager.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class AppUpdaterTest {

    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun semVer_parsesReleaseTagsAndStripsDebugSuffix() {
        assertEquals(SemVer(1, 2, 3), SemVer.parseReleaseTag("android-v1.2.3"))
        assertNull(SemVer.parseReleaseTag("v1.2.3"))
        assertNull(SemVer.parseReleaseTag("android-v1.2.3-beta.1"))
        assertNull(SemVer.parseReleaseTag("web-v2.0.0"))

        assertEquals(SemVer(1, 0, 0), SemVer.parseInstalled("1.0.0-debug"))
        assertEquals(SemVer(1, 10, 2), SemVer.parseInstalled("1.10.2"))
        assertTrue(SemVer(1, 10, 0) > SemVer(1, 2, 9))
    }

    @Test
    fun selectLatestUpdate_ignoresDraftPrereleaseUnsignedAndMissingSha() {
        val releases = listOf(
            // Draft newer release -> ignore
            GitHubReleaseDto(
                tagName = "android-v2.0.0",
                draft = true,
                assets = signedPair("openwrt-access-v2.0.0.apk"),
            ),
            // Pre-release newer release -> ignore
            GitHubReleaseDto(
                tagName = "android-v1.5.0",
                prerelease = true,
                assets = signedPair("openwrt-access-v1.5.0.apk"),
            ),
            // Non-android tag -> ignore
            GitHubReleaseDto(
                tagName = "v9.0.0",
                assets = signedPair("openwrt-access-v9.0.0.apk"),
            ),
            // Unsigned APK only -> ignore
            GitHubReleaseDto(
                tagName = "android-v1.4.0",
                assets = signedPair("openwrt-access-v1.4.0-unsigned.apk"),
            ),
            // Missing .sha256 -> ignore
            GitHubReleaseDto(
                tagName = "android-v1.3.0",
                assets = listOf(
                    GitHubAssetFactory.apk("openwrt-access-v1.3.0.apk"),
                ),
            ),
            // Valid older release
            GitHubReleaseDto(
                tagName = "android-v1.1.0",
                assets = signedPair("openwrt-access-v1.1.0.apk"),
            ),
            // Valid newest release
            GitHubReleaseDto(
                tagName = "android-v1.2.0",
                assets = signedPair("openwrt-access-v1.2.0.apk"),
            ),
        )

        val selected = AppUpdateSelector.selectLatestUpdate(releases, "1.0.0-debug")
        assertNotNull(selected)
        assertEquals("android-v1.2.0", selected?.tagName)
        assertEquals("1.2.0", selected?.versionName)
        assertEquals("openwrt-access-v1.2.0.apk", selected?.apkName)
        assertEquals("https://github.com/example/openwrt-access-v1.2.0.apk.sha256", selected?.sha256Url)
    }

    @Test
    fun selectLatestUpdate_returnsNullWhenUpToDate() {
        val releases = listOf(
            GitHubReleaseDto(
                tagName = "android-v1.0.0",
                assets = signedPair("openwrt-access-v1.0.0.apk"),
            ),
        )
        assertNull(AppUpdateSelector.selectLatestUpdate(releases, "1.0.0"))
        assertNull(AppUpdateSelector.selectLatestUpdate(releases, "1.0.0-debug"))
    }

    @Test
    fun sha256Verifier_parsesChecksumAndVerifiesFile() {
        val file = tempFolder.newFile("test.apk")
        file.writeText("openwrt-apk-payload", Charsets.UTF_8)
        val expectedHex = Sha256Verifier.computeSha256(file)

        assertTrue(Sha256Verifier.verifyFile(file, "$expectedHex  openwrt-access-v1.2.0.apk\n"))
        assertTrue(Sha256Verifier.verifyFile(file, expectedHex.uppercase()))
        assertFalse(Sha256Verifier.verifyFile(file, "0".repeat(64) + "  openwrt-access-v1.2.0.apk"))
        assertFalse(Sha256Verifier.verifyFile(file, "not-a-checksum"))
    }

    @Test
    fun selectFromManifest_validatesVersionSignedAndHttps() {
        val valid = AppUpdateManifestDto(
            tagName = "android-v1.2.0",
            versionName = "1.2.0",
            apkName = "openwrt-access-v1.2.0.apk",
            apkUrl = "https://github.com/example/openwrt-access-v1.2.0.apk",
            sha256Url = "https://github.com/example/openwrt-access-v1.2.0.apk.sha256",
            apkSizeBytes = 123456L,
        )
        val picked = AppUpdateSelector.selectFromManifest(valid, "1.0.4")
        assertNotNull(picked)
        assertEquals("android-v1.2.0", picked?.tagName)
        assertEquals(123456L, picked?.apkSizeBytes)

        assertNull(AppUpdateSelector.selectFromManifest(valid, "1.2.0"))
        assertNull(AppUpdateSelector.selectFromManifest(valid.copy(apkName = "openwrt-access-v1.2.0-unsigned.apk"), "1.0.4"))
        assertNull(AppUpdateSelector.selectFromManifest(valid.copy(apkUrl = "http://github.com/example/a.apk"), "1.0.4"))
    }

    private fun signedPair(apkName: String): List<GitHubReleaseAssetDto> = listOf(
        GitHubAssetFactory.apk(apkName),
        GitHubReleaseAssetDto(
            name = "$apkName.sha256",
            browserDownloadUrl = "https://github.com/example/$apkName.sha256",
            size = 90L,
        ),
    )

    private object GitHubAssetFactory {
        fun apk(name: String) = GitHubReleaseAssetDto(
            name = name,
            browserDownloadUrl = "https://github.com/example/$name",
            size = 1024L * 1024L,
        )
    }
}
