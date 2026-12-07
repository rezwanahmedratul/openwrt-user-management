package io.github.rezwanahmedratul.openwrtmanager.domain

import androidx.compose.runtime.Immutable

enum class DiffRowType {
    CONTEXT,
    ADDED,
    REMOVED,
    HUNK,
}

@Immutable
data class UnifiedDiffRow(
    val type: DiffRowType,
    val oldLine: Int?,
    val newLine: Int?,
    val text: String,
)

object UnifiedDiff {
    /**
     * Computes line-level unified diff rows using LCS dynamic programming with prefix/suffix trimming.
     * Optimized for OpenWrt firewall/ethers configs (typically tens to a few hundred lines).
     */
    fun buildUnifiedRows(oldText: String, newText: String): List<UnifiedDiffRow> {
        val oldLines = splitLines(oldText)
        val newLines = splitLines(newText)

        var prefix = 0
        val minLen = minOf(oldLines.size, newLines.size)
        while (prefix < minLen && oldLines[prefix] == newLines[prefix]) {
            prefix++
        }

        var suffix = 0
        while (
            suffix < (minLen - prefix) &&
            oldLines[oldLines.size - 1 - suffix] == newLines[newLines.size - 1 - suffix]
        ) {
            suffix++
        }

        val rows = ArrayList<UnifiedDiffRow>(oldLines.size + newLines.size)
        for (i in 0 until prefix) {
            rows.add(UnifiedDiffRow(DiffRowType.CONTEXT, i + 1, i + 1, oldLines[i]))
        }

        val midOld = oldLines.subList(prefix, oldLines.size - suffix)
        val midNew = newLines.subList(prefix, newLines.size - suffix)

        val m = midOld.size
        val n = midNew.size

        if (m == 0) {
            for (j in 0 until n) {
                rows.add(UnifiedDiffRow(DiffRowType.ADDED, null, prefix + j + 1, midNew[j]))
            }
        } else if (n == 0) {
            for (i in 0 until m) {
                rows.add(UnifiedDiffRow(DiffRowType.REMOVED, prefix + i + 1, null, midOld[i]))
            }
        } else {
            val dp = Array(m + 1) { IntArray(n + 1) }
            for (i in m - 1 downTo 0) {
                for (j in n - 1 downTo 0) {
                    dp[i][j] = if (midOld[i] == midNew[j]) {
                        dp[i + 1][j + 1] + 1
                    } else {
                        maxOf(dp[i + 1][j], dp[i][j + 1])
                    }
                }
            }

            var i = 0
            var j = 0
            while (i < m && j < n) {
                when {
                    midOld[i] == midNew[j] -> {
                        rows.add(
                            UnifiedDiffRow(
                                DiffRowType.CONTEXT,
                                prefix + i + 1,
                                prefix + j + 1,
                                midOld[i]
                            )
                        )
                        i++
                        j++
                    }
                    dp[i + 1][j] >= dp[i][j + 1] -> {
                        rows.add(UnifiedDiffRow(DiffRowType.REMOVED, prefix + i + 1, null, midOld[i]))
                        i++
                    }
                    else -> {
                        rows.add(UnifiedDiffRow(DiffRowType.ADDED, null, prefix + j + 1, midNew[j]))
                        j++
                    }
                }
            }
            while (i < m) {
                rows.add(UnifiedDiffRow(DiffRowType.REMOVED, prefix + i + 1, null, midOld[i]))
                i++
            }
            while (j < n) {
                rows.add(UnifiedDiffRow(DiffRowType.ADDED, null, prefix + j + 1, midNew[j]))
                j++
            }
        }

        val oldTailStart = oldLines.size - suffix
        val newTailStart = newLines.size - suffix
        for (k in 0 until suffix) {
            rows.add(
                UnifiedDiffRow(
                    DiffRowType.CONTEXT,
                    oldTailStart + k + 1,
                    newTailStart + k + 1,
                    oldLines[oldTailStart + k]
                )
            )
        }

        return rows
    }

    fun foldUnchangedRows(rows: List<UnifiedDiffRow>, contextLines: Int = 3): List<UnifiedDiffRow> {
        val changedIndices = rows.indices.filter {
            rows[it].type == DiffRowType.ADDED || rows[it].type == DiffRowType.REMOVED
        }
        if (changedIndices.isEmpty()) return emptyList()

        val visible = BooleanArray(rows.size)
        for (idx in changedIndices) {
            val start = maxOf(0, idx - contextLines)
            val end = minOf(rows.lastIndex, idx + contextLines)
            for (k in start..end) visible[k] = true
        }

        val folded = mutableListOf<UnifiedDiffRow>()
        var i = 0
        while (i < rows.size) {
            if (visible[i]) {
                folded.add(rows[i])
                i++
            } else {
                var hidden = 0
                while (i < rows.size && !visible[i]) {
                    hidden++
                    i++
                }
                folded.add(
                    UnifiedDiffRow(
                        type = DiffRowType.HUNK,
                        oldLine = null,
                        newLine = null,
                        text = "$hidden unchanged ${if (hidden == 1) "line" else "lines"}"
                    )
                )
            }
        }
        return folded
    }

    private fun splitLines(text: String): List<String> {
        if (text.isEmpty()) return emptyList()
        val normalized = text.replace("\r\n", "\n")
        val lines = normalized.split("\n").toMutableList()
        if (lines.isNotEmpty() && lines.last().isEmpty()) {
            lines.removeAt(lines.lastIndex)
        }
        return lines
    }
}
