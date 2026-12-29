/**
 * Shared Spanish morphology, headword analysis, plural/gender pairing,
 * and diacritic-insensitive search helpers (Android TextUtilities.kt parity).
 * Pure ES module with zero DOM or parser dependencies.
 */

const REGEX_WHITESPACE = /\s+/g;
const REGEX_MULTI_ZWNJ = /\u200C+/g;
const REGEX_DIACRITICS = /[\u0300-\u036f]/g;
const REGEX_ARABIC_DIACRITICS = /[\u064B-\u065F\u0670]/g;
const REGEX_EZAFE_HEH_YEH = /ه[\u200C\s]*ی(?=\s|$)/g;
const REGEX_PERSIAN_NON_ALNUM = /[\u200C\u200F\u200E\s\-_،,.;؛:!؟?()[\]«»"'/\\]+/g;
const REGEX_PAREN_BLOCK = /[(\[（«][^)\]）»]*[)\]）»]/g;
const REGEX_SURROUNDING_SPANISH_PUNCT = /^[¿¡"'«»“”.,;:!?\-\s]+|[¿¡"'«»“”.,;:!?\-\s]+$/g;
const REGEX_TRAILING_PAREN_EXTRACT = /^(.*?)\s*\(([^()]+)\)\s*$/;
const REGEX_INLINE_PUNCT_FOR_KEY = /[¿¡?!.,;:"'«»“”()[\]{}]/g;
const REGEX_LEADING_ARTICLE = /^(el\s*\/\s*la|la\s*\/\s*el|los\s*\/\s*las|las\s*\/\s*los|un\s*\/\s*una|el|la|los|las|un|una|unos|unas)\s+(.+)$/i;
const REGEX_PLURAL_NOTE_PREFIX = /^(?:فرم جمع|حالت جمع|Plural form):\s*([^(（\n]+)/i;

const SUBJECT_PRONOUN_PREFIXES = new Set([
  'yo', 'tu', 'el', 'ella', 'usted',
  'nosotros', 'nosotras', 'vosotros', 'vosotras',
  'ellos', 'ellas', 'ustedes',
]);

const SPANISH_FALSE_PLURAL_PAIRS = new Set([
  'ante|antes',
  'gracia|gracias',
  'bien|bienes',
  'afuera|afueras',
  'coma|comas',
  'manual|manuales',
  'amarillo|amarillas',
  'amarilla|amarillas',
  'matematica|matematicas',
  'matematico|matematicas',
]);

const SPANISH_FALSE_GENDER_PAIRS = new Set([
  'el|la', 'caso|casa', 'paso|pasa', 'peso|pesa', 'piso|pisa', 'canto|canta',
  'libro|libra', 'plazo|plaza', 'puerto|puerta', 'suelo|suela', 'modo|moda', 'velo|vela',
  'banco|banca', 'bolso|bolsa', 'barco|barca', 'fruto|fruta', 'huerto|huerta',
  'leño|leña', 'leno|lena', 'manto|manta', 'marco|marca', 'ramo|rama',
  'plato|plata', 'punto|punta', 'río|ría', 'rio|ria', 'cesto|cesta',
  'cubo|cuba', 'foco|foca', 'gorro|gorra', 'hoyo|hoya', 'jarro|jarra',
  'lomo|loma', 'madero|madera', 'manzano|manzana', 'naranjo|naranja',
  'cerezo|cereza', 'ciruelo|ciruela', 'almendro|almendra', 'olivo|oliva',
  'palo|pala', 'pato|pata', 'pozo|poza', 'saco|saca', 'seto|seta',
  'tallo|talla', 'tramo|trama', 'cuento|cuenta', 'cuadro|cuadra', 'corte|corta',
  'negativo|negativa', 'castano|castana', 'mediano|mediana', 'fiero|fiera', 'perdon|perdona',
  'politico|politica', 'fisico|fisica', 'quimico|quimica', 'musico|musica', 'tecnico|tecnica',
  'critico|critica', 'practico|practica', 'logico|logica', 'etico|etica', 'estetico|estetica',
  'informatico|informatica', 'matematico|matematica', 'estadistico|estadistica',
  'mecanico|mecanica', 'botanico|botanica', 'gramatico|gramatica',
  'derecho|derecha', 'izquierdo|izquierda', 'puesto|puesta', 'presupuesto|presupuesta',
  'impuesto|impuesta', 'vuelto|vuelta', 'partido|partida', 'herido|herida',
  'perdono|perdona', 'recuerdo|recuerda', 'estudio|estudia', 'pino|pina',
  'bando|banda', 'dicho|dicha', 'pasado|pasada', 'busco|busca', 'odio|odia',
  'uso|usa', 'desmayo|desmaya', 'descuido|descuida', 'helado|helada', 'acero|acera',
  'trono|trona', 'llanto|llanta', 'tormento|tormenta', 'pasto|pasta', 'conducto|conducta',
  'calzado|calzada', 'rodillo|rodilla', 'mango|manga', 'haciendo|hacienda', 'lanzo|lanza',
  'correo|correa', 'capo|capa', 'riendo|rienda', 'rayo|raya', 'oro|ora', 'flor|flora',
  'reino|reina', 'arco|arca', 'bolo|bola', 'bombo|bomba', 'seno|sena', 'barro|barra',
  'indio|india', 'judio|judia', 'cuerdo|cuerda', 'parejo|pareja', 'visto|vista',
  'carretero|carretera', 'parado|parada', 'entrado|entrada', 'llegado|llegada',
  'despedido|despedida', 'llamado|llamada', 'retirado|retirada', 'bajo|baja', 'junto|junta',
  'caro|cara', 'comodo|comoda', 'minimo|minima', 'recto|recta', 'muneco|muneca', 'chino|china',
  'bordo|borda', 'copo|copa', 'costo|costa', 'fallo|falla', 'fondo|fonda',
  'foso|fosa', 'grano|grana', 'hilo|hila', 'juego|juega', 'largo|larga',
  'mano|mana', 'mata|mato', 'monto|monta', 'moro|mora', 'palma|palmo',
  'pata|pato', 'pena|peno', 'rato|rata', 'rega|rego', 'charco|charca', 'resto|resta',
  'cargo|carga', 'pago|paga', 'riego|riega', 'robo|roba', 'rollo|rolla', 'seco|seca',
  'sello|sella', 'sitio|sitia', 'taco|taca', 'tapa|tapo', 'tengo|tenga', 'tiro|tira',
  'todo|toda', 'tomo|toma', 'trato|trata', 'turno|turna', 'vasto|vasta',
  'vengo|venga', 'vivo|viva', 'voto|vota', 'zumo|zuma',
]);

const PERSIAN_GENDER_REPLACEMENTS = [
  ['پدربزرگ', 'مادربزرگ'],
  ['ناپدری', 'نامادری'],
  ['پدرزن', 'مادرزن'],
  ['پدرشوهر', 'مادرشوهر'],
  ['برادرزن', 'خواهرزن'],
  ['برادرشوهر', 'خواهرشوهر'],
  ['پسرعمو', 'دخترعمو'],
  ['پسرعمه', 'دخترعمه'],
  ['پسردایی', 'دختردایی'],
  ['پسرخاله', 'دخترخاله'],
  ['دوست‌پسر', 'دوست‌دختر'],
  ['دوست پسر', 'دوست دختر'],
  ['پسر', 'دختر'],
  ['مرد', 'زن'],
  ['برادر', 'خواهر'],
  ['عمو', 'عمه'],
  ['دایی', 'خاله'],
  ['پدر', 'مادر'],
  ['شوهر', 'همسر'],
  ['داماد', 'عروس'],
  ['مذکر', 'مؤنث'],
  ['مونث', 'مؤنث'],
];

const PERSIAN_GENDER_QUALIFIER_REGEX = /(?:^|\s+)(?:خانم|آقا|مؤنث|مونث|مذکر)(?=\s+|$)/g;
const PERSIAN_STOPWORDS = new Set([
  'از', 'به', 'در', 'با', 'تا', 'که', 'بر', 'بی', 'هر', 'چه', 'نه', 'آن', 'این',
  'هم', 'یا', 'و', 'را', 'برای', 'یک', 'شدن', 'کردن', 'بودن', 'داشتن', 'است', 'می',
]);

function cleanLocal(text) {
  if (!text) return '';
  return String(text)
    .normalize('NFC')
    .replace(/\u200B/g, '')
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0649/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(REGEX_MULTI_ZWNJ, '\u200C')
    .replace(/^[\s\u200C\u200B]+|[\s\u200C\u200B]+$/g, '')
    .replace(REGEX_WHITESPACE, ' ');
}

function persianKeyLocal(text) {
  return cleanLocal(text)
    .toLowerCase()
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/[إأآ]/g, 'ا')
    .replace(/هٔ/g, 'ه')
    .replace(/الآن/g, 'الان')
    .replace(REGEX_ARABIC_DIACRITICS, '')
    .replace(REGEX_EZAFE_HEH_YEH, 'ه')
    .replace(REGEX_PERSIAN_NON_ALNUM, '');
}

function defaultPersianOverlap(transA, transB) {
  const listA = Array.isArray(transA) ? transA : [];
  const listB = Array.isArray(transB) ? transB : [];
  if (listA.length === 0 || listB.length === 0) return false;
  const keysA = new Set(listA.map((s) => persianKeyLocal(String(s).replace(REGEX_PAREN_BLOCK, ''))).filter(Boolean));
  const keysB = new Set(listB.map((s) => persianKeyLocal(String(s).replace(REGEX_PAREN_BLOCK, ''))).filter(Boolean));
  for (const k of keysA) {
    if (keysB.has(k)) return true;
  }
  const toTokens = (arr) => new Set(
    arr
      .flatMap((s) => String(s).replace(REGEX_PAREN_BLOCK, '').split(REGEX_PERSIAN_NON_ALNUM))
      .map((t) => persianKeyLocal(t))
      .filter((t) => t.length >= 3 && !PERSIAN_STOPWORDS.has(t))
  );
  const tokensA = toTokens(listA);
  const tokensB = toTokens(listB);
  if (tokensA.size >= 2 && tokensB.size >= 2) {
    let shared = 0;
    for (const t of tokensA) if (tokensB.has(t)) shared++;
    const minTokens = Math.min(tokensA.size, tokensB.size);
    if (shared >= 2 || (minTokens >= 2 && shared / minTokens >= 0.5)) return true;
  }
  return false;
}

export function stripSpanishAccents(text) {
  return String(text || '').normalize('NFD').replace(REGEX_DIACRITICS, '');
}

/**
 * Search key for diacritic/ZWNJ/Alef-insensitive library search (TextUtilities.searchKey parity).
 * Never alters displayed text — used purely for matching queries like "adios" -> "adiós"
 * or "امور" / "ميروم" -> "می‌روم".
 */
export function normalizeForSearch(text) {
  if (!text) return '';
  const cleaned = cleanLocal(text)
    .toLowerCase()
    .replace(/\u0622|\u0623|\u0625|\u0671/g, '\u0627')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/\u200C/g, '')
    .replace(REGEX_ARABIC_DIACRITICS, '');
  const nfd = cleaned.normalize('NFD').replace(REGEX_DIACRITICS, '');
  return nfd.trim().replace(REGEX_WHITESPACE, ' ');
}

export function extractArticleAndCore(text) {
  const m = String(text || '').trim().match(REGEX_LEADING_ARTICLE);
  if (!m) {
    return { articlePrefix: null, gender: 'NONE', isDefinite: false, coreText: String(text || '').trim() };
  }
  const rawArt = m[1].toLowerCase().replace(/\s+/g, '');
  const core = m[2].trim();
  if (!core) {
    return { articlePrefix: null, gender: 'NONE', isDefinite: false, coreText: String(text || '').trim() };
  }

  switch (rawArt) {
    case 'el': return { articlePrefix: 'El', gender: 'MASCULINE', isDefinite: true, coreText: core };
    case 'los': return { articlePrefix: 'Los', gender: 'MASCULINE', isDefinite: true, coreText: core };
    case 'la': return { articlePrefix: 'La', gender: 'FEMININE', isDefinite: true, coreText: core };
    case 'las': return { articlePrefix: 'Las', gender: 'FEMININE', isDefinite: true, coreText: core };
    case 'el/la':
    case 'la/el': return { articlePrefix: 'El/La', gender: 'BOTH', isDefinite: true, coreText: core };
    case 'los/las':
    case 'las/los': return { articlePrefix: 'Los/Las', gender: 'BOTH', isDefinite: true, coreText: core };
    case 'un': return { articlePrefix: 'Un', gender: 'MASCULINE', isDefinite: false, coreText: core };
    case 'unos': return { articlePrefix: 'Unos', gender: 'MASCULINE', isDefinite: false, coreText: core };
    case 'una': return { articlePrefix: 'Una', gender: 'FEMININE', isDefinite: false, coreText: core };
    case 'unas': return { articlePrefix: 'Unas', gender: 'FEMININE', isDefinite: false, coreText: core };
    case 'un/una': return { articlePrefix: 'Un/Una', gender: 'BOTH', isDefinite: false, coreText: core };
    default: return { articlePrefix: null, gender: 'NONE', isDefinite: false, coreText: String(text || '').trim() };
  }
}

export function analyzeSpanishHeadword(rawText) {
  const cleaned = cleanLocal(rawText);
  if (!cleaned) {
    return {
      originalText: '',
      articlePrefix: null,
      isDefiniteArticle: false,
      gender: 'NONE',
      coreText: '',
      dedupeKey: '',
      accentInsensitiveKey: '',
      trailingParenNote: null,
      slashVariantKeys: [],
      isSlashDualForm: false,
      hasEllipsis: false,
      hasExclamation: false,
      hasQuestion: false,
    };
  }

  const hasEllipsis = cleaned.includes('...') || cleaned.includes('…');
  const hasExclamation = cleaned.startsWith('¡') || cleaned.endsWith('!');
  const hasQuestion = cleaned.startsWith('¿') || cleaned.endsWith('?');

  const punctStripped = cleaned.replace(REGEX_SURROUNDING_SPANISH_PUNCT, '').trim() || cleaned;

  let workingText = punctStripped;
  let trailingParenNote = null;
  let articlePrefix = null;
  let gender = 'NONE';
  let isDefinite = false;

  const parenMatch = workingText.match(REGEX_TRAILING_PAREN_EXTRACT);
  if (parenMatch) {
    const beforeParen = parenMatch[1].trim();
    const insideParen = parenMatch[2].trim();
    if (beforeParen && insideParen) {
      const insideLower = insideParen.toLowerCase();
      if (insideLower === 'el' || insideLower === 'los') {
        workingText = beforeParen;
        articlePrefix = insideLower === 'el' ? 'El' : 'Los';
        gender = 'MASCULINE';
        isDefinite = true;
      } else if (insideLower === 'la' || insideLower === 'las') {
        workingText = beforeParen;
        articlePrefix = insideLower === 'la' ? 'La' : 'Las';
        gender = 'FEMININE';
        isDefinite = true;
      } else if (insideLower === 'el/la' || insideLower === 'el / la' || insideLower === 'la/el') {
        workingText = beforeParen;
        articlePrefix = 'El/La';
        gender = 'BOTH';
        isDefinite = true;
      } else {
        workingText = beforeParen;
        trailingParenNote = insideParen;
      }
    }
  }

  let coreText = workingText;
  let slashVariantKeys = [];
  let isSlashDualForm = false;

  const extracted = extractArticleAndCore(workingText);
  if (extracted.articlePrefix) {
    articlePrefix = extracted.articlePrefix;
    gender = extracted.gender;
    isDefinite = extracted.isDefinite;
    coreText = extracted.coreText;
  }

  if (workingText.includes('/')) {
    const slashParts = workingText.split('/')
      .map((p) => p.trim().replace(REGEX_SURROUNDING_SPANISH_PUNCT, '').trim())
      .filter(Boolean);
    if (slashParts.length === 2) {
      const firstPart = slashParts[0];
      const secondRaw = slashParts[1];
      let expandedSecond = secondRaw;
      if (secondRaw.toLowerCase() === 'a' && firstPart.toLowerCase().endsWith('o')) {
        expandedSecond = firstPart.slice(0, -1) + 'a';
      } else if (secondRaw.toLowerCase() === 'as' && firstPart.toLowerCase().endsWith('os')) {
        expandedSecond = firstPart.slice(0, -2) + 'as';
      } else if (secondRaw.toLowerCase() === 'o' && firstPart.toLowerCase().endsWith('a')) {
        expandedSecond = firstPart.slice(0, -1) + 'o';
      } else if (secondRaw.toLowerCase() === 'os' && firstPart.toLowerCase().endsWith('as')) {
        expandedSecond = firstPart.slice(0, -2) + 'os';
      }
      const partAnalyses = [firstPart, expandedSecond].map((p) => extractArticleAndCore(p));
      const variantCores = partAnalyses.map((p) => p.coreText);
      const variantKeys = Array.from(new Set(
        variantCores
          .map((c) => c.toLowerCase().replace(REGEX_INLINE_PUNCT_FOR_KEY, ' ').replace(REGEX_WHITESPACE, ' ').trim())
          .filter(Boolean)
      ));

      if (variantKeys.length === 1 && partAnalyses.some((p) => p.articlePrefix)) {
        coreText = variantCores[0];
        articlePrefix = 'El/La';
        gender = 'BOTH';
        isDefinite = true;
        isSlashDualForm = true;
        slashVariantKeys = variantKeys;
      } else if (variantKeys.length === 2) {
        const isAbbrevExpanded = ['a', 'as', 'o', 'os'].includes(secondRaw.toLowerCase());
        const bothHaveArticles = partAnalyses.every((p) => p.articlePrefix);
        const bothSingleWord = variantKeys.every((k) => !k.includes(' '));
        if (isAbbrevExpanded || bothHaveArticles || bothSingleWord) {
          isSlashDualForm = true;
          slashVariantKeys = variantKeys;
          if (bothHaveArticles) {
            gender = 'BOTH';
            isDefinite = partAnalyses.some((p) => p.isDefinite);
          }
        }
      }
    }
  }

  const rawDedupe = coreText.toLowerCase().replace(REGEX_INLINE_PUNCT_FOR_KEY, ' ').replace(REGEX_WHITESPACE, ' ').trim();
  const dedupeKey = rawDedupe || cleaned.toLowerCase();
  const accentInsensitiveKey = stripSpanishAccents(dedupeKey).replace(REGEX_WHITESPACE, ' ').trim();

  return {
    originalText: cleaned,
    articlePrefix,
    isDefiniteArticle: isDefinite,
    gender,
    coreText,
    dedupeKey,
    accentInsensitiveKey,
    trailingParenNote,
    slashVariantKeys,
    isSlashDualForm,
    hasEllipsis,
    hasExclamation,
    hasQuestion,
  };
}

export function isSpanishWordPluralOf(pluralToken, singularToken) {
  const p = stripSpanishAccents(String(pluralToken || '').trim().toLowerCase());
  const s = stripSpanishAccents(String(singularToken || '').trim().toLowerCase());
  if (s.length < 3 || p.length < 4 || p === s) return false;
  if (SPANISH_FALSE_PLURAL_PAIRS.has(`${s}|${p}`)) return false;
  if (s.endsWith('z')) return p === `${s.slice(0, -1)}ces`;
  if ('aeiou'.includes(s[s.length - 1])) return p === `${s}s`;
  if ('rlndjsxy'.includes(s[s.length - 1])) return p === `${s}es`;
  return false;
}

export function isSpanishPhrasePluralOf(pluralAnalysis, singularAnalysis, pluralPersianTranslations = []) {
  if (!pluralAnalysis || !singularAnalysis) return false;
  if (pluralAnalysis.hasExclamation || pluralAnalysis.hasQuestion || pluralAnalysis.hasEllipsis) return false;
  if (singularAnalysis.hasExclamation || singularAnalysis.hasQuestion || singularAnalysis.hasEllipsis) return false;
  if (pluralAnalysis.isSlashDualForm) return false;
  if (/[.?!¿¡]/.test(pluralAnalysis.coreText) || /[.?!¿¡]/.test(singularAnalysis.coreText)) return false;

  const pWords = pluralAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (pWords.length < 1 || pWords.length > 5 || SUBJECT_PRONOUN_PREFIXES.has(pWords[0])) return false;

  if (pWords.length === 1 && Array.isArray(pluralPersianTranslations) && pluralPersianTranslations.length > 0) {
    const hasSecondPerson = pluralPersianTranslations.some((tr) => {
      const c = cleanLocal(tr);
      return c.startsWith('تو ') || c.includes(' تو ');
    });
    if (hasSecondPerson) return false;
  }

  if (singularAnalysis.isSlashDualForm) {
    if (pWords.length !== 1) return false;
    return singularAnalysis.slashVariantKeys.some((vk) => {
      const vClean = stripSpanishAccents(vk.trim());
      return !vClean.includes(' ') && isSpanishWordPluralOf(pWords[0], vClean);
    });
  }

  const sWords = singularAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (pWords.length !== sWords.length || SUBJECT_PRONOUN_PREFIXES.has(sWords[0])) return false;
  if (!isSpanishWordPluralOf(pWords[0], sWords[0])) return false;
  for (let i = 1; i < pWords.length; i++) {
    if (pWords[i] !== sWords[i] && !isSpanishWordPluralOf(pWords[i], sWords[i])) return false;
  }
  return true;
}

export function singularCandidatesForWord(word) {
  const w = stripSpanishAccents(String(word || '').trim().toLowerCase());
  if (w.length < 4) return [];
  const res = [];
  if (w.length >= 5 && w.endsWith('ces')) res.push(`${w.slice(0, -3)}z`);
  if (w.length >= 5 && w.endsWith('es') && 'rlndjsxy'.includes(w[w.length - 3])) res.push(w.slice(0, -2));
  if (w.length >= 4 && w.endsWith('s') && 'aeiou'.includes(w[w.length - 2])) res.push(w.slice(0, -1));
  return Array.from(new Set(res));
}

export function spanishSingularCandidateKeys(analysis) {
  if (!analysis || analysis.hasExclamation || analysis.hasQuestion || analysis.hasEllipsis || analysis.isSlashDualForm) {
    return [];
  }
  if (/[.?!¿¡]/.test(analysis.coreText)) return [];
  const words = analysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 5 || SUBJECT_PRONOUN_PREFIXES.has(words[0])) return [];
  const firstSings = singularCandidatesForWord(words[0]);
  if (firstSings.length === 0) return [];
  if (words.length === 1) return firstSings;

  let partials = firstSings;
  for (let i = 1; i < words.length; i++) {
    const opts = Array.from(new Set([words[i], ...singularCandidatesForWord(words[i])]));
    const next = [];
    for (const p of partials) {
      for (const o of opts) next.push(`${p} ${o}`);
    }
    partials = next;
  }
  return Array.from(new Set(partials));
}

