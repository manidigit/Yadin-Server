/**
 * Spanish-first 20-stage pedagogical fallback classifier for runtime classification
 * of global concepts not yet included in the static snapshot (mirror of scripts/classify_20_stages.py).
 */

import {
  COLLOCATIONS_STAGE16,
  CORE_INFINITIVE_STAGES,
  FORMAL_IMPERATIVE_WORDS,
  FUNCTION_WORDS_S1,
  IDIOMS_SLANG_STAGE17,
  IMPERFECT_SUBJ_WORDS,
  IMPERF_SUBJ_NOUN_EXCL,
  IRREG_CONDITIONAL,
  IRREG_FUTURE,
  IRREG_IMPERFECT,
  IRREG_PRETERITE,
  KNOWN_INF_EXACT,
  NON_INF_WORDS,
  NON_PAST_IMPERF_WORDS,
  PRETERITE_O_NOUNS,
  PROVERBS_REFRANES,
  RIA_NOUNS,
  STAGE1_CORE,
  STAGE2_LEXICON,
  STAGE3_LEXICON,
  STAGE4_LEXICON,
  STAGE5_LEXICON,
  STAGE6_LEXICON,
  STAGE7_LEXICON,
  STAGE8_LEXICON,
  SUBJ_PRESENT_IRREG,
  SUBJ_TRIGGERS,
  TECH_DRIVING_WORDS,
  TECH_MEDICAL_WORDS,
} from './stageClassifierLexicons.js';

const ES_WORD_CHAR_RE = /[a-záéíóúüñ0-9]/;

