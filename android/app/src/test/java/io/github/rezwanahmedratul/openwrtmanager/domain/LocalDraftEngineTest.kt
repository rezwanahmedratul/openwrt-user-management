package io.github.rezwanahmedratul.openwrtmanager.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LocalDraftEngineTest {
    @Test
    fun `normalizePublishOps cancels local group create-update-delete and cascades device groupId`() {
        val normalized = LocalDraftEngine.normalizePublishOps(
            listOf(
                ClientPublishOp.GroupCreate(
                    clientId = "local_grp_1",
                    name = "Temp",
                    description = "",
                    enabled = true,
                    startDate = null,
                    stopDate = null,
                    startTime = null,
                    stopTime = null,
                    weekdays = emptyList(),
                ),
                ClientPublishOp.GroupUpdate(id = "local_grp_1", name = "Renamed"),
                ClientPublishOp.DeviceCreate(
                    clientId = "local_dev_1",
                    mac = "AA:BB:CC:DD:EE:01",
                    name = "Kept",
                    enabled = true,
                    groupId = "local_grp_1",
                ),
                ClientPublishOp.GroupDelete(id = "local_grp_1"),
            )
        )
        assertEquals(1, normalized.size)
        val dev = normalized.first() as ClientPublishOp.DeviceCreate
        assertEquals("local_dev_1", dev.clientId)
        assertNull(dev.groupId)
    }

    @Test
    fun `computeConfigDiff selects Draft diff when active ops change config and version diff otherwise`() {
        val pubV2 = PublishedConfig(
            id = "pub_2",
            version = 2,
            hash = "h2",
            firewallText = "line1\n",
            ethersText = "",
            createdAt = "2026-12-08T00:00:00Z",
        )
        val pubV1 = pubV2.copy(id = "pub_1", version = 1, hash = "h1", firewallText = "old\n")
        val previewWithDraft = ConfigPreviewResponse(
            draft = ConfigDraftPayload(firewallText = "line1\nline2\n", ethersText = "", hash = "hd"),
            published = ConfigPublishedPayload(
                version = 2,
                hash = "h2",
                firewallText = "line1\n",
                ethersText = "",
                createdAt = "2026-12-08T00:00:00Z",
            ),
            hasChanges = true,
            allowAllMode = false,
        )

        val (_, _, draftSummary) = LocalDraftEngine.computeConfigDiff(previewWithDraft, true, pubV1)
        assertEquals("v2 → Draft", draftSummary)

        val (_, _, versionSummary) = LocalDraftEngine.computeConfigDiff(
            previewWithDraft.copy(hasChanges = false),
            false,
            pubV1,
        )
        assertEquals("v1 → v2", versionSummary)
    }
}
