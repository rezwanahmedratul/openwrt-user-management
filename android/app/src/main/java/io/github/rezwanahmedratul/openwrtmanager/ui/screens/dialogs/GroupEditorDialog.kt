package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Group
import io.github.rezwanahmedratul.openwrtmanager.domain.Validators
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchDialogCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchSwitch
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchTextInput
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText
import kotlinx.coroutines.launch

@Composable
fun GroupEditorDialog(
    editing: Group?,
    onSave: suspend (
        editingId: String?,
        name: String,
        description: String,
        enabled: Boolean,
        startDate: String?,
        stopDate: String?,
        startTime: String?,
        stopTime: String?,
        weekdays: List<String>,
    ) -> Result<Group>,
    onDismiss: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val scope = rememberCoroutineScope()

    var name by remember(editing) { mutableStateOf(editing?.name.orEmpty()) }
    var description by remember(editing) { mutableStateOf(editing?.description.orEmpty()) }
    var enabled by remember(editing) { mutableStateOf(editing?.enabled ?: true) }
    var startDate by remember(editing) { mutableStateOf(editing?.startDate.orEmpty()) }
    var stopDate by remember(editing) { mutableStateOf(editing?.stopDate.orEmpty()) }
    var startTime by remember(editing) { mutableStateOf(editing?.startTime.orEmpty()) }
    var stopTime by remember(editing) { mutableStateOf(editing?.stopTime.orEmpty()) }
    var weekdays by remember(editing) { mutableStateOf(editing?.weekdays ?: emptyList()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val scheduleValidation = remember(startDate, stopDate, startTime, stopTime) {
        Validators.validateGroupSchedule(startDate, stopDate, startTime, stopTime)
    }

    StitchDialogCard(
        title = if (editing == null) "New Group" else "Edit Group",
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(s.lg)) {
            StitchTextInput(
                value = name,
                onValueChange = { name = it },
                label = "Group Name",
                placeholder = "e.g. Guest_Devices",
                containerColor = c.canvas,
                textStyle = StitchMonoText.md,
            )

            StitchTextInput(
                value = description,
                onValueChange = { description = it },
                label = "Description",
                placeholder = "Optional description",
                containerColor = c.canvas,
            )

            // Enabled Switch Card
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.md))
                    .background(c.canvas)
                    .border(1.dp, c.outline, RoundedCornerShape(r.md))
                    .padding(horizontal = s.md, vertical = s.md),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = s.md),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text("Enabled", style = MaterialTheme.typography.titleMedium, color = c.onSurface)
                    Text(
                        text = "Allow internet access for assigned devices",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurfaceSecondary,
                    )
                }
                StitchSwitch(
                    checked = enabled,
                    onCheckedChange = { enabled = it },
                )
            }

            // Schedule (Local Time)
            Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                Text(
                    text = "Schedule (Local Time)",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.onSurface,
                )

                // 7-col weekday pills (M T W T F S S)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(s.xs),
                ) {
                    Validators.ALL_WEEKDAYS.forEach { day ->
                        val active = day in weekdays
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(36.dp)
                                .clip(RoundedCornerShape(r.sm))
                                .background(if (active) c.surfaceElevated else c.canvas)
                                .border(1.dp, if (active) c.outlineStrong else c.outline, RoundedCornerShape(r.sm))
                                .clickable {
                                    weekdays = if (active) weekdays - day else weekdays + day
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = day.first().toString(),
                                style = MaterialTheme.typography.labelSmall,
                                color = if (active) c.onSurface else c.onSurfaceMuted,
                            )
                        }
                    }
                }

                // Start & End Date
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(s.sm),
                ) {
                    StitchTextInput(
                        value = startDate,
                        onValueChange = { startDate = it },
                        label = "Start Date",
                        placeholder = "YYYY-MM-DD",
                        containerColor = c.canvas,
                        textStyle = StitchMonoText.sm,
                        modifier = Modifier.weight(1f),
                    )
                    StitchTextInput(
                        value = stopDate,
                        onValueChange = { stopDate = it },
                        label = "End Date",
                        placeholder = "YYYY-MM-DD",
                        containerColor = c.canvas,
                        textStyle = StitchMonoText.sm,
                        modifier = Modifier.weight(1f),
                    )
                }

                // Start & End Time
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(s.sm),
                ) {
                    StitchTextInput(
                        value = startTime,
                        onValueChange = { startTime = it },
                        label = "Start Time",
                        placeholder = "HH:MM",
                        containerColor = c.canvas,
                        textStyle = StitchMonoText.sm,
                        modifier = Modifier.weight(1f),
                    )
                    StitchTextInput(
                        value = stopTime,
                        onValueChange = { stopTime = it },
                        label = "End Time",
                        placeholder = "HH:MM",
                        containerColor = c.canvas,
                        textStyle = StitchMonoText.sm,
                        modifier = Modifier.weight(1f),
                    )
                }

                if (!scheduleValidation.valid && scheduleValidation.error != null) {
                    Text(
                        text = scheduleValidation.error,
                        style = MaterialTheme.typography.labelSmall,
                        color = c.danger,
                    )
                }
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error!!)
            }

            // Footer Actions
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = s.sm),
                horizontalArrangement = Arrangement.spacedBy(s.sm),
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !saving,
                    shape = RoundedCornerShape(r.md),
                    border = BorderStroke(1.dp, c.outlineStrong),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = c.surfaceElevated,
                        contentColor = c.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp),
                ) {
                    Text("Cancel", style = MaterialTheme.typography.labelLarge)
                }
                Button(
                    onClick = {
                        saving = true
                        error = null
                        scope.launch {
                            onSave(
                                editing?.id,
                                name.trim(),
                                description.trim(),
                                enabled,
                                startDate.trim().ifEmpty { null },
                                stopDate.trim().ifEmpty { null },
                                startTime.trim().ifEmpty { null },
                                stopTime.trim().ifEmpty { null },
                                weekdays,
                            )
                                .onSuccess { onDismiss() }
                                .onFailure { error = it.message ?: "Failed to save group" }
                            saving = false
                        }
                    },
                    enabled = !saving && name.isNotBlank() && scheduleValidation.valid,
                    shape = RoundedCornerShape(r.md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.primary,
                        contentColor = c.onPrimary,
                        disabledContainerColor = c.surfaceElevated,
                        disabledContentColor = c.onSurfaceMuted,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp),
                ) {
                    Text(
                        text = if (saving) "Saving…" else if (editing == null) "Create Group" else "Save",
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }
    }
}
