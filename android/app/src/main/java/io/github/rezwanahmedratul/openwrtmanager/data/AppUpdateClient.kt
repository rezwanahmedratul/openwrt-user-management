package io.github.rezwanahmedratul.openwrtmanager.data

import android.content.Context
import io.github.rezwanahmedratul.openwrtmanager.BuildConfig
import io.github.rezwanahmedratul.openwrtmanager.domain.AppUpdateManifestDto
import io.github.rezwanahmedratul.openwrtmanager.domain.AppUpdateSelector
import io.github.rezwanahmedratul.openwrtmanager.domain.AvailableAppUpdate
import io.github.rezwanahmedratul.openwrtmanager.domain.GitHubReleaseDto
import io.github.rezwanahmedratul.openwrtmanager.domain.Sha256Verifier
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import okhttp3.Cache
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit

class AppUpdateException(override val message: String) : Exception(message)

sealed class DownloadEvent {
    data class Downloading(val bytesDownloaded: Long, val totalBytes: Long) : DownloadEvent()
    data object Verifying : DownloadEvent()
    data class Ready(val apkFile: File) : DownloadEvent()
}

interface AppUpdateService {
    suspend fun fetchLatestUpdate(
        repoSlug: String,
        currentVersionName: String,
    ): AvailableAppUpdate?

    fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent>
}

