package io.github.rezwanahmedratul.openwrtmanager.domain

object Rbac {
    fun isAdmin(account: Account): Boolean = account.role == AccountRole.ADMIN

    fun isManager(account: Account): Boolean = account.role == AccountRole.MANAGER

    fun canViewConfigPreview(account: Account): Boolean = account.role == AccountRole.ADMIN

    fun canViewGroup(account: Account, groupId: String?): Boolean {
        if (account.role == AccountRole.ADMIN) return true
        if (groupId == null) return false
        return account.groupPermissions.any { it.groupId == groupId }
    }

    fun canManageGroup(account: Account, groupId: String?): Boolean {
        if (account.role == AccountRole.ADMIN) return true
        if (groupId == null) return false
        return account.groupPermissions.any {
            it.groupId == groupId && it.permission == PermissionLevel.MANAGE
        }
    }

    fun canEditGroup(account: Account, groupId: String?): Boolean {
        if (account.role == AccountRole.ADMIN) return true
        if (account.role != AccountRole.MANAGER) return false
        return canManageGroup(account, groupId)
    }

    fun canPublish(account: Account): Boolean {
        if (account.role == AccountRole.ADMIN) return true
        return account.groupPermissions.any { it.permission == PermissionLevel.MANAGE }
    }

    fun canAccessSettings(account: Account): Boolean = canPublish(account)

    fun canRebootRouter(account: Account): Boolean {
        if (account.role == AccountRole.ADMIN) return true
        if (account.role != AccountRole.MANAGER) return false
        return account.groupPermissions.any { it.permission == PermissionLevel.MANAGE }
    }

    fun getRoleRank(role: AccountRole?): Int = when (role) {
        AccountRole.ADMIN -> 3
        AccountRole.MANAGER -> 2
        AccountRole.MEMBER -> 1
        null -> 0
    }

    fun getAllowAllMaxDays(role: AccountRole): Int? = when (role) {
        AccountRole.ADMIN -> null
        AccountRole.MANAGER -> 7
        AccountRole.MEMBER -> 3
    }

    fun getAllowAllDropdownMaxDays(role: AccountRole): Int = getAllowAllMaxDays(role) ?: 30

    fun canTurnOffAllowAll(
        actorRole: AccountRole,
        activeAllowAllMode: Boolean,
        activeSetByRole: AccountRole?,
        activeUntil: String?,
    ): Boolean {
        if (!activeAllowAllMode) return false
        if (actorRole == AccountRole.ADMIN) return true
        if (activeUntil.isNullOrBlank()) return false
        return getRoleRank(actorRole) >= getRoleRank(activeSetByRole)
    }

    fun roleLabel(role: AccountRole): String = when (role) {
        AccountRole.ADMIN -> "Admin"
        AccountRole.MANAGER -> "Manager"
        AccountRole.MEMBER -> "Member"
    }
}