export function isFalseSpanishPluralPair(wordA, wordB) {
  const a = stripSpanishAccents(String(wordA || '').trim().toLowerCase());
  const b = stripSpanishAccents(String(wordB || '').trim().toLowerCase());
  return SPANISH_FALSE_PLURAL_PAIRS.has(`${a}|${b}`) || SPANISH_FALSE_PLURAL_PAIRS.has(`${b}|${a}`);
}

export function isFalseSpanishGenderPair(wordA, wordB) {
  const a = stripSpanishAccents(String(wordA || '').trim().toLowerCase());
  const b = stripSpanishAccents(String(wordB || '').trim().toLowerCase());
  return SPANISH_FALSE_GENDER_PAIRS.has(`${a}|${b}`) || SPANISH_FALSE_GENDER_PAIRS.has(`${b}|${a}`);
}

export function neutralizePersianGenderTerms(text) {
  let normalized = cleanLocal(text);
  const withoutQualifiers = normalized.replace(PERSIAN_GENDER_QUALIFIER_REGEX, ' ').trim();
  if (withoutQualifiers) normalized = withoutQualifiers;
  for (const [mascTerm, femTerm] of PERSIAN_GENDER_REPLACEMENTS) {
    normalized = normalized.split(femTerm).join(mascTerm);
  }
  return normalized;
}

