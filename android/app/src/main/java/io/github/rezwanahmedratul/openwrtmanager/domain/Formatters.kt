package io.github.rezwanahmedratul.openwrtmanager.domain

import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

object Formatters {
    private val dateTime12hFormatter =
        DateTimeFormatter.ofPattern("MMM d, h:mm a", Locale.US)

    fun dateTime12h(isoString: String?): String {
        if (isoString.isNullOrBlank()) return "—"
        return try {
            val zdt = Instant.parse(isoString).atZone(ZoneId.systemDefault())
            dateTime12hFormatter.format(zdt)
        } catch (_: Exception) {
            isoString
        }
    }

    fun relativeTime(isoString: String?): String {
        if (isoString.isNullOrBlank()) return "—"
        val instant = try {
            Instant.parse(isoString)
        } catch (_: Exception) {
            return isoString
        }
        val seconds = Duration.between(instant, Instant.now()).seconds
        if (seconds < 5) return "just now"
        if (seconds < 60) return "${seconds}s ago"
        val mins = seconds / 60
        if (mins < 60) return "${mins}m ago"
        val hours = mins / 60
        if (hours < 24) return "${hours}h ago"
        val days = hours / 24
        return "${days}d ago"
    }

    fun uptime(seconds: Long): String {
        if (seconds <= 0) return "0m"
        val days = seconds / 86400
        val hours = (seconds % 86400) / 3600
        val mins = (seconds % 3600) / 60
        return buildString {
            if (days > 0) append("${days}d ")
            if (hours > 0 || days > 0) append("${hours}h ")
            append("${mins}m")
        }.trim()
    }

    fun kilobytes(kb: Long): String {
        if (kb <= 0) return "0 KB"
        if (kb < 1024) return "$kb KB"
        val mb = kb / 1024.0
        if (mb < 1024) return String.format(Locale.US, "%.1f MB", mb)
        return String.format(Locale.US, "%.2f GB", mb / 1024.0)
    }

    fun initials(name: String): String {
        return name.trim()
            .split(Regex("\\s+"))
            .filter { it.isNotEmpty() }
            .map { it.first().uppercaseChar() }
            .take(2)
            .joinToString("")
            .ifEmpty { "OP" }
    }

    fun scheduleSummary(group: Group): String? {
        if (!Validators.hasActiveSchedule(group)) return null
        val parts = mutableListOf<String>()
        if (group.weekdays.isNotEmpty()) {
            parts.add(group.weekdays.joinToString(", "))
        }
        if (!group.startTime.isNullOrBlank() || !group.stopTime.isNullOrBlank()) {
            parts.add("${group.startTime ?: "00:00"}–${group.stopTime ?: "23:59"}")
        }
        if (!group.startDate.isNullOrBlank() || !group.stopDate.isNullOrBlank()) {
            parts.add("${group.startDate ?: "…"} to ${group.stopDate ?: "…"}")
        }
        return parts.joinToString(" · ")
    }
}
