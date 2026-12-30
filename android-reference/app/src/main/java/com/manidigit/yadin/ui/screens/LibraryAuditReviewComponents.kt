package com.manidigit.yadin.ui.screens

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.algorithm.VocabularyParser
import com.manidigit.yadin.domain.model.AuditReviewItem
import com.manidigit.yadin.domain.model.AuditUserDecision
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
fun AuditManualReviewDialog(
    items: List<AuditReviewItem>,
    onDismiss: () -> Unit,
    onSaveItem: (AuditReviewItem) -> Unit,
    onResolveItem: (AuditReviewItem) -> Unit = {},
    onConfirmAndClose: () -> Unit = onDismiss
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = YadinIcons.manualReview,
                    contentDescription = null,
                    tint = colors.primary
                )
                Column {
                    Text(
                        text = "${stringResource(R.string.audit_review_title)} (${items.size.formatDigits()})",
                        fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        text = stringResource(R.string.audit_review_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant,
                        fontSize = 11.sp
                    )
                }
            }
        },
        text = {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 500.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(items, key = { it.conceptId }) { item ->
                    AuditReviewItemCard(
                        item = item,
                        onUpdate = { onSaveItem(it) },
                        onResolve = { onResolveItem(it) }
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onConfirmAndClose,
                shape = RoundedCornerShape(dimensions.cornerMedium)
            ) {
                Text(stringResource(R.string.action_confirm_close))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(stringResource(R.string.action_cancel))
            }
        }
    )
}

private data class NoteExtractionOutcome(
    val newWord: String,
    val newTranslation: String,
    val newNote: String
)

