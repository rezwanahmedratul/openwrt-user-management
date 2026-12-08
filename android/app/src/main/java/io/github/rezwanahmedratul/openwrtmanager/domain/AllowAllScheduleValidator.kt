package io.github.rezwanahmedratul.openwrtmanager.domain

import java.time.Instant

enum class Meridiem { AM, PM }

sealed class AllowAllValidation {
    data object Valid : AllowAllValidation()
    data class Invalid(val isCapError: Boolean, val message: String) : AllowAllValidation()
}

object AllowAllScheduleValidator {
    fun to24Hour(hour12: Int, meridiem: Meridiem): Int = when (meridiem) {
        Meridiem.AM -> if (hour12 == 12) 0 else hour12
        Meridiem.PM -> if (hour12 == 12) 12 else hour12 + 12
    }

    fun from24Hour(hour24: Int): Pair<Int, Meridiem> = when {
        hour24 == 0 -> 12 to Meridiem.AM
        hour24 < 12 -> hour24 to Meridiem.AM
        hour24 == 12 -> 12 to Meridiem.PM
        else -> (hour24 - 12) to Meridiem.PM
    }

    fun validateTarget(
        role: AccountRole,
        target: Instant,
        now: Instant = Instant.now(),
    ): AllowAllValidation {
        if (!target.isAfter(now)) {
            return AllowAllValidation.Invalid(false, "Pick a future date and time.")
        }
        val maxDays = Rbac.getAllowAllMaxDays(role)
        if (maxDays != null) {
            val maxAllowed = now.plusSeconds(maxDays.toLong() * 86_400L)
            if (target.isAfter(maxAllowed)) {
                return AllowAllValidation.Invalid(
                    true,
                    "You can only choose up to ${Formatters.dateTime12h(maxAllowed.toString())}.",
                )
            }
        }
        return AllowAllValidation.Valid
    }

    fun checkMaxWinsBlocked(
        role: AccountRole,
        allowAllMode: Boolean,
        allowAllUntil: String?,
        candidateInstant: Instant?,
    ): String? {
        if (role == AccountRole.ADMIN || !allowAllMode) return null
        if (allowAllUntil.isNullOrBlank()) {
            return "Unlimited access is active. Only an Admin can change it."
        }
        if (candidateInstant != null) {
            val liveInstant = runCatching { Instant.parse(allowAllUntil) }.getOrNull()
            if (liveInstant != null && candidateInstant.isBefore(liveInstant)) {
                return "Already paused until ${Formatters.dateTime12h(allowAllUntil)}. Choose a later time or ask an Admin."
            }
        }
        return null
    }

    fun formatDurationLabel(unit: AllowAllDurationUnit, value: Int): String = when (unit) {
        AllowAllDurationUnit.HOURS -> if (value == 1) "hour" else "hours"
        AllowAllDurationUnit.DAYS -> if (value == 1) "day" else "days"
    }

    fun formatStatusText(
        allowAllMode: Boolean,
        allowAllUntil: String?,
        pendingDuration: AllowAllDurationSpec?,
    ): String {
        if (!allowAllMode) return "Off"
        if (pendingDuration != null) {
            val unitLabel = formatDurationLabel(pendingDuration.unit, pendingDuration.value)
            return "Staged · ${pendingDuration.value} $unitLabel from Publish"
        }
        if (!allowAllUntil.isNullOrBlank()) {
            return "On · Until ${Formatters.dateTime12h(allowAllUntil)}"
        }
        return "On · Until turned off"
    }
}
