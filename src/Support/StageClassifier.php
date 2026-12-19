<?php
declare(strict_types=1);

namespace Yadin\Support;

/**
 * Deterministic Spanish-first 20-stage pedagogical classifier for server-side
 * fallback when a global concept is published or imported without an explicit priorityStage.
 * Keeps newly created or split global concepts out of the NULL/end-of-queue bucket.
 */
final class StageClassifier
{
    private const CORE_S1 = [
        'hola', 'adiós', 'adios', 'gracias', 'por favor', 'de nada', 'perdón', 'perdon',
        'disculpa', 'disculpe', 'lo siento', 'sí', 'si', 'no', 'ayuda', 'socorro', 'vale',
        'claro', 'agua', 'pan', 'café', 'té', 'baño', 'casa', 'hogar', 'calle', 'ciudad',
        'país', 'comida', 'madre', 'mamá', 'padre', 'papá', 'hermano', 'hermana', 'hijo',
        'hija', 'familia', 'amigo', 'amiga', 'persona', 'gente', 'hombre', 'mujer', 'niño',
        'niña', 'día', 'noche', 'tarde', 'hora', 'minuto', 'semana', 'mes', 'año', 'hoy',
        'ayer', 'mañana', 'aquí', 'allí', 'ahí', 'ahora', 'siempre', 'nunca', 'bien', 'mal',
        'ser', 'estar', 'tener', 'hacer', 'ir', 'venir', 'querer', 'poder', 'saber', 'decir',
        'dar', 'ver', 'hablar', 'comer', 'beber', 'vivir', 'dormir', 'buenos días',
        'buenas tardes', 'buenas noches', 'hasta luego', 'no entiendo', 'no sé',
    ];

    private const TECHNICAL_S20 = [
        'ángulo muerto', 'ángulos muertos', 'aerodinámica', 'aerodinámico', 'subviraje',
        'sobreviraje', 'embrague', 'catalizador', 'inyección', 'cilindrada', 'alcoholemia',
        'tasa de alcoholemia', 'jurisprudencia', 'inconstitucional', 'amortización',
        'hipoteca', 'fideicomiso', 'quiebra', 'burocracia', 'soberanía',
    ];

    private const SURVIVAL_S3 = [
        'dolor', 'duele', 'alergia', 'gripe', 'tos', 'fiebre', 'hambre', 'sed',
        'frío', 'calor', 'miedo', 'sueño', 'cansado', 'cansada', 'resfriado',
        'hospital', 'farmacia', 'médico', 'policía', 'ambulancia', 'emergencia',
    ];