export function isLikelyConjugatedPersianVerb(translations) {
  if (!translations || translations.length === 0) return false;
  const markers = ['می‌کند', 'می کند', 'می‌آورد', 'می آورد', 'می‌خواهم', 'می خواهم', 'ببخشید', 'بیاور'];
  return translations.some((tr) => {
    const c = cleanLocal(tr);
    return markers.some((m) => c.includes(m));
  });
}

export function isSpanishWordMasculineOfFeminine(mascToken, femToken) {
  const m = stripSpanishAccents(String(mascToken || '').trim().toLowerCase());
  const f = stripSpanishAccents(String(femToken || '').trim().toLowerCase());
  if (m.length < 3 || f.length < 3 || m === f) return false;
  if (m.includes(' ') || f.includes(' ') || m.includes('/') || f.includes('/')) return false;
  if (isFalseSpanishGenderPair(m, f)) return false;
  if (m.endsWith('o')) return f === `${m.slice(0, -1)}a`;
  if (m.endsWith('or')) return f === `${m}a`;
  if (m.length >= 4 && (m.endsWith('on') || m.endsWith('es') || m.endsWith('an') || m.endsWith('in'))) {
    return f === `${m}a`;
  }
  return false;
}

export function isOrderedMascFemPair(
  mascAnalysis,
  femAnalysis,
  mascTrans = [],
  femTrans = [],
  persianOverlapFn = defaultPersianOverlap
) {
  if (!mascAnalysis || !femAnalysis) return false;
  if (mascAnalysis.hasExclamation || mascAnalysis.hasQuestion || mascAnalysis.hasEllipsis) return false;
  if (femAnalysis.hasExclamation || femAnalysis.hasQuestion || femAnalysis.hasEllipsis) return false;
  if (mascAnalysis.isSlashDualForm || femAnalysis.isSlashDualForm) return false;
  if (/[.?!¿¡]/.test(mascAnalysis.coreText) || /[.?!¿¡]/.test(femAnalysis.coreText)) return false;
  if (mascAnalysis.gender === 'FEMININE' || femAnalysis.gender === 'MASCULINE') return false;

  const mWords = mascAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  const fWords = femAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (mWords.length !== 1 || fWords.length !== 1) return false;
  if (!isSpanishWordMasculineOfFeminine(mWords[0], fWords[0])) return false;

  if (mascTrans.length > 0 && femTrans.length > 0) {
    if (isLikelyConjugatedPersianVerb(mascTrans) !== isLikelyConjugatedPersianVerb(femTrans)) return false;
    const overlap = persianOverlapFn || defaultPersianOverlap;
    if (overlap(mascTrans, femTrans)) return true;
    const neutM = mascTrans.map(neutralizePersianGenderTerms);
    const neutF = femTrans.map(neutralizePersianGenderTerms);
    return overlap(neutM, neutF);
  }
  return true;
}

