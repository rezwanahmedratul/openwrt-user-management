package io.github.rezwanahmedratul.openwrtmanager.domain

import java.net.URI
import java.time.LocalDate

object Validators {
    val ALL_WEEKDAYS = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")

    private val MAC_HEX_ONLY_RE = Regex("^[0-9A-Fa-f]{12}$")
    private val MAC_SEP_RE = Regex("^([0-9A-Fa-f]{2}[:\\-]){5}[0-9A-Fa-f]{2}$")
    private val DATE_RE = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val TIME_RE = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")
    private val LOCAL_DEV_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")
    private val WEB_UI_ROUTE_SUFFIXES = setOf(
        "/login",
        "/devices",
        "/preview",
        "/router",
        "/logs",
        "/settings",
        "/profile",
    )

    fun normalizeMac(input: String): String? {
        val trimmed = input.trim()
        if (trimmed.isEmpty()) return null
        if (MAC_SEP_RE.matches(trimmed)) {
            return trimmed.replace('-', ':').uppercase()
        }
        if (MAC_HEX_ONLY_RE.matches(trimmed)) {
            return trimmed.uppercase().chunked(2).joinToString(":")
        }
        return null
    }

    fun macToOctets(mac: String?): List<String> {
        if (mac.isNullOrBlank()) return List(6) { "" }
        val normalized = normalizeMac(mac)
        if (normalized != null) return normalized.split(":")
        val hex = mac.replace(Regex("[^0-9A-Fa-f]"), "").uppercase().take(12)
        return List(6) { idx ->
            val start = idx * 2
            if (start >= hex.length) "" else hex.substring(start, minOf(start + 2, hex.length))
        }
    }

    fun sanitizeEthersName(input: String): String {
        val trimmed = input.trim()
        if (trimmed.isEmpty()) return ""
        return trimmed
            .replace(Regex("\\s+"), "_")
            .replace(Regex("[^A-Za-z0-9_-]"), "")
            .replace(Regex("_+"), "_")
            .replace(Regex("^[_-]+|[_-]+$"), "")
            .take(64)
    }

    data class SmartPasteResult(
        val mac: String?,
        val octets: List<String>,
        val name: String?,
    )

    fun parseSmartPaste(input: String): SmartPasteResult {
        val firstLine = input
            .split(Regex("\\r?\\n"))
            .map { it.trim() }
            .firstOrNull { it.isNotEmpty() && !it.startsWith("#") }
            ?: return SmartPasteResult(null, List(6) { "" }, null)

        val directMac = normalizeMac(firstLine)
        if (directMac != null) {
            return SmartPasteResult(directMac, directMac.split(":"), null)
        }

        val tokens = firstLine.split(Regex("[\\s,]+")).filter { it.isNotEmpty() }
        for (i in tokens.indices) {
            val candidateMac = normalizeMac(tokens[i])
            if (candidateMac != null) {
                val remaining = tokens.filterIndexed { idx, _ -> idx != i }.joinToString(" ")
                val sanitized = sanitizeEthersName(remaining).ifEmpty { null }
                return SmartPasteResult(candidateMac, candidateMac.split(":"), sanitized)
            }
        }
        return SmartPasteResult(null, List(6) { "" }, null)
    }

    data class ParsedBulkRow(
        val lineNumber: Int,
        val raw: String,
        val mac: String?,
        val name: String,
        val error: String?,
        val duplicateInBatch: Boolean,
    )

    fun parseBulkImportLines(text: String): List<ParsedBulkRow> {
        val lines = text.split(Regex("\\r?\\n"))
        val seenMacs = HashSet<String>()
        val seenNames = HashSet<String>()
        val results = mutableListOf<ParsedBulkRow>()

        lines.forEachIndexed { index, rawLine ->
            val trimmed = rawLine.trim()
            if (trimmed.isEmpty() || trimmed.startsWith("#")) return@forEachIndexed

            val lineNumber = index + 1
            val parsed = parseSmartPaste(trimmed)
            if (parsed.mac == null) {
                results.add(
                    ParsedBulkRow(
                        lineNumber = lineNumber,
                        raw = trimmed,
                        mac = null,
                        name = "",
                        error = "Invalid or missing MAC address",
                        duplicateInBatch = false,
                    )
                )
                return@forEachIndexed
            }
            if (parsed.name.isNullOrEmpty()) {
                results.add(
                    ParsedBulkRow(
                        lineNumber = lineNumber,
                        raw = trimmed,
                        mac = parsed.mac,
                        name = "",
                        error = "Missing valid device name",
                        duplicateInBatch = false,
                    )
                )
                return@forEachIndexed
            }
            val nameKey = parsed.name.lowercase()
            if (!seenMacs.add(parsed.mac)) {
                results.add(
                    ParsedBulkRow(
                        lineNumber = lineNumber,
                        raw = trimmed,
                        mac = parsed.mac,
                        name = parsed.name,
                        error = "Duplicate MAC address in batch",
                        duplicateInBatch = true,
                    )
                )
                return@forEachIndexed
            }
            if (!seenNames.add(nameKey)) {
                results.add(
                    ParsedBulkRow(
                        lineNumber = lineNumber,
                        raw = trimmed,
                        mac = parsed.mac,
                        name = parsed.name,
                        error = "Duplicate device name in batch",
                        duplicateInBatch = true,
                    )
                )
                return@forEachIndexed
            }
            results.add(
                ParsedBulkRow(
                    lineNumber = lineNumber,
                    raw = trimmed,
                    mac = parsed.mac,
                    name = parsed.name,
                    error = null,
                    duplicateInBatch = false,
                )
            )
        }
        return results
    }

