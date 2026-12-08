package io.github.rezwanahmedratul.openwrtmanager.domain

object DeviceFilter {
    fun filter(
        devices: List<Device>,
        selectedGroupFilter: String,
        statusFilter: String,
        searchQuery: String,
    ): List<Device> {
        val q = searchQuery.trim().lowercase()
        return devices.filter { d ->
            val groupMatch = when (selectedGroupFilter) {
                "ALL" -> true
                "UNGROUPED" -> d.groupId == null
                else -> d.groupId == selectedGroupFilter
            }
            val statusMatch = when (statusFilter) {
                "ALLOWED" -> d.enabled
                "BLOCKED" -> !d.enabled
                else -> true
            }
            val searchMatch = q.isEmpty() ||
                d.name.lowercase().contains(q) ||
                d.mac.lowercase().contains(q) ||
                (d.groupName?.lowercase()?.contains(q) == true)
            groupMatch && statusMatch && searchMatch
        }
    }
}