class GitHubAppUpdateClient(
    context: Context,
    httpCacheDir: File? = File(context.applicationContext.cacheDir, "github_update_http_cache"),
) : AppUpdateService {

    private val updatesDir = File(context.applicationContext.cacheDir, "app_updates").apply {
        mkdirs()
    }

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val httpClient = OkHttpClient.Builder().apply {
        connectTimeout(15, TimeUnit.SECONDS)
        readTimeout(30, TimeUnit.SECONDS)
        retryOnConnectionFailure(true)
        if (httpCacheDir != null) {
            httpCacheDir.mkdirs()
            cache(Cache(httpCacheDir, GITHUB_HTTP_CACHE_BYTES))
        }
    }.build()

    override suspend fun fetchLatestUpdate(
        repoSlug: String,
        currentVersionName: String,
    ): AvailableAppUpdate? = withContext(Dispatchers.IO) {
        val cleanSlug = repoSlug.trim().trim('/')
        require(cleanSlug.contains('/')) { "Invalid GitHub repository slug: $repoSlug" }

        // Primary: static manifest on GitHub Releases CDN (no api.github.com 60 req/hr rate limit)
        val manifestReq = Request.Builder()
            .url("https://github.com/$cleanSlug/releases/download/android-latest/android-latest.json")
            .header("Accept", "application/json")
            .header("User-Agent", "OpenWrtAccess-Android/${BuildConfig.VERSION_NAME}")
            .build()

        val manifestCall = httpClient.newCall(manifestReq)
        val manifestHandle = currentCoroutineContext()[Job]?.invokeOnCompletion { manifestCall.cancel() }
        val manifestResponse = try {
            manifestCall.execute()
        } catch (e: IOException) {
            throw AppUpdateException("Unable to reach GitHub. Check your connection.")
        } finally {
            manifestHandle?.dispose()
        }

        val shouldFallbackToApi = manifestResponse.use { res ->
            if (res.code == 404) {
                true
            } else if (!res.isSuccessful) {
                if (res.code == 403 || res.code == 429) {
                    throw AppUpdateException("GitHub rate limit reached. Try again later.")
                }
                throw AppUpdateException("Failed to check updates (HTTP ${res.code}).")
            } else {
                val raw = res.body?.string().orEmpty()
                val manifest = try {
                    json.decodeFromString(AppUpdateManifestDto.serializer(), raw)
                } catch (_: Exception) {
                    throw AppUpdateException("Unexpected update manifest from GitHub.")
                }
                return@withContext AppUpdateSelector.selectFromManifest(manifest, currentVersionName)
            }
        }

        if (!shouldFallbackToApi) return@withContext null

        // Fallback for repositories that have not yet published the android-latest manifest
        val req = Request.Builder()
            .url("https://api.github.com/repos/$cleanSlug/releases?per_page=10")
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28")
            .header("User-Agent", "OpenWrtAccess-Android/${BuildConfig.VERSION_NAME}")
            .build()

        val call = httpClient.newCall(req)
        val completionHandle = currentCoroutineContext()[Job]?.invokeOnCompletion { call.cancel() }
        val response = try {
            call.execute()
        } catch (e: IOException) {
            throw AppUpdateException("Unable to reach GitHub. Check your connection.")
        } finally {
            completionHandle?.dispose()
        }

        response.use { res ->
            if (res.code == 403 || res.code == 429) {
                throw AppUpdateException("GitHub API rate limit reached. Try again later.")
            }
            if (!res.isSuccessful) {
                throw AppUpdateException("Failed to check updates (HTTP ${res.code}).")
            }
            val raw = res.body?.string().orEmpty()
            val releases = try {
                json.decodeFromString(ListSerializer(GitHubReleaseDto.serializer()), raw)
            } catch (_: Exception) {
                throw AppUpdateException("Unexpected response from GitHub Releases.")
            }
            AppUpdateSelector.selectLatestUpdate(releases, currentVersionName)
        }
    }

    override fun downloadAndVerify(update: AvailableAppUpdate): Flow<DownloadEvent> = flow {
        if (!update.apkUrl.startsWith("https://") || !update.sha256Url.startsWith("https://")) {
            throw AppUpdateException("Update URLs must use HTTPS.")
        }

        updatesDir.mkdirs()
        val finalFile = File(updatesDir, "${sanitizeFileToken(update.tagName)}.apk")
        val partFile = File(updatesDir, "${sanitizeFileToken(update.tagName)}.apk.part")

        // Remove older cached APKs/partials to reclaim cache space cleanly
        updatesDir.listFiles()?.forEach { file ->
            if (file != finalFile) {
                file.delete()
            }
        }

        val shaText = fetchText(update.sha256Url)
        if (Sha256Verifier.parseExpectedDigest(shaText) == null) {
            throw AppUpdateException("Invalid SHA-256 checksum metadata.")
        }

        // Reuse cached verified APK if it already exists and passes checksum
        if (finalFile.isFile && Sha256Verifier.verifyFile(finalFile, shaText)) {
            emit(DownloadEvent.Ready(finalFile))
            return@flow
        }
        finalFile.delete()

        emit(DownloadEvent.Downloading(0L, update.apkSizeBytes))

        val req = Request.Builder()
            .url(update.apkUrl)
            .header("User-Agent", "OpenWrtAccess-Android/${BuildConfig.VERSION_NAME}")
            .build()

        var activeCall: Call? = null
        val completionHandle = currentCoroutineContext()[Job]?.invokeOnCompletion {
            activeCall?.cancel()
        }

        try {
            val call = httpClient.newCall(req)
            activeCall = call
            val response = try {
                call.execute()
            } catch (e: IOException) {
                currentCoroutineContext().ensureActive()
                throw AppUpdateException("Download failed. Check your connection.")
            }

            response.use { res ->
                if (!res.isSuccessful) {
                    throw AppUpdateException("APK download failed (HTTP ${res.code}).")
                }
                val body = res.body ?: throw AppUpdateException("APK download returned empty body.")
                val totalBytes = body.contentLength().takeIf { it > 0 } ?: update.apkSizeBytes

                FileOutputStream(partFile).use { output ->
                    body.byteStream().use { input ->
                        val buffer = ByteArray(16 * 1024)
                        var downloaded = 0L
                        var lastEmitBytes = 0L
                        while (true) {
                            currentCoroutineContext().ensureActive()
                            val read = input.read(buffer)
                            if (read < 0) break
                            output.write(buffer, 0, read)
                            downloaded += read
                            if (downloaded - lastEmitBytes >= PROGRESS_EMIT_STEP_BYTES ||
                                (totalBytes > 0 && downloaded >= totalBytes)
                            ) {
                                lastEmitBytes = downloaded
                                emit(DownloadEvent.Downloading(downloaded, totalBytes))
                            }
                        }
                    }
                }
            }

            currentCoroutineContext().ensureActive()
            emit(DownloadEvent.Verifying)

            if (!Sha256Verifier.verifyFile(partFile, shaText)) {
                partFile.delete()
                throw AppUpdateException("APK checksum verification failed.")
            }

            if (!partFile.renameTo(finalFile)) {
                partFile.copyTo(finalFile, overwrite = true)
                partFile.delete()
            }

            emit(DownloadEvent.Ready(finalFile))
        } catch (t: Throwable) {
            partFile.delete()
            throw t
        } finally {
            completionHandle?.dispose()
        }
    }.flowOn(Dispatchers.IO)

    private suspend fun fetchText(url: String): String {
        val req = Request.Builder()
            .url(url)
            .header("User-Agent", "OpenWrtAccess-Android/${BuildConfig.VERSION_NAME}")
            .build()
        val call = httpClient.newCall(req)
        val completionHandle = currentCoroutineContext()[Job]?.invokeOnCompletion { call.cancel() }
        val response = try {
            call.execute()
        } catch (_: IOException) {
            currentCoroutineContext().ensureActive()
            throw AppUpdateException("Unable to download checksum file.")
        } finally {
            completionHandle?.dispose()
        }
        return response.use { res ->
            if (!res.isSuccessful) {
                throw AppUpdateException("Checksum download failed (HTTP ${res.code}).")
            }
            res.body?.string().orEmpty()
        }
    }

    private fun sanitizeFileToken(raw: String): String =
        raw.replace(Regex("[^A-Za-z0-9._-]"), "_")

    companion object {
        private const val GITHUB_HTTP_CACHE_BYTES = 2L * 1024 * 1024
        private const val PROGRESS_EMIT_STEP_BYTES = 64L * 1024
    }
}