export function isSpanishMasculineFemininePair(
  a,
  b,
  transA = [],
  transB = [],
  persianOverlapFn = defaultPersianOverlap
) {
  return (
    isOrderedMascFemPair(a, b, transA, transB, persianOverlapFn)
    || isOrderedMascFemPair(b, a, transB, transA, persianOverlapFn)
  );
}

export function spanishGenderPartnerCandidateKeys(analysis) {
  if (!analysis || analysis.hasExclamation || analysis.hasQuestion || analysis.hasEllipsis || analysis.isSlashDualForm) {
    return [];
  }
  if (/[.?!¿¡]/.test(analysis.coreText)) return [];
  const words = analysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (words.length !== 1) return [];
  const w = words[0];
  if (w.length < 3) return [];

  const res = [];
  if (w.endsWith('o')) {
    res.push(`${w.slice(0, -1)}a`);
  } else if (w.endsWith('a')) {
    res.push(`${w.slice(0, -1)}o`);
    const stem = w.slice(0, -1);
    if (stem.endsWith('or') || (stem.length >= 4 && (stem.endsWith('on') || stem.endsWith('es') || stem.endsWith('an') || stem.endsWith('in')))) {
      res.push(stem);
    }
  } else if (w.endsWith('or') || (w.length >= 4 && (w.endsWith('on') || w.endsWith('es') || w.endsWith('an') || w.endsWith('in')))) {
    res.push(`${w}a`);
  }
  return Array.from(new Set(res));
}