private fun extractSecondTextToNote(
    context: Context,
    item: AuditReviewItem,
    currentWord: String,
    currentTranslation: String,
    currentNote: String
): NoteExtractionOutcome {
    fun appendToNote(existing: String, extra: String): String {
        val cleanExtra = extra.trim()
        if (cleanExtra.isEmpty()) return existing
        if (existing.contains(cleanExtra)) return existing
        return if (existing.isBlank()) cleanExtra else "$existing\n$cleanExtra"
    }

    val w = currentWord.trim()
    val tr = currentTranslation.trim()

    // ۱. بررسی چندخطی بودن فیلد واژه
    val wLines = w.replace("\r\n", "\n").replace("\r", "\n")
        .split("\n").map { it.trim() }.filter { it.isNotBlank() }
    if (wLines.size >= 2) {
        val first = wLines.first()
        val rest = wLines.drop(1).joinToString("\n")
        return NoteExtractionOutcome(
            newWord = first,
            newTranslation = tr,
            newNote = appendToNote(currentNote, rest)
        )
    }

    // ۲. بررسی جفت با جداکننده (: یا - یا —) در فیلد واژه
    val wPair = VocabularyParser.splitPair(w)
    if (wPair != null && wPair.first.isNotBlank() && wPair.second.isNotBlank()) {
        val left = wPair.first.trim()
        val right = wPair.second.trim()
        return NoteExtractionOutcome(
            newWord = left,
            newTranslation = tr,
            newNote = appendToNote(currentNote, right)
        )
    }

    // ۳. بررسی پرانتز، کروشه یا گیومه در فیلد واژه
    val parenRegex = Regex("""^(.*?)\s*[\(\[（«]([^\)\]）»]+)[\)\]）»]\s*$""")
    val wParen = parenRegex.find(w)
    if (wParen != null) {
        val main = wParen.groupValues[1].trim()
        val inside = wParen.groupValues[2].trim()
        if (main.isNotBlank() && inside.isNotBlank()) {
            return NoteExtractionOutcome(
                newWord = main,
                newTranslation = tr,
                newNote = appendToNote(currentNote, inside)
            )
        }
    }

    // ۴. بررسی فرم دوگانه اسلش‌دار در فیلد واژه (مانند Claro / clara)
    if (w.contains("/")) {
        val slashParts = w.split("/").map { it.trim() }.filter { it.isNotBlank() }
        if (slashParts.size >= 2) {
            return NoteExtractionOutcome(
                newWord = slashParts.first(),
                newTranslation = tr,
                newNote = appendToNote(currentNote, slashParts.drop(1).joinToString(" / "))
            )
        }
    }

    // ۵. بررسی اختلاط فارسی و اسپانیایی در فیلد واژه
    if (VocabularyParser.hasLatin(w) && VocabularyParser.hasPersian(w)) {
        val persianMatch = Regex("""[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u200C\s،,؛;()0-9۰-۹-]+""").findAll(w)
            .map { it.value.trim() }
            .firstOrNull { VocabularyParser.hasPersian(it) }
        if (!persianMatch.isNullOrBlank()) {
            val cleanedLatin = w.replace(persianMatch, "").trim()
            if (cleanedLatin.isNotBlank()) {
                return NoteExtractionOutcome(
                    newWord = cleanedLatin,
                    newTranslation = tr,
                    newNote = appendToNote(currentNote, persianMatch)
                )
            }
        }
    }

    // ۶. اگر واژه اصلی (originalWord) بخشی داشته که قبلاً از واژه پیشنهادی حذف شده است
    val origW = item.originalWord.trim()
    if (origW != w && origW.startsWith(w, ignoreCase = true)) {
        val diff = origW.substring(w.length).trim().trim(':', '-', '—', '(', ')', '[', ']', '،', ',')
        if (diff.isNotBlank()) {
            return NoteExtractionOutcome(
                newWord = w,
                newTranslation = tr,
                newNote = appendToNote(currentNote, diff)
            )
        }
    }

    // ۷. بررسی پرانتز یا بخش دوم در فیلد ترجمه (مقصد)
    val trParen = parenRegex.find(tr)
    if (trParen != null) {
        val mainTr = trParen.groupValues[1].trim()
        val insideTr = trParen.groupValues[2].trim()
        if (mainTr.isNotBlank() && insideTr.isNotBlank()) {
            return NoteExtractionOutcome(
                newWord = w,
                newTranslation = mainTr,
                newNote = appendToNote(currentNote, insideTr)
            )
        }
    }

    // برای مدخل‌های فارسی: استخراج توضیح دستوری/لاتین داخل پرانتز بدون حذف عبارت اسپانیایی از فیلد ترجمه
    if (item.isPersian) {
        val fullParenOnly = Regex("""^\s*[\(\[（«]\s*(.+?)\s*[\)\]）»]\s*$""").find(w)
        if (fullParenOnly != null) {
            val inside = fullParenOnly.groupValues[1].trim()
            val cleanFa = inside.replace(Regex("""[A-Za-zÀ-ÿ0-9]+"""), " ")
                .replace(Regex("""\s+"""), " ")
                .trim(' ', '-', ':', '،', ',')
            return NoteExtractionOutcome(
                newWord = cleanFa.ifBlank { w },
                newTranslation = tr,
                newNote = appendToNote(currentNote, inside)
            )
        }
    }

    val trPair = VocabularyParser.splitPair(tr)
    if (trPair != null && trPair.first.isNotBlank() && trPair.second.isNotBlank()) {
        return NoteExtractionOutcome(
            newWord = w,
            newTranslation = trPair.first.trim(),
            newNote = appendToNote(currentNote, trPair.second.trim())
        )
    }

    val trParts = tr.split(Regex("""[،,;/؛\n]+""")).map { it.trim() }.filter { it.isNotBlank() }
    if (trParts.size >= 2) {
        return NoteExtractionOutcome(
            newWord = w,
            newTranslation = trParts.first(),
            newNote = appendToNote(currentNote, trParts.drop(1).joinToString("، "))
        )
    }

    // ۸. در صورتی که کارت از نوع تشابه مشکوک با واژه دیگر است (mergeTargetWord)
    if (!item.mergeTargetWord.isNullOrBlank()) {
        val extraNote = if (tr.isNotBlank() && tr != item.mergeTargetTranslation) {
            context.getString(R.string.audit_alt_meaning_fmt, w, tr)
        } else {
            context.getString(R.string.audit_alt_form_fmt, w)
        }
        return NoteExtractionOutcome(
            newWord = item.mergeTargetWord,
            newTranslation = tr.ifBlank { item.mergeTargetTranslation ?: "" },
            newNote = appendToNote(currentNote, extraNote)
        )
    }

    // ۹. حالت پیش‌فرض: انتقال متن اضافه به یادداشت با حفظ ترجمه اسپانیایی در مدخل فارسی
    val fallbackExtra = if (item.isPersian) origW else tr.ifBlank { origW }
    return NoteExtractionOutcome(
        newWord = w,
        newTranslation = tr,
        newNote = appendToNote(currentNote, fallbackExtra)
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AuditReviewItemCard(
    item: AuditReviewItem,
    onUpdate: (AuditReviewItem) -> Unit,
    onResolve: (AuditReviewItem) -> Unit = {}
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    var word by remember(item.conceptId) { mutableStateOf(item.suggestedWord) }
    var translation by remember(item.conceptId) { mutableStateOf(item.suggestedTranslation) }
    var note by remember(item.conceptId) { mutableStateOf(item.suggestedNote ?: "") }

    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surfaceVariant.copy(alpha = 0.5f),
        shape = RoundedCornerShape(dimensions.cornerMedium)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(
                        imageVector = YadinIcons.statusWarning,
                        contentDescription = null,
                        tint = if (item.confidence < 0.8) colors.error else colors.warning,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = item.reason,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (item.confidence < 0.8) colors.error else colors.warning,
                        fontWeight = FontWeight.SemiBold
                    )
                }
                Text(
                    text = stringResource(R.string.percent_fmt, (item.confidence * 100).toInt().formatDigits()),
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.onSurfaceVariant
                )
            }

            // Original Word
            val originalDirection = if (item.isPersian) TextDirection.Rtl else TextDirection.Ltr
            val originalLayout = if (item.isPersian) LayoutDirection.Rtl else LayoutDirection.Ltr
            val wordFieldDirection = if (item.isPersian) TextDirection.Rtl else TextDirection.Ltr
            val translationFieldDirection = if (item.isPersian) TextDirection.Ltr else TextDirection.Rtl

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = stringResource(if (item.isPersian) R.string.audit_original_word_fa else R.string.audit_original_word),
                    fontSize = 11.sp,
                    color = colors.onSurfaceVariant
                )
                CompositionLocalProvider(LocalLayoutDirection provides originalLayout) {
                    Text(
                        text = item.originalWord,
                        fontSize = 11.sp,
                        color = colors.onSurfaceVariant,
                        style = TextStyle(textDirection = originalDirection)
                    )
                }
            }

            OutlinedTextField(
                value = word,
                onValueChange = {
                    word = it
                    onUpdate(
                        item.copy(
                            suggestedWord = it,
                            suggestedTranslation = translation,
                            suggestedNote = note.ifBlank { null },
                            userDecision = AuditUserDecision.EDITED
                        )
                    )
                },
                label = {
                    Text(
                        text = stringResource(if (item.isPersian) R.string.audit_field_word_fa else R.string.audit_field_word),
                        fontSize = 11.sp
                    )
                },
                modifier = Modifier.fillMaxWidth(),
                textStyle = LocalTextStyle.current.copy(textDirection = wordFieldDirection),
                maxLines = 4
            )

            OutlinedTextField(
                value = translation,
                onValueChange = {
                    translation = it
                    onUpdate(
                        item.copy(
                            suggestedWord = word,
                            suggestedTranslation = it,
                            suggestedNote = note.ifBlank { null },
                            userDecision = AuditUserDecision.EDITED
                        )
                    )
                },
                label = {
                    Text(
                        text = stringResource(if (item.isPersian) R.string.audit_field_translation_es else R.string.audit_field_translation),
                        fontSize = 11.sp
                    )
                },
                modifier = Modifier.fillMaxWidth(),
                textStyle = LocalTextStyle.current.copy(textDirection = translationFieldDirection),
                maxLines = 4
            )

            OutlinedTextField(
                value = note,
                onValueChange = {
                    note = it
                    onUpdate(
                        item.copy(
                            suggestedWord = word,
                            suggestedTranslation = translation,
                            suggestedNote = it.ifBlank { null },
                            userDecision = AuditUserDecision.EDITED
                        )
                    )
                },
                label = { Text(stringResource(R.string.audit_field_note), fontSize = 11.sp) },
                modifier = Modifier.fillMaxWidth(),
                textStyle = LocalTextStyle.current.copy(textDirection = TextDirection.Rtl),
                maxLines = 3
            )

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (!item.mergeTargetWord.isNullOrBlank()) {
                    FilledTonalButton(
                        onClick = {
                            val mergedWord = item.mergeTargetWord
                            val updated = item.copy(
                                suggestedWord = mergedWord,
                                suggestedTranslation = translation,
                                suggestedNote = note.ifBlank { null },
                                userDecision = AuditUserDecision.MERGE_WITH_TARGET
                            )
                            onResolve(updated)
                        },
                        colors = ButtonDefaults.filledTonalButtonColors(
                            containerColor = colors.primary.copy(alpha = 0.14f),
                            contentColor = colors.primary
                        )
                    ) {
                        Icon(YadinIcons.smartAudit, contentDescription = null, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(R.string.audit_btn_merge_similar, item.mergeTargetWord),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                val localContext = LocalContext.current
                FilledTonalButton(
                    onClick = {
                        val outcome = extractSecondTextToNote(localContext, item, word, translation, note)
                        word = outcome.newWord
                        translation = outcome.newTranslation
                        note = outcome.newNote
                        val updated = item.copy(
                            suggestedWord = word,
                            suggestedTranslation = translation,
                            suggestedNote = note.ifBlank { null },
                            userDecision = AuditUserDecision.MOVE_TO_NOTE
                        )
                        onUpdate(updated)
                    }
                ) {
                    Icon(YadinIcons.noteText, contentDescription = null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(stringResource(R.string.audit_btn_move_to_note), fontSize = 11.sp)
                }

                FilledTonalButton(
                    onClick = {
                        val updated = item.copy(
                            suggestedWord = word,
                            suggestedTranslation = translation,
                            suggestedNote = note.ifBlank { null },
                            userDecision = if (note.isNotBlank()) AuditUserDecision.MOVE_TO_NOTE else AuditUserDecision.EDITED
                        )
                        onResolve(updated)
                    },
                    colors = ButtonDefaults.filledTonalButtonColors(
                        containerColor = colors.success.copy(alpha = 0.15f),
                        contentColor = colors.success
                    )
                ) {
                    Icon(YadinIcons.statusSuccess, contentDescription = null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(stringResource(R.string.audit_btn_confirm_item), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                }

                TextButton(
                    onClick = {
                        val unchanged = item.copy(
                            suggestedWord = item.originalWord,
                            suggestedTranslation = item.originalTranslation,
                            suggestedNote = null,
                            userDecision = AuditUserDecision.KEEP_ORIGINAL_DISMISS
                        )
                        onResolve(unchanged)
                    }
                ) {
                    Text(stringResource(R.string.audit_btn_keep_original), fontSize = 11.sp)
                }
            }
        }
    }
}
