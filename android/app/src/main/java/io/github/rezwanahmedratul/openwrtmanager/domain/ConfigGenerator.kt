package io.github.rezwanahmedratul.openwrtmanager.domain

import java.security.MessageDigest
import java.text.Collator
import java.util.Locale

object ConfigGenerator {
    private val ethersNameCollator: Collator = Collator.getInstance(Locale.ENGLISH).apply {
        strength = Collator.SECONDARY
    }

    private fun escapeUciSingleQuoted(value: String): String =
        value.replace("'", "").replace(Regex("[\\r\\n]"), " ").trim()

    fun generateEthers(devices: List<Device>): String {
        if (devices.isEmpty()) return ""
        val sorted = devices.sortedWith { a, b ->
            val byName = ethersNameCollator.compare(a.name, b.name)
            if (byName != 0) byName else a.mac.compareTo(b.mac)
        }
        return sorted.joinToString("\n", postfix = "\n") { "${it.mac} ${it.name}" }
    }

    fun generateFirewall(
        baseFirewallTemplate: String,
        groups: List<Group>,
        devices: List<Device>,
        allowAllMode: Boolean,
    ): String {
        val blocks = mutableListOf<String>()
        val trimmedBase = baseFirewallTemplate.trimEnd()
        if (trimmedBase.isNotEmpty()) {
            blocks.add(trimmedBase)
        }

        val sortedGroups = groups.sortedBy { it.name.lowercase() }
        for (group in sortedGroups) {
            if (!group.enabled) continue
            val allowedMacs = devices
                .filter { it.groupId == group.id && it.enabled }
                .map { it.mac }
                .sorted()
            if (allowedMacs.isEmpty()) continue

            val lines = mutableListOf(
                "config rule",
                "\toption name '${escapeUciSingleQuoted(group.name)}'",
                "\toption src 'lan'",
                "\toption dest 'wan'",
                "\toption target 'ACCEPT'",
                "\toption enabled '1'",
                "\tlist proto 'all'",
            )
            if (Validators.hasActiveSchedule(group)) {
                group.startDate?.let { lines.add("\toption start_date '${escapeUciSingleQuoted(it)}'") }
                group.stopDate?.let { lines.add("\toption stop_date '${escapeUciSingleQuoted(it)}'") }
                group.startTime?.let { lines.add("\toption start_time '${escapeUciSingleQuoted(it)}'") }
                group.stopTime?.let { lines.add("\toption stop_time '${escapeUciSingleQuoted(it)}'") }
                if (group.weekdays.isNotEmpty()) {
                    lines.add("\toption weekdays '${group.weekdays.joinToString(" ")}'")
                }
                lines.add("\toption utc_time '0'")
            }
            for (mac in allowedMacs) {
                lines.add("\tlist src_mac '$mac'")
            }
            blocks.add(lines.joinToString("\n"))
        }

        val ungroupedAllowedMacs = devices
            .filter { it.groupId == null && it.enabled }
            .map { it.mac }
            .sorted()
        if (ungroupedAllowedMacs.isNotEmpty()) {
            val lines = mutableListOf(
                "config rule",
                "\toption name 'Allow Ungrouped'",
                "\toption src 'lan'",
                "\toption dest 'wan'",
                "\toption target 'ACCEPT'",
                "\toption enabled '1'",
                "\tlist proto 'all'",
            )
            ungroupedAllowedMacs.forEach { mac -> lines.add("\tlist src_mac '$mac'") }
            blocks.add(lines.joinToString("\n"))
        }

        if (allowAllMode) {
            blocks.add(
                listOf(
                    "config forwarding",
                    "\toption src 'lan'",
                    "\toption dest 'wan'",
                ).joinToString("\n")
            )
        }

        return if (blocks.isNotEmpty()) "${blocks.joinToString("\n\n")}\n" else ""
    }

    fun computeConfigHash(firewallText: String, ethersText: String): String {
        val combined = "firewall:\n$firewallText\n---\nethers:\n$ethersText"
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(combined.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}
