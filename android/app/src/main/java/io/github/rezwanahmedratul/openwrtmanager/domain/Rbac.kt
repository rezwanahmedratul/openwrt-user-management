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

    fun roleLabel(role: AccountRole): String = when (role) {
        AccountRole.ADMIN -> "Admin"
        AccountRole.MANAGER -> "Manager"
        AccountRole.MEMBER -> "Member"
    }
}