export function formatMasculineFeminineSlashHeadword(firstText, secondText) {
  const a1 = analyzeSpanishHeadword(firstText);
  const a2 = analyzeSpanishHeadword(secondText);
  const [masc, fem] = isOrderedMascFemPair(a1, a2) ? [a1, a2] : [a2, a1];
  const mascCore = masc.coreText.trim().toLowerCase();
  const femCore = fem.coreText.trim().toLowerCase();
  const hasDefinite = Boolean((masc.articlePrefix && masc.isDefiniteArticle) || (fem.articlePrefix && fem.isDefiniteArticle));
  const hasIndefinite = !hasDefinite && Boolean(masc.articlePrefix || fem.articlePrefix);

  if (hasDefinite) return `El ${mascCore} / la ${femCore}`;
  if (hasIndefinite) return `Un ${mascCore} / una ${femCore}`;
  const mascCap = mascCore ? mascCore.charAt(0).toUpperCase() + mascCore.slice(1) : mascCore;
  return `${mascCap} / ${femCore}`;
}

export function formatPluralFormNote(pluralSourceText, pluralTranslations = []) {
  const cleanPlural = cleanLocal(pluralSourceText);
  const cleanTrans = Array.from(
    new Set((pluralTranslations || []).map((t) => cleanLocal(t)).filter(Boolean))
  );
  return cleanTrans.length > 0
    ? `حالت جمع: ${cleanPlural} (${cleanTrans.join('، ')})`
    : `حالت جمع: ${cleanPlural}`;
}

