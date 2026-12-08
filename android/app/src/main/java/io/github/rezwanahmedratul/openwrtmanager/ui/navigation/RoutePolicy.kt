package io.github.rezwanahmedratul.openwrtmanager.ui.navigation

import io.github.rezwanahmedratul.openwrtmanager.domain.Account
import io.github.rezwanahmedratul.openwrtmanager.domain.Rbac
import io.github.rezwanahmedratul.openwrtmanager.ui.AppRoute

object RoutePolicy {
    fun title(route: AppRoute): String = when (route) {
        AppRoute.OVERVIEW -> "Overview"
        AppRoute.DEVICES -> "Devices"
        AppRoute.CONFIG -> "Config"
        AppRoute.ROUTER -> "Router Telemetry"
        AppRoute.LOGS -> "Audit Log"
        AppRoute.SETTINGS -> "Settings"
        AppRoute.ACCOUNT -> "Account & Preferences"
    }

    fun isAllowed(route: AppRoute, account: Account?): Boolean {
        if (account == null) return false
        return when (route) {
            AppRoute.OVERVIEW, AppRoute.DEVICES, AppRoute.ACCOUNT -> true
            AppRoute.CONFIG, AppRoute.ROUTER, AppRoute.LOGS -> Rbac.isAdmin(account)
            AppRoute.SETTINGS -> Rbac.canAccessSettings(account)
        }
    }

    fun isSecondaryFor(route: AppRoute, account: Account?): Boolean {
        val isAdmin = account != null && Rbac.isAdmin(account)
        return route == AppRoute.ROUTER ||
            route == AppRoute.LOGS ||
            ((route == AppRoute.SETTINGS || route == AppRoute.ACCOUNT) && isAdmin)
    }

    fun showDraftControls(route: AppRoute, account: Account?): Boolean {
        if (account == null || !Rbac.canPublish(account)) return false
        return route != AppRoute.ACCOUNT
    }
}
