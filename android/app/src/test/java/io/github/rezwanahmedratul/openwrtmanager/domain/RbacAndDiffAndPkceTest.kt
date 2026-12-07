package io.github.rezwanahmedratul.openwrtmanager.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RbacAndDiffAndPkceTest {
    private fun account(
        role: AccountRole,
        permissions: List<GroupPermission> = emptyList(),
    ): Account = Account(
        id = "acc-1",
        email = "user@example.com",
        name = "Test User",
        role = role,
        status = AccountStatus.ACTIVE,
        groupPermissions = permissions,
    )

    @Test
    fun rbac_enforcesAdminManagerMemberBoundaries() {
        val admin = account(AccountRole.ADMIN)
        val manager = account(
            AccountRole.MANAGER,
            listOf(
                GroupPermission(groupId = "g-manage", permission = PermissionLevel.MANAGE),
                GroupPermission(groupId = "g-view", permission = PermissionLevel.VIEW),
            )
        )
        val memberManage = account(
            AccountRole.MEMBER,
            listOf(GroupPermission(groupId = "g-manage", permission = PermissionLevel.MANAGE))
        )
        val memberView = account(
            AccountRole.MEMBER,
            listOf(GroupPermission(groupId = "g-view", permission = PermissionLevel.VIEW))
        )

        // Admin
        assertTrue(Rbac.isAdmin(admin))
        assertTrue(Rbac.canViewConfigPreview(admin))
        assertTrue(Rbac.canViewGroup(admin, null))
        assertTrue(Rbac.canManageGroup(admin, null))
        assertTrue(Rbac.canEditGroup(admin, null))
        assertTrue(Rbac.canPublish(admin))

        // Manager
        assertFalse(Rbac.canViewConfigPreview(manager))
        assertFalse(Rbac.canViewGroup(manager, null))
        assertTrue(Rbac.canViewGroup(manager, "g-view"))
        assertFalse(Rbac.canManageGroup(manager, "g-view"))
        assertTrue(Rbac.canManageGroup(manager, "g-manage"))
        assertTrue(Rbac.canEditGroup(manager, "g-manage"))
        assertFalse(Rbac.canEditGroup(manager, "g-view"))
        assertTrue(Rbac.canPublish(manager))

        // Member with MANAGE can manage devices & publish, but cannot edit group metadata/schedule
        assertTrue(Rbac.canManageGroup(memberManage, "g-manage"))
        assertFalse(Rbac.canEditGroup(memberManage, "g-manage"))
        assertTrue(Rbac.canPublish(memberManage))

        // Member with VIEW only
        assertTrue(Rbac.canViewGroup(memberView, "g-view"))
        assertFalse(Rbac.canManageGroup(memberView, "g-view"))
        assertFalse(Rbac.canPublish(memberView))
    }

    @Test
    fun unifiedDiff_buildsExpectedRowsAndFoldsUnchangedLines() {
        val oldText = (1..12).joinToString("\n") { "line $it" }
        val newText = (1..12).joinToString("\n") { if (it == 7) "line 7 modified" else "line $it" }

        val rows = UnifiedDiff.buildUnifiedRows(oldText, newText)
        assertTrue(rows.any { it.type == DiffRowType.REMOVED && it.text == "line 7" })
        assertTrue(rows.any { it.type == DiffRowType.ADDED && it.text == "line 7 modified" })

        val folded = UnifiedDiff.foldUnchangedRows(rows, contextLines = 1)
        assertTrue(folded.any { it.type == DiffRowType.HUNK })
        assertTrue(folded.size < rows.size)

        val identicalRows = UnifiedDiff.buildUnifiedRows(oldText, oldText)
        assertTrue(UnifiedDiff.foldUnchangedRows(identicalRows).isEmpty())
    }

    @Test
    fun pkce_matchesRfc7636VectorAndBuildsExpectedLoginUrl() {
        // RFC 7636 Appendix B test vector
        val verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
        val expectedChallenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        assertEquals(expectedChallenge, Pkce.computeS256Challenge(verifier))

        val session = Pkce.generate()
        assertTrue(session.codeVerifier.length >= 43)
        assertEquals(Pkce.computeS256Challenge(session.codeVerifier), session.codeChallenge)
        assertTrue(session.state.length >= 32)

        val url = Pkce.buildMobileLoginUrl("https://my-panel.vercel.app/", session)
        assertTrue(url.startsWith("https://my-panel.vercel.app/login?mobile=1&state="))
        assertTrue(url.contains("&code_challenge=${session.codeChallenge}"))
    }
}