export function mergeNotesWithPluralSupport(existingNote, newNote) {
  const lines = [];
  const pushUniqueLine = (candidate) => {
    const cleanCand = candidate.trim();
    if (!cleanCand) return;
    const m = cleanCand.match(REGEX_PLURAL_NOTE_PREFIX);
    if (m) {
      const pluralHead = cleanLocal(m[1]).toLowerCase();
      const already = lines.some((line) => {
        const lm = line.match(REGEX_PLURAL_NOTE_PREFIX);
        return lm && cleanLocal(lm[1]).toLowerCase() === pluralHead;
      });
      if (!already) lines.push(cleanCand);
    } else if (!lines.some((line) => line.toLowerCase() === cleanCand.toLowerCase())) {
      lines.push(cleanCand);
    }
  };

  if (existingNote) {
    for (const l of String(existingNote).split('\n')) pushUniqueLine(l);
  }
  if (newNote) {
    for (const l of String(newNote).split('\n')) pushUniqueLine(l);
  }
  return lines.length > 0 ? lines.join('\n') : null;
}

export function countDiacritics(s) {
  return (String(s || '').normalize('NFD').match(REGEX_DIACRITICS) || []).length;
}

/**
 * Selects the preferred Spanish headword from string candidates (Android TextUtilities parity).
 * Prioritizes slash dual forms > masc/fem slash synthesis > singular over plural > definite article > accents.
 */