    fun isValidCalendarDate(dateStr: String): Boolean {
        if (!DATE_RE.matches(dateStr)) return false
        return try {
            LocalDate.parse(dateStr)
            true
        } catch (_: Exception) {
            false
        }
    }

    data class ScheduleValidation(
        val valid: Boolean,
        val error: String? = null,
    )

    fun validateGroupSchedule(
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
    ): ScheduleValidation {
        val sd = startDate?.trim().orEmpty().ifEmpty { null }
        val ed = stopDate?.trim().orEmpty().ifEmpty { null }
        val st = startTime?.trim().orEmpty().ifEmpty { null }
        val et = stopTime?.trim().orEmpty().ifEmpty { null }

        if (sd != null && !isValidCalendarDate(sd)) {
            return ScheduleValidation(false, "Start date must be YYYY-MM-DD")
        }
        if (ed != null && !isValidCalendarDate(ed)) {
            return ScheduleValidation(false, "Stop date must be YYYY-MM-DD")
        }
        if (sd != null && ed != null && sd > ed) {
            return ScheduleValidation(false, "Start date cannot be after stop date")
        }
        if (st != null && !TIME_RE.matches(st)) {
            return ScheduleValidation(false, "Start time must be HH:MM (24-hour)")
        }
        if (et != null && !TIME_RE.matches(et)) {
            return ScheduleValidation(false, "Stop time must be HH:MM (24-hour)")
        }
        return ScheduleValidation(true)
    }

    fun hasActiveSchedule(group: Group): Boolean {
        return !group.startDate.isNullOrBlank() ||
            !group.stopDate.isNullOrBlank() ||
            !group.startTime.isNullOrBlank() ||
            !group.stopTime.isNullOrBlank() ||
            group.weekdays.isNotEmpty()
    }

    /**
     * Normalizes a Server Instance URL (strips trailing slash, defaults to https:// when scheme omitted).
     * Rejects cleartext http:// except for localhost/127.0.0.1/10.0.2.2 when [allowLocalHttp] is true.
     */
    fun normalizeServerUrl(raw: String, allowLocalHttp: Boolean): Result<String> {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) {
            return Result.failure(IllegalArgumentException("Enter your Server Instance URL"))
        }
        val withScheme = if (trimmed.contains("://")) trimmed else "https://$trimmed"
        val uri = try {
            URI(withScheme)
        } catch (_: Exception) {
            return Result.failure(IllegalArgumentException("Invalid URL format"))
        }
        val scheme = uri.scheme?.lowercase().orEmpty()
        val host = uri.host?.lowercase().orEmpty()
        if (host.isEmpty()) {
            return Result.failure(IllegalArgumentException("Enter a valid hostname (e.g. panel.vercel.app)"))
        }
        if (scheme == "http") {
            if (!allowLocalHttp || host !in LOCAL_DEV_HOSTS) {
                return Result.failure(
                    IllegalArgumentException("HTTPS is required for Server Instance URLs")
                )
            }
        } else if (scheme != "https") {
            return Result.failure(IllegalArgumentException("Only HTTPS URLs are supported"))
        }

        val portPart = if (uri.port != -1 &&
            !(scheme == "https" && uri.port == 443) &&
            !(scheme == "http" && uri.port == 80)
        ) {
            ":${uri.port}"
        } else {
            ""
        }
        val rawPath = (uri.rawPath ?: "").trimEnd('/')
        val cleanPath = if (rawPath.lowercase() in WEB_UI_ROUTE_SUFFIXES) "" else rawPath
        return Result.success("$scheme://$host$portPart$cleanPath")
    }

    private val EMAIL_REGEX = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")

    fun isValidEmail(email: String): Boolean = EMAIL_REGEX.matches(email.trim())
}