export function cleanSpanishText(raw) {
  return String(raw || '')
    .trim()
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeToken(tok) {
  return String(tok || '')
    .toLowerCase()
    .replace(/^[^a-záéíóúüñ0-9]+|[^a-záéíóúüñ0-9]+$/g, '');
}

function tokenizeWords(text) {
  const matches = cleanSpanishText(text).match(/[a-záéíóúüñA-ZÁÉÍÓÚÜÑ]+/g);
  return matches ? matches.map((t) => t.toLowerCase()) : [];
}

function stripLeadingArticle(text) {
  return cleanSpanishText(text)
    .replace(/^(?:el\s*\/\s*la|la\s*\/\s*el|los\s*\/\s*las|las\s*\/\s*los|un\s*\/\s*una|el|la|los|las|un|una|unos|unas)\s+/i, '')
    .trim();
}

function firstSlashVariant(text) {
  const s = cleanSpanishText(text);
  if (s.includes('/')) {
    const parts = s.split('/').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[0];
  }
  return s;
}

function containsWholePhrase(low, phrase) {
  if (!low || !phrase) return false;
  let fromIndex = 0;
  while (fromIndex <= low.length - phrase.length) {
    const idx = low.indexOf(phrase, fromIndex);
    if (idx < 0) return false;
    const beforeOk = idx === 0 || !ES_WORD_CHAR_RE.test(low[idx - 1]);
    const endIdx = idx + phrase.length;
    const afterOk = endIdx >= low.length || !ES_WORD_CHAR_RE.test(low[endIdx]);
    if (beforeOk && afterOk) return true;
    fromIndex = idx + 1;
  }
  return false;
}

function containsPrefixPhrase(low, prefix) {
  if (!low || !prefix) return false;
  let fromIndex = 0;
  while (fromIndex <= low.length - prefix.length) {
    const idx = low.indexOf(prefix, fromIndex);
    if (idx < 0) return false;
    const beforeOk = idx === 0 || !ES_WORD_CHAR_RE.test(low[idx - 1]);
    if (beforeOk) return true;
    fromIndex = idx + 1;
  }
  return false;
}

function hasBoundaryMatch(patternBody, low) {
  const re = new RegExp(`(?:^|[^a-záéíóúüñ0-9])(?:${patternBody})(?:$|[^a-záéíóúüñ0-9])`);
  return re.test(low);
}

const WORD_STAGE_LEXICON = (() => {
  const map = new Map();
  const seed = (words, stage) => {
    for (const raw of words) {
      const toks = tokenizeWords(stripLeadingArticle(raw));
      if (toks.length === 1) {
        const tok = toks[0];
        if (!map.has(tok) || stage < map.get(tok)) {
          map.set(tok, stage);
        }
      }
    }
  };
  seed(STAGE1_CORE, 1);
  seed(STAGE2_LEXICON, 2);
  seed(STAGE3_LEXICON, 3);
  seed(STAGE4_LEXICON, 4);
  seed(STAGE5_LEXICON, 5);
  seed(STAGE6_LEXICON, 6);
  seed(STAGE7_LEXICON, 7);
  seed(STAGE8_LEXICON, 8);
  for (const [verb, stage] of CORE_INFINITIVE_STAGES.entries()) {
    if (!map.has(verb) || stage < map.get(verb)) {
      map.set(verb, stage);
    }
  }
  return map;
})();

function isSpanishInfinitive(word) {
  const w = normalizeToken(word);
  if (w.length < 2 || NON_INF_WORDS.has(w)) return false;
  if (KNOWN_INF_EXACT.has(w)) return true;
  if (/(?:arse|erse|irse|árse|érse|írse)$/.test(w)) return w.length >= 5;
  if (/(?:ar|er|ir|eír)$/.test(w) && !/(?:dor|tor|sor|ior|ular|ilar)$/.test(w)) {
    return w.length >= 4;
  }
  return false;
}

function analyzePronounVerbPair(pron, verb) {
  const p = pron.toLowerCase();
  const v = verb.toLowerCase();

  if (IRREG_FUTURE.has(v) || /(?:aré|arás|ará|aremos|aréis|arán|eré|erás|erá|eremos|eréis|erán|iré|irás|irá|iremos|iréis|irán|dré|drás|drá|dremos|dréis|drán)$/.test(v)) return 13;
  if (IRREG_CONDITIONAL.has(v) || /(?:aría|arías|aríamos|aríais|arían|ería|erías|eríamos|eríais|erían|iría|irías|iríamos|iríais|irían|dría|drías|dríamos|dríais|drían)$/.test(v)) return 14;
  if (IMPERFECT_SUBJ_WORDS.has(v) || /(?:ara|aras|áramos|arais|aran|iera|ieras|iéramos|ierais|ieran|ase|ases|ásemos|aseis|asen|iese|ieses|iésemos|ieseis|iesen)$/.test(v)) return 18;
  if (IRREG_IMPERFECT.has(v) || /(?:aba|abas|ábamos|abais|aban|ía|ías|íamos|íais|ían)$/.test(v)) return 11;
  if (IRREG_PRETERITE.has(v) || /(?:aste|asteis|aron|iste|isteis|ieron)$/.test(v)) return 10;
  if (p === 'yo' && (v.endsWith('é') || v.endsWith('í'))) return 10;
  if (p === 'usted' && (v.endsWith('ó') || v.endsWith('ió'))) return 10;
  if ((p === 'vosotros' || p === 'vosotras') && /(?:ad|ed|id)$/.test(v)) return 14;

  if (SUBJ_PRESENT_IRREG.has(v)) return 15;
  if (new Set(['voy', 'vengo', 'tengo', 'digo', 'hago', 'sé', 'puedo', 'pongo', 'salgo', 'traigo', 'oigo', 'conozco', 'veo', 'doy', 'estoy', 'soy', 'eres', 'somos', 'sois', 'son']).has(v)) {
    if (['soy', 'eres', 'estoy', 'tengo', 'quiero', 'puedo', 'voy'].includes(v) && (p === 'yo' || p === 'tú')) return 2;
    if (['es', 'está', 'tiene', 'quiere', 'puede', 'va'].includes(v) && ['él', 'ella', 'usted'].includes(p)) return 3;
    if (['nosotros', 'nosotras', 'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes'].includes(p)) return 4;
    return 5;
  }

  if (p === 'tú') {
    if (['ven', 'di', 'haz', 'pon', 'sal', 'ten', 've', 'sé', 'mira', 'espera', 'abre', 'cierra', 'pasa', 'toma', 'dame', 'oye'].includes(v)) return 4;
    if (!v.endsWith('s')) {
      if (['habla', 'come', 'bebe', 'vive', 'duerme', 'trabaja', 'abre', 'cierra', 'aprende', 'lee', 'escribe', 'compra', 'paga', 'busca', 'entra', 'sube', 'baja'].includes(v)) return 4;
      return 14;
    }
    return 2;
  }
  if (p === 'yo') return (v.endsWith('o') || v.endsWith('oy')) ? 2 : 15;
  if (['él', 'ella', 'usted'].includes(p)) return 3;
  if (['nosotros', 'nosotras', 'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes'].includes(p)) return 4;
  return 5;
}

function isSurvivalClause(low) {
  return ['dolor', 'duele', 'alergia', 'gripe', 'tos', 'fiebre', 'hambre', 'sed', 'frío', 'calor', 'miedo', 'sueño', 'cansado', 'cansada', 'solo', 'sola', 'resfriado'].some((w) => low.includes(w));
}

function detectSpanishGrammarStage(text, roleHint = null) {
  const s = cleanSpanishText(text);
  const low = s.toLowerCase();
  const tokens = tokenizeWords(s);
  if (tokens.length === 0) return 0;

  const pvMatch = low.match(/^(yo|tú|él|ella|usted|nosotros|nosotras|vosotros|vosotras|ellos|ellas|ustedes)\s+([a-záéíóúüñ]+)$/);
  if (pvMatch) {
    return analyzePronounVerbPair(pvMatch[1], pvMatch[2]);
  }

  let maxG = 0;

  if (tokens.some((t) => IMPERFECT_SUBJ_WORDS.has(t))) {
    maxG = Math.max(maxG, 18);
  } else if (tokens.length >= 3 && ['si', 'que', 'como', 'ojalá', 'aunque'].some((k) => tokens.includes(k))) {
    for (const t of tokens) {
      if (/(?:áramos|iéramos|ásemos|iésemos|arais|ierais)$/.test(t) ||
          (/(?:iera|ieran|iese|iesen|ara|aran|ase|asen)$/.test(t) && !IMPERF_SUBJ_NOUN_EXCL.has(t))) {
        maxG = Math.max(maxG, 18);
        break;
      }
    }
  }

  if (SUBJ_TRIGGERS.some((pat) => containsWholePhrase(low, pat)) || tokens.some((t) => SUBJ_PRESENT_IRREG.has(t))) {
    maxG = Math.max(maxG, 15);
  }

  if (hasBoundaryMatch('no\\s+(?:te\\s+|me\\s+|le\\s+|se\\s+)?(?:preocupes|gires|fumes|vayas|hagas|digas|pongas|salgas|tengas|olvides|toques|corras|bebas|comas|hables|entres|abras|cierres)', low)) {
    maxG = Math.max(maxG, 14);
  } else if (FORMAL_IMPERATIVE_WORDS.has(tokens[0])) {
    maxG = Math.max(maxG, 14);
  }

  for (const t of tokens) {
    if (IRREG_CONDITIONAL.has(t)) {
      maxG = Math.max(maxG, 14);
    } else if (/(?:aría|arías|aríamos|arían|ería|erías|eríamos|erían|iría|irías|iríamos|irían)$/.test(t) && !RIA_NOUNS.has(t)) {
      maxG = Math.max(maxG, 14);
    }
  }

  for (const t of tokens) {
    if (IRREG_FUTURE.has(t)) {
      maxG = Math.max(maxG, 13);
    } else if (t.length >= 5 && /(?:aré|arás|ará|aremos|aréis|arán|eré|erás|erá|eremos|eréis|erán|iré|irás|irá|iremos|iréis|irán)$/.test(t) && !['café', 'allá', 'quizá'].includes(t)) {
      maxG = Math.max(maxG, 13);
    }
  }

  const perifrasisBodies = [
    '(?:acabo|acabas|acaba|acabamos|acaban|acabé|acabó)\\s+de\\s+[a-záéíóúüñ]+(?:ar|er|ir)',
    '(?:vuelvo|vuelves|vuelve|volvemos|vuelven|volví|volvió)\\s+a\\s+[a-záéíóúüñ]+(?:ar|er|ir)',
    '(?:dejo|dejas|deja|dejamos|dejan|dejé|dejó|dejar)\\s+de\\s+[a-záéíóúüñ]+(?:ar|er|ir)',
    '(?:llevo|llevas|lleva|llevamos|llevan)\\s+(?:\\d+|mucho|poco|varios|dos|tres|años|meses|días|horas).*?[a-záéíóúüñ]+(?:ando|iendo|yendo)',
    '(?:ponerse|se puso|me puse)\\s+a\\s+[a-záéíóúüñ]+(?:ar|er|ir)',
  ];
  if (perifrasisBodies.some((body) => hasBoundaryMatch(body, low))) {
    maxG = Math.max(maxG, 16);
  }

  let hasIndef = false;
  let hasImperf = false;
  for (const t of tokens) {
    if (IRREG_PRETERITE.has(t)) {
      hasIndef = true;
    } else if (/(?:aste|asteis|aron|iste|isteis|ieron)$/.test(t) && !['triste', 'chiste', 'alpiste'].includes(t)) {
      hasIndef = true;
    } else if (t.length >= 5 && /(?:ó|ió)$/.test(t) && !PRETERITE_O_NOUNS.has(t)) {
      if (tokens.length >= 2 || roleHint === 'VERB') hasIndef = true;
    }

    if (IRREG_IMPERFECT.has(t)) {
      hasImperf = true;
    } else if (t.length >= 5 && /(?:aba|abas|ábamos|abais|aban)$/.test(t) && !NON_PAST_IMPERF_WORDS.has(t)) {
      hasImperf = true;
    } else if ((tokens.length >= 2 || roleHint === 'VERB') && t.length >= 5 && /(?:ía|ías|íamos|íais|ían)$/.test(t) && !RIA_NOUNS.has(t) && !NON_PAST_IMPERF_WORDS.has(t)) {
      hasImperf = true;
    }
  }

  if (hasIndef && hasImperf) {
    maxG = Math.max(maxG, 12);
  } else if (hasImperf) {
    maxG = Math.max(maxG, 11);
  } else if (hasIndef) {
    if (tokens.length >= 7 && ['mientras', 'cuando', 'repente', 'finalmente'].some((k) => tokens.includes(k))) {
      maxG = Math.max(maxG, 12);
    } else {
      maxG = Math.max(maxG, 10);
    }
  }

  if (hasBoundaryMatch('(?:he|has|ha|hemos|habéis|han)\\s+(?:[a-záéíóúüñ]+(?:ado|ido)|hecho|visto|abierto|cerrado|puesto|vuelto|escrito|dicho|muerto|roto|resuelto|descubierto|cubierto)', low) ||
      ['he', 'has', 'ha', 'hemos', 'habéis', 'han', 'me he'].includes(low)) {
    maxG = Math.max(maxG, 9);
  }

  if (hasBoundaryMatch('(?:estoy|estás|está|estamos|estáis|están|estar|estaba|estuve)\\s+[a-záéíóúüñ]+(?:ando|iendo|yendo)', low)) {
    maxG = Math.max(maxG, 8);
  } else if (tokens.some((t) => /(?:ando|iendo|yendo)$/.test(t) && !['cuando', 'blando', 'comando', 'mando', 'bando', 'segundo', 'mundo', 'profundo', 'rotundo', 'oriundo'].includes(t))) {
    maxG = Math.max(maxG, 8);
  }

  if (hasBoundaryMatch('(?:voy|vas|va|vamos|vais|van)\\s+a\\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)', low)) {
    maxG = Math.max(maxG, 7);
  }

  if (hasBoundaryMatch('(?:tengo|tienes|tiene|tenemos|tienen|tener)\\s+que\\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)', low)) {
    maxG = Math.max(maxG, 5);
  } else if (hasBoundaryMatch('(?:puedo|puedes|puede|podemos|pueden|quiero|quieres|quiere|queremos|quieren|debo|debes|debe|debemos|deben)\\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)', low)) {
    maxG = Math.max(maxG, 5);
  }

  if (maxG === 0) {
    if (tokens.some((t) => ['quiero', 'tengo', 'puedo', 'estoy', 'soy', 'voy', 'vengo', 'digo', 'hago', 'sé'].includes(t))) {
      maxG = (tokens.some((t) => t === 'tengo' || t === 'estoy') && isSurvivalClause(low)) ? 3 : 5;
    } else if (tokens.some((t) => ['es', 'está', 'tiene', 'puede', 'quiere', 'va', 'hay'].includes(t))) {
      maxG = 3;
    } else if (tokens.some((t) => ['son', 'están', 'tienen', 'pueden', 'quieren', 'van', 'estamos', 'somos', 'tenemos'].includes(t))) {
      maxG = 4;
    }
  }

  if (hasBoundaryMatch('(?:es|son|fue|fueron|ha sido|han sido|será|serán|debe ser|deben ser)\\s+[a-záéíóúüñ]+(?:ado|ada|ados|adas|ido|ida|idos|idas|to|ta|tos|tas|cho|cha)', low)) {
    maxG = Math.max(maxG, 16);
  }

  return maxG;
}

function lookupWordStage(tok) {
  if (FUNCTION_WORDS_S1.has(tok) || tok.length <= 2) return 1;
  if (WORD_STAGE_LEXICON.has(tok)) return WORD_STAGE_LEXICON.get(tok);
  const candidates = [];
  if (tok.endsWith('ces') && tok.length > 4) candidates.push(`${tok.slice(0, -3)}z`);
  if (tok.endsWith('es') && tok.length > 4) candidates.push(tok.slice(0, -2));
  if (tok.endsWith('s') && tok.length > 3) candidates.push(tok.slice(0, -1));
  if (tok.endsWith('a') && tok.length > 3) candidates.push(`${tok.slice(0, -1)}o`);
  if (tok.endsWith('as') && tok.length > 4) candidates.push(`${tok.slice(0, -2)}o`);
  if (tok.endsWith('os') && tok.length > 4) candidates.push(`${tok.slice(0, -2)}o`);
  for (const c of candidates) {
    if (WORD_STAGE_LEXICON.has(c)) return WORD_STAGE_LEXICON.get(c);
  }
  return 0;
}

export function classifySpanishStage({
  spanishText,
  entryType = 'WORD',
  defaultDifficulty = 'MEDIUM',
  categoryName = 'بدون دسته',
  grammarRole = null,
} = {}) {
  const es = cleanSpanishText(spanishText);
  if (!es) return null;

  const low = es.toLowerCase();
  const coreNoArt = stripLeadingArticle(low);
  const firstVar = stripLeadingArticle(firstSlashVariant(coreNoArt));
  const tokens = tokenizeWords(es);
  const coreTokens = tokenizeWords(coreNoArt);
  const nTok = tokens.length;
  if (nTok === 0) return null;

  const diff = defaultDifficulty || 'MEDIUM';
  const etype = entryType || 'WORD';
  const catName = categoryName || 'بدون دسته';
  const role = grammarRole || null;

  const isTechDriving = TECH_DRIVING_WORDS.some((w) => containsWholePhrase(low, w)) ||
    hasBoundaryMatch('ángulos?\\s+muertos?', low);
  const isTechMedical = TECH_MEDICAL_WORDS.some((w) => containsWholePhrase(low, w)) ||
    containsPrefixPhrase(low, 'bronquio') ||
    containsPrefixPhrase(low, 'hemorragia');
  const isProverb = PROVERBS_REFRANES.some((p) => low.includes(p));
  const isSlangIdiom = (catName === 'اصطلاح' && !isProverb && nTok <= 7) ||
    IDIOMS_SLANG_STAGE17.some((idi) => containsWholePhrase(low, idi));
  const isColloc16 = COLLOCATIONS_STAGE16.some((col) => containsWholePhrase(low, col));

  if (isProverb) return 19;

  for (const cand of [low, coreNoArt, firstVar]) {
    if (STAGE1_CORE.has(cand)) return 1;
    if (STAGE2_LEXICON.has(cand)) return 2;
    if (STAGE3_LEXICON.has(cand)) return 3;
    if (STAGE4_LEXICON.has(cand)) return 4;
    if (STAGE5_LEXICON.has(cand)) return 5;
    if (STAGE6_LEXICON.has(cand)) return 6;
    if (STAGE7_LEXICON.has(cand)) return 7;
    if (STAGE8_LEXICON.has(cand)) return 8;
  }

  const gStage = detectSpanishGrammarStage(es, role);

  if (nTok === 1 && isSpanishInfinitive(coreNoArt)) {
    if (CORE_INFINITIVE_STAGES.has(coreNoArt)) return CORE_INFINITIVE_STAGES.get(coreNoArt);
    if (isTechDriving || isTechMedical) return 20;
    if (diff === 'EASY') return 2;
    if (diff === 'MEDIUM') return catName === 'افعال پایه' ? 5 : 6;
    if (diff === 'HARD') return 11;
    return 18;
  }

  if (low.includes('/')) {
    const slashParts = low.split('/').map((p) => p.trim()).filter(Boolean);
    if (slashParts.length > 0 && slashParts.every((p) => isSpanishInfinitive(p))) {
      if (diff === 'EASY') return 3;
      if (diff === 'MEDIUM') return 5;
      if (diff === 'HARD') return 11;
      return 18;
    }
  }

  if (isTechDriving || isTechMedical) {
    if (gStage >= 15) return diff === 'VERY_HARD' ? Math.max(gStage, 20) : 15;
    if (nTok <= 4 || diff === 'VERY_HARD' || hasBoundaryMatch('se\\s+(?:debe|prohíbe|considera|denomina|define|utiliza)', low)) {
      return 20;
    }
    return nTok >= 3 ? 15 : 14;
  }

  if (isSlangIdiom) return 17;
  if (isColloc16) return gStage < 17 ? Math.max(16, gStage) : gStage;

  if (etype === 'WORD' || (nTok <= 2 && gStage === 0)) {
    if (gStage >= 7) return gStage;
    if (nTok === 1 && FORMAL_IMPERATIVE_WORDS.has(tokens[0])) return 14;
    if (role === 'VERB' && !isSpanishInfinitive(firstVar)) {
      if (/(?:ar|er|ir)(?:me|te|se|lo|la|los|las|nos|os)$/.test(firstVar)) {
        return (diff === 'EASY' || diff === 'MEDIUM') ? 6 : 12;
      }
      return (diff === 'EASY' || diff === 'MEDIUM') ? 5 : 12;
    }

    if (diff === 'VERY_HARD') {
      if (['غذا', 'وسایل خانه', 'خانواده', 'مکالمه روزمره'].includes(catName)) return 17;
      if (['حمل و نقل', 'بدن و پزشکی'].includes(catName)) return 20;
      return 18;
    }
    if (diff === 'EASY') {
      if (['مکالمه روزمره', 'اعداد و تاریخ', 'غذا', 'خانواده'].includes(catName)) return 2;
      if (['حمل و نقل', 'بدن و پزشکی', 'وسایل خانه'].includes(catName)) return 3;
      return 4;
    }
    if (diff === 'MEDIUM') {
      if (['مکالمه روزمره', 'اعداد و تاریخ'].includes(catName)) return 4;
      if (['غذا', 'خانواده', 'وسایل خانه'].includes(catName)) return 6;
      if (['سفر و ورزش', 'کار و شغل'].includes(catName)) return 7;
      if (['بدن و پزشکی', 'حمل و نقل'].includes(catName)) return 5;
      if (role === 'ADJECTIVE') return 8;
      return 6;
    }
    if (['غذا', 'وسایل خانه', 'خانواده', 'مکالمه روزمره'].includes(catName)) return 10;
    if (['عمومی', 'بدون دسته', 'اعداد و تاریخ', 'افعال پایه'].includes(catName)) return 11;
    if (['کار و شغل', 'سفر و ورزش', 'بدن و پزشکی'].includes(catName)) return 12;
    if (catName === 'حمل و نقل') return 14;
    return 11;
  }

  let hardestWordStage = 0;
  let unknownContentWords = 0;
  for (const tok of coreTokens) {
    if (FUNCTION_WORDS_S1.has(tok) || tok.length <= 2) continue;
    const ws = lookupWordStage(tok);
    if (ws > 0) {
      if (ws > hardestWordStage) hardestWordStage = ws;
    } else {
      unknownContentWords += 1;
    }
  }

  if (/^(?:añadir|poner|cortar|mezclar|freír|hervir|lavar|limpiar|apagar|encender|alquilar|cambiar|actualizar|apoyar)(?:$|[^a-záéíóúüñ0-9])/.test(low) &&
      nTok <= 4 && ['EASY', 'MEDIUM', 'HARD'].includes(diff)) {
    if (diff === 'EASY' || diff === 'MEDIUM' || catName === 'افعال پایه') {
      return Math.max(6, gStage, hardestWordStage);
    }
  }

  if ((low.startsWith('buenos días') || low.startsWith('buenas tardes') || low.startsWith('buenas noches')) && nTok <= 6 && gStage <= 5) {
    return nTok <= 4 ? 2 : 3;
  }

  const hasComplexRel = ['el cual', 'la cual', 'los cuales', 'cuyo', 'cuya', 'cuyos', 'cuyas', 'a través de', 'sin embargo', 'a pesar de', 'mientras que', 'a medida que']
    .some((phr) => containsWholePhrase(low, phr));

  let baseStage;
  if (gStage >= 13) {
    baseStage = gStage;
  } else if (gStage >= 7 && gStage <= 12) {
    baseStage = gStage;
  } else if (gStage >= 2 && gStage <= 5 && unknownContentWords === 0 && hardestWordStage > 0 && nTok <= 8 && diff !== 'VERY_HARD') {
    baseStage = Math.max(gStage, hardestWordStage);
  } else if (catName === 'حمل و نقل' && (diff === 'HARD' || diff === 'VERY_HARD')) {
    if (nTok <= 4 && diff === 'HARD') {
      baseStage = 14;
    } else {
      baseStage = gStage < 15 ? 15 : gStage;
    }
  } else if (diff === 'EASY') {
    baseStage = Math.max(gStage, nTok <= 4 ? 3 : 5);
  } else if (diff === 'MEDIUM') {
    if (nTok <= 4) {
      const catDefault = catName === 'مکالمه روزمره' ? 4 : (['غذا', 'وسایل خانه', 'خانواده', 'افعال پایه'].includes(catName) ? 6 : 7);
      baseStage = Math.max(gStage, catDefault);
    } else if (nTok <= 7) {
      baseStage = Math.max(gStage, 8);
    } else {
      baseStage = Math.max(gStage, 9);
    }
  } else if (diff === 'HARD') {
    if (['کار و شغل', 'بدن و پزشکی'].includes(catName) && nTok >= 3 && hardestWordStage >= 11) {
      baseStage = 15;
    } else if (gStage >= 2 && hardestWordStage > 0 && unknownContentWords <= 1 && nTok <= 7) {
      baseStage = Math.max(gStage, hardestWordStage, nTok >= 5 ? 8 : 6);
    } else if (nTok <= 4) {
      baseStage = ['غذا', 'وسایل خانه', 'خانواده'].includes(catName)
        ? 10
        : (['سفر و ورزش', 'کار و شغل', 'بدن و پزشکی'].includes(catName) ? 12 : 13);
    } else if (nTok <= 9) {
      baseStage = 13;
    } else {
      baseStage = 16;
    }
  } else {
    if (catName === 'اصطلاح') {
      baseStage = nTok >= 8 ? 19 : 17;
    } else if (['حمل و نقل', 'بدن و پزشکی'].includes(catName)) {
      baseStage = 20;
    } else if (['مکالمه روزمره', 'غذا', 'وسایل خانه', 'خانواده'].includes(catName)) {
      baseStage = 17;
    } else {
      baseStage = 18;
    }
  }

  let finalStage = Math.max(baseStage, hardestWordStage);
  if (nTok >= 11 && (hasComplexRel || (gStage >= 10 && diff === 'VERY_HARD') || (nTok >= 14 && gStage >= 10))) {
    finalStage = Math.max(finalStage, 19);
  }
  return Math.max(1, Math.min(20, Math.trunc(finalStage)));
}