export function selectPreferredSpanishHeadwordFromStrings(candidates) {
  const cleanedCandidates = (candidates || []).map((c) => cleanLocal(c)).filter(Boolean);
  if (cleanedCandidates.length === 0) return '';
  if (cleanedCandidates.length === 1) return cleanedCandidates[0];

  const analyses = cleanedCandidates.map((c) => analyzeSpanishHeadword(c));

  // 1. Dual slash forms with 2 distinct variants
  const dualSlash = analyses.filter((a) => a.isSlashDualForm && a.slashVariantKeys.length >= 2);
  if (dualSlash.length > 0) {
    dualSlash.sort((a, b) => {
      const score = (an) => {
        let s = 100;
        const low = an.originalText.toLowerCase();
        if (low.includes('el ') || low.includes('la ')) s += 40;
        s += countDiacritics(an.originalText) * 15;
        return s;
      };
      return score(b) - score(a);
    });
    const rawSlash = dualSlash[0].originalText;
    const expanded = rawSlash === 'Internet (el / la internet)'
      ? 'Internet (el internet / la internet)'
      : rawSlash
      .replace(/^([Ee]l)\s*\/\s*([Ll]a)\s+(.+)$/, (_, artM, _artF, rest) => `${artM} ${rest.trim()} / la ${rest.trim()}`)
      .replace(/^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)o\/a$/, (_, stem) => `${stem}o / ${stem.toLowerCase()}a`)
      .replace(/^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)os\/as$/, (_, stem) => `${stem}os / ${stem.toLowerCase()}as`)
      .replace(/^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)és\/a$/, (_, stem) => `${stem}és / ${stem.toLowerCase()}esa`)
      .replace(/^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)or\/a$/, (_, stem) => `${stem}or / ${stem.toLowerCase()}ora`);
    return expanded ? expanded.charAt(0).toUpperCase() + expanded.slice(1) : expanded;
  }

  // 2. Non-plural subset
  const nonPlurals = analyses.filter((cand) =>
    !analyses.some((other) => other !== cand && isSpanishPhrasePluralOf(cand, other))
  );
  const pool = nonPlurals.length > 0 ? nonPlurals : analyses;
  const hasSingPluralMix = nonPlurals.length > 0 && nonPlurals.length < analyses.length;

  // 3. Masc/Fem synthesis if pool holds a pair
  if (pool.length === 2 && isSpanishMasculineFemininePair(pool[0], pool[1])) {
    return formatMasculineFeminineSlashHeadword(pool[0].originalText, pool[1].originalText);
  }

  // 4. Score candidates by definite article + accents + cleanliness
  const scored = pool.map((an) => {
    let score = 0;
    let text = an.originalText;
    if (hasSingPluralMix && (an.articlePrefix === 'Los' || an.articlePrefix === 'Las')) {
      const singArt = an.articlePrefix === 'Los' ? 'El' : 'La';
      text = `${singArt} ${an.coreText}`;
    }
    if (an.articlePrefix && an.isDefiniteArticle) score += 20;
    else if (an.articlePrefix) score += 8;
    score += countDiacritics(text) * 5;
    if (!text.endsWith('.')) score += 2;
    return { text, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].text;
}
