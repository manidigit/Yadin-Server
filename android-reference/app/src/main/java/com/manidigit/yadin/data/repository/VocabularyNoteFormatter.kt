package com.manidigit.yadin.data.repository

import com.manidigit.yadin.domain.model.ParsedEntry
import com.manidigit.yadin.domain.model.toPersianLabel
import java.util.Locale

/**
 * Pure, direction-agnostic formatter for enriched entry notes during batch import.
 */
internal object VocabularyNoteFormatter {
    fun formatEnrichedNote(entry: ParsedEntry): String? {
        val isEn = Locale.getDefault().language == "en"
        val sep = if (isEn) ", " else "، "
        val parts = mutableListOf<String>()
        entry.note?.takeIf { it.isNotBlank() }?.let { parts.add(it.trim()) }
        entry.grammarNotes?.takeIf { it.isNotBlank() }?.let {
            parts.add(if (isEn) "Grammar notes: ${it.trim()}" else "نکات گرامری: ${it.trim()}")
        }
        if (entry.variants.isNotEmpty()) {
            val vText = entry.variants.joinToString(sep) {
                if (it.translationText.isNullOrBlank()) it.sourceText else "${it.sourceText} (${it.translationText})"
            }
            parts.add(if (isEn) "Forms & variants: $vText" else "اشکال و گونه‌ها: $vText")
        }
        if (entry.breakdowns.isNotEmpty()) {
            val bText = entry.breakdowns.joinToString(" + ") { "${it.sourcePart}: ${it.translationPart}" }
            parts.add(if (isEn) "Component breakdown: $bText" else "تحلیل اجزاء: $bText")
        }
        if (entry.relations.isNotEmpty()) {
            val rText = entry.relations.joinToString(sep) { "${it.relationType.toPersianLabel()}: ${it.relatedSourceText}" }
            parts.add(if (isEn) "Lexical relations: $rText" else "روابط کلمات: $rText")
        }
        entry.possibleCorrection?.takeIf { it.isNotBlank() }?.let {
            parts.add(if (isEn) "Suggested correction: ${it.trim()}" else "اصلاح پیشنهادی: ${it.trim()}")
        }
        return parts.joinToString("\n").ifBlank { null }
    }
}
