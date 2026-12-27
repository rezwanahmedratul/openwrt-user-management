package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Group
import io.github.rezwanahmedratul.openwrtmanager.domain.Validators
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchDialogCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchSwitch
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
    val cs = MaterialTheme.colorScheme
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
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            DialogPillField(
                label = "GROUP NAME",
                value = name,
                onValueChange = { name = it },
                placeholder = "e.g. Guest_Devices",
                textStyle = StitchMonoText.md,
            )

            DialogPillField(
                label = "DESCRIPTION",
                value = description,
                onValueChange = { description = it },
                placeholder = "Optional description",
                textStyle = MaterialTheme.typography.bodyMedium,
            )

            // Tonal Enabled Switch Card
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                color = cs.surfaceContainerHigh,
                tonalElevation = 0.dp,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text("Enabled", style = MaterialTheme.typography.titleMedium, color = cs.onSurface)
                        Text(
                            text = "Allow access for assigned devices",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant,
                        )
                    }
                    StitchSwitch(
                        checked = enabled,
                        onCheckedChange = { enabled = it },
                    )
                }
            }

            // Tonal Schedule Sub-Card
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                color = cs.surfaceContainerHigh,
                tonalElevation = 0.dp,
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "SCHEDULE (LOCAL TIME)",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = cs.onSurfaceVariant,
                    )

                    // 7-col weekday pills (M T W T F S S)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Validators.ALL_WEEKDAYS.forEach { day ->
                            val active = day in weekdays
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(38.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (active) cs.primaryContainer else cs.surfaceContainerHighest)
                                    .clickable {
                                        weekdays = if (active) weekdays - day else weekdays + day
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = day.first().toString(),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (active) cs.onPrimaryContainer else cs.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ScheduleMiniField(
                            label = "Start Date",
                            value = startDate,
                            onValueChange = { startDate = it },
                            placeholder = "YYYY-MM-DD",
                            modifier = Modifier.weight(1f),
                        )
                        ScheduleMiniField(
                            label = "End Date",
                            value = stopDate,
                            onValueChange = { stopDate = it },
                            placeholder = "YYYY-MM-DD",
                            modifier = Modifier.weight(1f),
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ScheduleMiniField(
                            label = "Start Time",
                            value = startTime,
                            onValueChange = { startTime = it },
                            placeholder = "HH:MM",
                            modifier = Modifier.weight(1f),
                        )
                        ScheduleMiniField(
                            label = "End Time",
                            value = stopTime,
                            onValueChange = { stopTime = it },
                            placeholder = "HH:MM",
                            modifier = Modifier.weight(1f),
                        )
                    }

                    if (!scheduleValidation.valid && scheduleValidation.error != null) {
                        Text(
                            text = scheduleValidation.error,
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.error,
                        )
                    }
                }
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error!!)
            }

            // Footer Pill Actions
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Button(
                    onClick = onDismiss,
                    enabled = !saving,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.surfaceContainerHighest,
                        contentColor = cs.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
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
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.primaryContainer,
                        contentColor = cs.onPrimaryContainer,
                        disabledContainerColor = cs.surfaceContainerHigh,
                        disabledContentColor = cs.onSurfaceVariant.copy(alpha = 0.55f),
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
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

@Composable
private fun DialogPillField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    textStyle: TextStyle,
) {
    val cs = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            color = cs.onSurfaceVariant,
        )
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
            shape = CircleShape,
            color = cs.surfaceContainerHigh,
            tonalElevation = 0.dp,
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 13.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (value.isEmpty()) {
                    Text(
                        text = placeholder,
                        style = textStyle,
                        color = cs.onSurfaceVariant.copy(alpha = 0.7f),
                    )
                }
                BasicTextField(
                    value = value,
                    onValueChange = onValueChange,
                    singleLine = true,
                    textStyle = textStyle.copy(color = cs.onSurface),
                    cursorBrush = SolidColor(cs.primary),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun ScheduleMiniField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
) {
    val cs = MaterialTheme.colorScheme
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = cs.onSurfaceVariant,
        )
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 40.dp),
            shape = RoundedCornerShape(12.dp),
            color = cs.surfaceContainerHighest,
            tonalElevation = 0.dp,
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (value.isEmpty()) {
                    Text(
                        text = placeholder,
                        style = StitchMonoText.xs,
                        color = cs.onSurfaceVariant.copy(alpha = 0.65f),
                    )
                }
                BasicTextField(
                    value = value,
                    onValueChange = onValueChange,
                    singleLine = true,
                    textStyle = StitchMonoText.xs.copy(color = cs.onSurface),
                    cursorBrush = SolidColor(cs.primary),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