    /**
     * Classifies a concept payload into stage 1..20.
     *
     * @param list<array<string, mixed>> $contents
     */
    public static function classify(
        array $contents,
        string $entryType = 'WORD',
        string $defaultDifficulty = 'EASY',
        ?string $grammarRole = null
    ): int {
        $esText = '';
        foreach ($contents as $ct) {
            if (!is_array($ct)) {
                continue;
            }
            $lang = strtolower(trim((string) ($ct['languageCode'] ?? '')));
            if ($lang === 'es' && isset($ct['text']) && is_string($ct['text']) && trim($ct['text']) !== '') {
                $esText = trim($ct['text']);
                break;
            }
        }

        $clean = mb_strtolower(trim((string) preg_replace('/[*_~`]+/u', '', $esText)), 'UTF-8');
        $clean = trim((string) preg_replace('/\s+/u', ' ', $clean));
        $firstVariant = str_contains($clean, '/') ? trim(explode('/', $clean, 2)[0]) : $clean;
        $stripped = trim((string) preg_replace('/^(?:el\s*\/\s*la|la\s*\/\s*el|los\s*\/\s*las|las\s*\/\s*los|un\s*\/\s*una|el|la|los|las|un|una|unos|unas)\s+/iu', '', $firstVariant));

        $type = strtoupper(trim($entryType));
        $diff = strtoupper(trim($defaultDifficulty));
        $role = $grammarRole !== null ? strtoupper(trim($grammarRole)) : '';

        if ($stripped === '') {
            return self::difficultyFallback($type, $diff);
        }

        foreach (self::TECHNICAL_S20 as $term) {
            if (str_contains($clean, $term)) {
                return 20;
            }
        }

        if (in_array($stripped, self::CORE_S1, true) || in_array($firstVariant, self::CORE_S1, true)) {
            return 1;
        }

        // Legal/technical passive definitions
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])se\s+(?:debe|prohíbe|considera|denomina|define|utiliza)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 20;
        }

        // Imperfect subjunctive
        if (preg_match('/(?:ara|aras|áramos|arais|aran|iera|ieras|iéramos|ierais|ieran|ase|ases|ásemos|aseis|asen|iese|ieses|iésemos|ieseis|iesen)$/iu', $stripped) === 1
            && mb_strlen($stripped, 'UTF-8') >= 6
            && str_contains($clean, ' ')) {
            return 19;
        }

        // Present subjunctive trigger clauses
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])(?:ojalá|espero que|dudo que|aunque|para que|sin que|antes de que|cuando sea|no creo que)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 17;
        }

        // Passive voice
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])(?:es|son|fue|fueron|ha sido|han sido|será|serán|debe ser|deben ser)\s+[a-záéíóúüñ]+(?:ado|ada|ados|adas|ido|ida|idos|idas|to|ta|tos|tas|cho|cha)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 18;
        }

        // Conditional
        if (preg_match('/(?:aría|arías|aríamos|arían|ería|erías|eríamos|erían|iría|irías|iríamos|irían|dría|drías|dríamos|drían)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 15;
        }

        // Simple future
        if (preg_match('/(?:aré|arás|ará|aremos|arán|eré|erás|erá|eremos|erán|iré|irás|irá|iremos|irán|dré|drás|drá|dremos|drán)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 13;
        }

        // Negative imperative
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])no\s+(?:te\s+|me\s+|le\s+|se\s+)?(?:preocupes|gires|fumes|vayas|hagas|digas|pongas|salgas|tengas|olvides|toques|corras|bebas|comas|hables|entres|abras|cierres)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 14;
        }

        // Pretérito perfecto
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])(?:he|has|ha|hemos|habéis|han)\s+(?:[a-záéíóúüñ]+(?:ado|ido)|hecho|visto|abierto|cerrado|puesto|vuelto|escrito|dicho|muerto|roto)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 10;
        }

        // Imperfecto indicativo
        if (preg_match('/(?:aba|abas|ábamos|aban|ía|ías|íamos|ían)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1 && $type !== 'WORD') {
            return 11;
        }

        // Pretérito indefinido
        if (preg_match('/(?:aste|aron|iste|ieron)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1 && $type !== 'WORD') {
            return 9;
        }

        // Pronoun + verb split for Presente
        if (preg_match('/^(yo|tú|él|ella|usted|nosotros|nosotras|vosotros|vosotras|ellos|ellas|ustedes)\s+([a-záéíóúüñ]+)$/iu', $firstVariant, $m) === 1) {
            $pron = mb_strtolower($m[1], 'UTF-8');
            if ($pron === 'yo' || $pron === 'tú') {
                return 2;
            }
            if ($pron === 'él' || $pron === 'ella' || $pron === 'usted') {
                return 3;
            }
            return 4;
        }

        // Estar + gerundio / ir a + infinitivo / tener que + infinitivo
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])(?:estoy|estás|está|estamos|están)\s+[a-záéíóúüñ]+(?:ando|iendo|yendo)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 5;
        }
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])(?:voy|vas|va|vamos|van)\s+a\s+[a-záéíóúüñ]+(?:ar|er|ir)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 6;
        }
        if (preg_match('/(?:^|[^a-záéíóúüñ0-9])(?:tengo|tienes|tiene|tenemos|tienen)\s+que\s+[a-záéíóúüñ]+(?:ar|er|ir)(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
            return 6;
        }

        foreach (self::SURVIVAL_S3 as $term) {
            if (preg_match('/(?:^|[^a-záéíóúüñ0-9])' . preg_quote($term, '/') . '(?:$|[^a-záéíóúüñ0-9])/iu', $clean) === 1) {
                return $diff === 'VERY_HARD' ? 12 : 3;
            }
        }

        if ($type === 'IDIOM') {
            return $diff === 'VERY_HARD' ? 18 : 16;
        }
        if ($type === 'STRUCTURE') {
            return $diff === 'VERY_HARD' ? 17 : ($diff === 'HARD' ? 12 : 8);
        }
        if ($role === 'VERB' && $type === 'WORD') {
            return match ($diff) {
                'EASY' => 2,
                'MEDIUM' => 5,
                'HARD' => 9,
                'VERY_HARD' => 14,
                default => 5,
            };
        }

        return self::difficultyFallback($type, $diff);
    }

    private static function difficultyFallback(string $entryType, string $difficulty): int
    {
        $isLong = in_array($entryType, ['SENTENCE', 'IDIOM', 'STRUCTURE'], true);
        return match ($difficulty) {
            'EASY' => $isLong ? 4 : 2,
            'MEDIUM' => $isLong ? 7 : 5,
            'HARD' => $isLong ? 12 : 9,
            'VERY_HARD' => $isLong ? 17 : 14,
            default => 5,
        };
    }
}
