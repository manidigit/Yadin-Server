import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const SEED_JSON_PATH = path.join(ROOT, 'android-reference/app/src/main/assets/seed/vocabulary_seed.json');
const SEED_GZ_PATH = path.join(ROOT, 'android-reference/seed/vocabulary_seed.json.gz');
const MANIFEST_PATH = path.join(ROOT, 'android-reference/seed/seed_manifest.json');

const NEW_REVISION = 125;
const NEW_VERSION = '13307_v3.0.0';
const TODAY = '2026-12-07';

function deterministicUuid(key) {
  const hash = crypto.createHash('sha256').update(key).digest();
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function stripAccents(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function normalizeSpanish(str) {
  return (str || '')
    .trim()
    .toLowerCase()
    .replace(/[¡!¿?.,;:()\[\]"'«»—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeSpanish(str) {
  const norm = normalizeSpanish(str);
  if (!norm) return [];
  return norm.split(' ').filter(Boolean);
}

function normalizePersian(str) {
  return (str || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[،؛.!؟«»"'ـ\u200c]/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const SPANISH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a',
  'en', 'con', 'por', 'para', 'sin', 'sobre', 'entre', 'hacia', 'hasta', 'desde',
  'y', 'e', 'o', 'u', 'que', 'se', 'me', 'te', 'le', 'nos', 'os', 'les', 'lo',
  'mi', 'tu', 'su', 'mis', 'tus', 'sus', 'yo', 'tú', 'él', 'ella', 'nosotros',
  'vosotros', 'ellos', 'ellas', 'usted', 'ustedes', 'es', 'son', 'soy', 'eres',
  'está', 'están', 'estoy', 'estás', 'hay', 'muy', 'más', 'menos', 'tan', 'como',
  'pero', 'si', 'sí', 'no', 'ni', 'ya', 'este', 'esta', 'esto', 'estos', 'estas',
  'ese', 'esa', 'eso', 'esos', 'esas', 'aquel', 'aquella', 'qué', 'quién', 'cómo',
  'dónde', 'cuándo', 'cuánto', 'cual', 'cuál'
]);

const NEGATIVE_EXCLUSIONS = new Set([
  'de nada', 'por nada', 'no obstante', 'no solo', 'más o menos',
  'nada más', 'sin embargo', 'ni idea', 'para nada'
]);

const NEGATIVE_ES_REGEX = /(?:^|[^\p{L}])(no|nunca|jamás|tampoco|nada|nadie|ningún|ninguna|ninguno|ni)(?=$|[^\p{L}])/iu;
const NEGATIVE_FA_REGEX = /(?:^|\s)(نمی|نه|نیست|نیستم|نیستی|نیستیم|نیستید|نیستند|ندارد|ندارم|نداری|نداریم|ندارند|نبود|نباید|نخواهد|نشده|نشود|هرگز|هیچ)/u;

const NON_VERB_FA_SUFFIX_WORDS = new Set([
  'بدن', 'گردن', 'لندن', 'آهن', 'روشن', 'کودن', 'دامن', 'سوزن', 'میهن', 'چمن',
  'پیرهن', 'آستین', 'دشمن', 'سخن', 'خرمن', 'مدفن', 'کفن', 'مخزن', 'روغن', 'ناخن',
  'کاهن', 'معدن', 'گلشن', 'جشن', 'زندان', 'دندان', 'نان', 'جان', 'ایران', 'آلمان',
  'ارزن', 'روان', 'زبان', 'باران', 'توفان', 'طوفان', 'تابستان', 'زمستان', 'بهار',
  'پاییز', 'دهان', 'جهان', 'زمان', 'مکان', 'آسمان', 'درمان', 'فرمان', 'قرآن',
  'جوان', 'استخوان', 'پشتیبان', 'نگهبان', 'میزبان', 'مهمان', 'حیوان', 'کاروان',
  'ستون', 'قانون', 'ممنون', 'مظنون', 'مجنون', 'خون', 'پوستین', 'آفرین', 'ماشین',
  'زمین', 'آستین', 'شیرین', 'سنگین', 'رنگین', 'غمگین', 'ننگین', 'پایین', 'بالین',
  'پشمالو', 'پنجشنبه', 'تلفن', 'آنتن', 'روتن', 'بتن', 'کتان', 'متن', 'وطن', 'فتن',
  'خرمن', 'مومن', 'کودن', 'لادن', 'معدن', 'راه‌آهن', 'سوزن', 'روغن', 'چدن', 'لگن',
  'مخزن', 'پناهگاه', 'ایستادن'
]);

const VERB_CAT_ID = 'e250e0a0-17d4-45b3-8098-bc15d8182ec1';

const NON_VERB_ES_INFINITIVE_LIKE = new Set([
  'mar', 'par', 'bar', 'lugar', 'hogar', 'altar', 'azúcar', 'dólar', 'collar',
  'ejemplar', 'familiar', 'popular', 'regular', 'similar', 'particular', 'solar',
  'lunar', 'polar', 'escolar', 'militar', 'celular', 'circular', 'muscular',
  'mujer', 'poder', 'placer', 'taller', 'chofer', 'líder', 'cáncer', 'carácter',
  'aire', 'aire libre', 'ayer', 'ser', 'porvenir', 'souvenir', 'elixír', 'elixir',
  'zafiro', 'imperio', 'cuaderno', 'invierno', 'infierno', 'gobierno', 'cuerno',
  'tierno', 'eterno', 'externo', 'interno', 'moderno', 'color', 'dolor', 'calor',
  'amor', 'temor', 'humor', 'favor', 'sabor', 'valor', 'motor', 'doctor', 'pintor',
  'actor', 'autor', 'director', 'profesor', 'escritor', 'lector', 'conductor',
  'ordenador', 'refrigerador', 'ventilador', 'computador', 'despertador', 'ascensor',
  'exterior', 'interior', 'superior', 'inferior', 'anterior', 'posterior', 'mayor',
  'menor', 'mejor', 'peor', 'flor', 'señor', 'error', 'horror', 'terror', 'sudor',
  'rumor', 'factor', 'sector', 'editor', 'sensor', 'tractor', 'tenedor', 'comedor',
  'corredor', 'alrededor', 'emperador', 'borrador', 'radiador', 'aspirador',
  'marcador', 'secador', 'cargador', 'trabajador', 'ganador', 'jugador', 'comprador',
  'vendedor', 'nadador', 'espectador', 'colaborador', 'administrador', 'computadora',
  'estrella', 'mariposa', 'nariz', 'collar', 'pulgar', 'paladar', 'calamar', 'radar',
  'bazar', 'azar', 'caviar', 'manjar', 'pesar', 'andar', 'estar'
]);

const KNOWN_ADVERBS = new Set([
  'siempre', 'nunca', 'jamás', 'tampoco', 'también', 'aquí', 'acá', 'ahí', 'allí',
  'allá', 'hoy', 'ayer', 'mañana', 'ahora', 'luego', 'después', 'antes', 'pronto',
  'tarde', 'temprano', 'todavía', 'aún', 'ya', 'muy', 'mucho', 'poco', 'bastante',
  'demasiado', 'casi', 'más', 'menos', 'bien', 'mal', 'mejor', 'peor', 'despacio',
  'deprisa', 'rápido', 'lento', 'cerca', 'lejos', 'arriba', 'abajo', 'encima',
  'debajo', 'delante', 'detrás', 'dentro', 'fuera', 'adentro', 'afuera', 'quizás',
  'quizá', 'acaso', 'además', 'entonces', 'así', 'solo', 'sólo', 'apenas', 'incluso',
  'sobre todo', 'tal vez', 'a veces', 'de repente', 'por supuesto'
]);

const KNOWN_ADJECTIVES = new Set([
  'bueno', 'buena', 'malo', 'mala', 'grande', 'pequeño', 'pequeña', 'nuevo', 'nueva',
  'viejo', 'vieja', 'joven', 'alto', 'alta', 'bajo', 'baja', 'largo', 'larga',
  'corto', 'corta', 'fácil', 'difícil', 'feliz', 'triste', 'contento', 'contenta',
  'alegre', 'rápido', 'rápida', 'lento', 'lenta', 'caliente', 'frío', 'fría',
  'tibio', 'tibia', 'rico', 'rica', 'pobre', 'bonito', 'bonita', 'hermoso', 'hermosa',
  'lindo', 'linda', 'feo', 'fea', 'fuerte', 'débil', 'duro', 'dura', 'blando',
  'blanda', 'suave', 'áspero', 'áspera', 'lleno', 'llena', 'vacío', 'vacía',
  'abierto', 'abierta', 'cerrado', 'cerrada', 'limpio', 'limpia', 'sucio', 'sucia',
  'claro', 'clara', 'oscuro', 'oscura', 'caro', 'cara', 'barato', 'barata',
  'cierto', 'cierta', 'falso', 'falsa', 'verdadero', 'verdadera', 'posible',
  'imposible', 'necesario', 'necesaria', 'importante', 'interesante', 'aburrido',
  'aburrida', 'cansado', 'cansada', 'enfermo', 'enferma', 'sano', 'sana',
  'despierto', 'despierta', 'dormido', 'dormida', 'casado', 'casada', 'soltero',
  'soltera', 'dulce', 'amargo', 'amarga', 'salado', 'salada', 'agrio', 'agria',
  'picante', 'seco', 'seca', 'mojado', 'mojada', 'húmedo', 'húmeda', 'pesado',
  'pesada', 'ligero', 'ligera', 'liviano', 'liviana', 'ancho', 'ancha', 'estrecho',
  'estrecha', 'angosto', 'angosta', 'grueso', 'gruesa', 'delgado', 'delgada',
  'gordo', 'gorda', 'flaco', 'flaca', 'valiente', 'cobarde', 'generoso', 'generosa',
  'tacaño', 'tacaña', 'inteligente', 'tonto', 'tonta', 'listo', 'lista', 'amable',
  'simpático', 'simpática', 'antipático', 'antipática', 'educado', 'educada',
  'tranquilo', 'tranquila', 'nervioso', 'nerviosa', 'seguro', 'segura', 'inseguro',
  'peligroso', 'peligrosa', 'cómodo', 'cómoda', 'incómodo', 'incómoda', 'útil',
  'inútil', 'capaz', 'incapaz', 'correcto', 'correcta', 'incorrecto', 'incorrecta',
  'normal', 'anormal', 'legal', 'ilegal', 'justo', 'justa', 'injusto', 'injusta',
  'rojo', 'roja', 'azul', 'verde', 'amarillo', 'amarilla', 'blanco', 'blanca',
  'negro', 'negra', 'gris', 'marrón', 'naranja', 'morado', 'morada', 'rosa',
  'primer', 'primero', 'primera', 'último', 'última', 'próximo', 'próxima',
  'anterior', 'siguiente', 'solo', 'sola', 'junto', 'junta', 'igual', 'diferente',
  'distinto', 'distinta', 'mismo', 'misma', 'otro', 'otra', 'propio', 'propia'
]);

function isPersianVerbPhrase(faList) {
  for (const raw of faList) {
    const fa = normalizePersian(raw);
    const words = fa.split(' ').filter(Boolean);
    const last = words[words.length - 1] || '';
    if (!last) continue;
    if (NON_VERB_FA_SUFFIX_WORDS.has(last)) continue;
    if (/(?:دن|تن)$/.test(last) && last.length >= 4) {
      return true;
    }
  }
  return false;
}

function isSpanishInfinitive(normEs) {
  if (!normEs || normEs.includes(' ')) return false;
  if (NON_VERB_ES_INFINITIVE_LIKE.has(normEs) && normEs !== 'ser' && normEs !== 'estar' && normEs !== 'andar') {
    return false;
  }
  return /(?:ar|er|ir|ír|arse|erse|irse)$/.test(normEs) && normEs.length >= 2;
}

function classifyConcept(concept, esList, faList) {
  const rawEs = (esList[0] || '').trim();
  const normEs = normalizeSpanish(rawEs);
  const tokens = normEs ? normEs.split(' ') : [];
  const faJoined = faList.map(normalizePersian).join(' | ');

  // 1. Negative classification
  let isNegative = false;
  if (!NEGATIVE_EXCLUSIONS.has(normEs)) {
    const hasNegEs = NEGATIVE_ES_REGEX.test(rawEs);
    const hasNegFa = NEGATIVE_FA_REGEX.test(faJoined);
    if (hasNegEs && (tokens.length > 1 || normEs === 'no' || normEs === 'nunca' || normEs === 'jamás' || normEs === 'tampoco' || normEs === 'nada' || normEs === 'nadie')) {
      isNegative = true;
    } else if (hasNegEs && hasNegFa) {
      isNegative = true;
    } else if (tokens.length >= 2 && /^(no|nunca|jamás|tampoco|ni|sin)\b/i.test(normEs) && hasNegFa) {
      isNegative = true;
    }
  }

  // 2. Grammar role classification
  let grammarRole = 'OTHER';
  if (concept.entryType === 'SENTENCE') {
    grammarRole = 'EXPRESSION';
  } else if (concept.entryType === 'PHRASE') {
    if (tokens.length === 2 && /^(el|la|los|las|un|una|unos|unas)$/.test(tokens[0])) {
      grammarRole = 'NOUN';
    } else if (tokens.length === 2 && /^(no|me|te|se|nos)$/.test(tokens[0]) && isPersianVerbPhrase(faList)) {
      grammarRole = 'VERB';
    } else {
      grammarRole = 'EXPRESSION';
    }
  } else {
    // WORD
    const firstTok = tokens[0] || '';
    const isVerbCat = concept.categoryId === VERB_CAT_ID;
    const persianVerb = isPersianVerbPhrase(faList);
    if (
      (isSpanishInfinitive(normEs) && (isVerbCat || persianVerb || ['ser', 'estar', 'ir', 'ver', 'dar'].includes(normEs))) ||
      (isVerbCat && persianVerb)
    ) {
      grammarRole = 'VERB';
    } else if (KNOWN_ADVERBS.has(normEs) || (firstTok.endsWith('mente') && firstTok.length > 6)) {
      grammarRole = 'ADVERB';
    } else if (
      KNOWN_ADJECTIVES.has(normEs) ||
      (/(?:oso|osa|able|ible|ivo|iva|ante|ente)$/.test(firstTok) && !persianVerb && !/(?:presidente|estudiante|cliente|agente|paciente|serpiente|diente|puente|fuente|mente|gente)$/.test(firstTok))
    ) {
      grammarRole = 'ADJECTIVE';
    } else if (
      /(?:ción|sión|dad|tad|miento|eza|anza|encia|ancia|ismo|ista|ura|ería)$/.test(firstTok) ||
      concept.categoryId === '5b212ca4-8e95-49bd-b9b0-9ab422ffdfec' || // body/med
      concept.categoryId === '476656a7-5638-4b73-9b7c-f44e17fae6ae' || // food
      concept.categoryId === '883ee2e9-039c-423a-9211-380862f09d99' || // home items
      concept.categoryId === '5c5103c7-3de0-44cb-9b16-c780ff8ca59d'    // family
    ) {
      grammarRole = 'NOUN';
    } else if (persianVerb) {
      grammarRole = 'VERB';
    } else {
      grammarRole = 'NOUN';
    }
  }

  return { grammarRole, isNegative };
}

// Irregular Spanish forms -> infinitive
const IRREGULAR_TO_INF = new Map([
  // ser
  ...['soy','eres','es','somos','sois','son','era','eras','éramos','eran','fui','fuiste','fue','fuimos','fueron','seré','serás','será','seremos','serán','sería','sea','seas','seamos','sean','sido','siendo'].map(f => [f, 'ser']),
  // estar
  ...['estoy','estás','está','estamos','estáis','están','estaba','estabas','estábamos','estaban','estuve','estuviste','estuvo','estuvimos','estuvieron','estaré','estará','estaremos','estarán','estaría','esté','estés','estemos','estén','estado','estando'].map(f => [f, 'estar']),
  // ir
  ...['voy','vas','va','vamos','vais','van','iba','ibas','íbamos','iban','fue','fuiste','fuimos','fueron','iré','irás','irá','iremos','irán','iría','vaya','vayas','vayamos','vayan','ido','yendo','ve'].map(f => [f, 'ir']),
  // tener
  ...['tengo','tienes','tiene','tenemos','tenéis','tienen','tenía','tenías','tenían','tuve','tuviste','tuvo','tuvimos','tuvieron','tendré','tendrás','tendrá','tendremos','tendrán','tendría','tenga','tengas','tengamos','tengan','tenido','teniendo','ten'].map(f => [f, 'tener']),
  // hacer
  ...['hago','haces','hace','hacemos','hacéis','hacen','hacía','hacías','hacían','hice','hiciste','hizo','hicimos','hicieron','haré','harás','hará','haremos','harán','haría','haga','hagas','hagamos','hagan','hecho','haciendo','haz'].map(f => [f, 'hacer']),
  // poder
  ...['puedo','puedes','puede','podemos','podéis','pueden','podía','pude','pudiste','pudo','pudimos','pudieron','podré','podrá','podremos','podrán','podría','pueda','puedas','puedan','podido','pudiendo'].map(f => [f, 'poder']),
  // querer
  ...['quiero','quieres','quiere','queremos','queréis','quieren','quería','quise','quisiste','quiso','quisimos','quisieron','querré','querrá','querremos','querrán','querría','quiera','quieras','quieran','querido','queriendo'].map(f => [f, 'querer']),
  // decir
  ...['digo','dices','dice','decimos','decís','dicen','decía','dije','dijiste','dijo','dijimos','dijeron','diré','dirá','diremos','dirán','diría','diga','digas','digan','dicho','diciendo','di'].map(f => [f, 'decir']),
  // venir
  ...['vengo','vienes','viene','venimos','venís','vienen','venía','vine','viniste','vino','vinimos','vinieron','vendré','vendrá','vendremos','vendrán','vendría','venga','vengas','vengan','venido','viniendo','ven'].map(f => [f, 'venir']),
  // saber
  ...['sé','sabes','sabe','sabemos','sabéis','saben','sabía','supe','supiste','supo','supimos','supieron','sabré','sabrá','sabremos','sabrán','sabría','sepa','sepas','sepan','sabido','sabiendo'].map(f => [f, 'saber']),
  // poner
  ...['pongo','pones','pone','ponemos','ponéis','ponen','ponía','puse','pusiste','puso','pusimos','pusieron','pondré','pondrá','pondremos','pondrán','pondría','ponga','pongas','pongan','puesto','poniendo','pon'].map(f => [f, 'poner']),
  // salir
  ...['salgo','sales','sale','salimos','salís','salen','salía','salí','saliste','salió','salimos','salieron','saldré','saldrá','saldremos','saldrán','saldría','salga','salgas','salgan','salido','saliendo','sal'].map(f => [f, 'salir']),
  // ver
  ...['veo','ves','ve','vemos','veis','ven','veía','vi','viste','vio','vimos','vieron','veré','verá','veremos','verán','vería','vea','veas','vean','visto','viendo'].map(f => [f, 'ver']),
  // dar
  ...['doy','das','da','damos','dais','dan','daba','di','diste','dio','dimos','dieron','daré','dará','daremos','darán','daría','dé','des','demos','den','dado','dando'].map(f => [f, 'dar']),
  // haber
  ...['he','has','ha','hay','hemos','habéis','han','había','hube','hubo','habrá','habría','haya','habido','habiendo'].map(f => [f, 'haber']),
  // dormir / morir / volver / encontrar / contar / empezar / entender / pensar / sentir / pedir / seguir / conocer
  ...['duermo','duermes','duerme','duermen','dormí','durmió','durmieron','durmiendo','dormido'].map(f => [f, 'dormir']),
  ...['muero','mueres','muere','mueren','murió','murieron','muriendo','muerto'].map(f => [f, 'morir']),
  ...['vuelvo','vuelves','vuelve','vuelven','vuelto','volviendo'].map(f => [f, 'volver']),
  ...['encuentro','encuentras','encuentra','encuentran'].map(f => [f, 'encontrar']),
  ...['cuento','cuentas','cuenta','cuentan'].map(f => [f, 'contar']),
  ...['empiezo','empiezas','empieza','empiezan'].map(f => [f, 'empezar']),
  ...['entiendo','entiendes','entiende','entendemos','entienden'].map(f => [f, 'entender']),
  ...['pienso','piensas','piensa','piensan'].map(f => [f, 'pensar']),
  ...['siento','sientes','siente','sienten'].map(f => [f, 'sentir']),
  ...['pido','pides','pide','piden'].map(f => [f, 'pedir']),
  ...['sigo','sigues','sigue','siguen'].map(f => [f, 'seguir']),
  ...['conozco','conoces','conoce','conocen'].map(f => [f, 'conocer']),
  ...['leo','lees','lee','leemos','leen','leyó','leyendo','leído'].map(f => [f, 'leer']),
  ...['creo','crees','cree','creemos','creen','creyó','creyendo','creído'].map(f => [f, 'creer']),
  ...['oigo','oyes','oye','oímos','oyen','oyó','oyendo','oído'].map(f => [f, 'oír']),
  ...['traigo','traes','trae','traemos','traen','traje','trajo','traído','trayendo'].map(f => [f, 'traer'])
]);

function generateRegularForms(inf) {
  const forms = [];
  let base = inf;
  let isRefl = false;
  if (inf.endsWith('se')) {
    isRefl = true;
    base = inf.slice(0, -2);
  }
  const type = base.endsWith('ar') ? 'ar' : base.endsWith('er') ? 'er' : (base.endsWith('ir') || base.endsWith('ír')) ? 'ir' : null;
  if (!type || base.length < 3) return forms;
  const stem = base.slice(0, -2);
  if (type === 'ar') {
    for (const s of ['o','as','a','amos','áis','an','é','aste','ó','aron','aba','abas','ábamos','aban','aré','arás','ará','aremos','arán','aría','ado','ando','e','es','emos','en']) {
      forms.push(stem + s);
    }
  } else if (type === 'er') {
    for (const s of ['o','es','e','emos','éis','en','í','iste','ió','ieron','ía','ías','íamos','ían','eré','erás','erá','eremos','erán','ería','ido','iendo','a','as','amos','an']) {
      forms.push(stem + s);
    }
  } else {
    for (const s of ['o','es','e','imos','ís','en','í','iste','ió','ieron','ía','ías','íamos','ían','iré','irás','irá','iremos','irán','iría','ido','iendo','a','as','amos','an']) {
      forms.push(stem + s);
    }
  }
  if (isRefl) forms.push(base);
  return forms;
}

const CURATED_SYNONYMS = [
  ['empezar', 'comenzar'],
  ['acabar', 'terminar', 'finalizar'],
  ['bonito', 'hermoso', 'lindo', 'bello'],
  ['coche', 'auto', 'automóvil', 'carro'],
  ['dinero', 'efectivo'],
  ['trabajo', 'empleo', 'labor'],
  ['casa', 'hogar', 'vivienda'],
  ['rápido', 'veloz'],
  ['fácil', 'sencillo', 'simple'],
  ['difícil', 'complicado', 'duro'],
  ['contento', 'feliz', 'alegre'],
  ['miedo', 'temor', 'susto'],
  ['enojo', 'ira', 'rabia', 'enfado'],
  ['mirar', 'observar', 'ver'],
  ['escuchar', 'oír'],
  ['responder', 'contestar'],
  ['ayudar', 'auxiliar', 'asistir'],
  ['necesitar', 'requerir'],
  ['desear', 'querer'],
  ['caminar', 'andar', 'pasear'],
  ['hablar', 'conversar', 'charlar'],
  ['profesor', 'maestro', 'docente'],
  ['médico', 'doctor'],
  ['estudiante', 'alumno'],
  ['cuarto', 'habitación', 'dormitorio'],
  ['pelo', 'cabello'],
  ['cara', 'rostro'],
  ['enviar', 'mandar'],
  ['regresar', 'volver'],
  ['entender', 'comprender'],
  ['enojarse', 'enfadarse'],
  ['tienda', 'almacén', 'comercio'],
  ['boleto', 'billete', 'entrada'],
  ['computadora', 'ordenador'],
  ['teléfono', 'celular', 'móvil'],
  ['lentes', 'gafas', 'anteojos'],
  ['comida', 'alimento'],
  ['pequeño', 'chico', 'diminuto'],
  ['grande', 'enorme', 'inmenso'],
  ['caro', 'costoso'],
  ['barato', 'económico'],
  ['tranquilo', 'calmado', 'sereno'],
  ['inteligente', 'listo', 'astuto'],
  ['raro', 'extraño'],
  ['cierto', 'verdadero'],
  ['viejo', 'antiguo', 'anciano'],
  ['moderno', 'actual'],
  ['limpio', 'aseado'],
  ['cansado', 'agotado'],
  ['elegir', 'escoger', 'seleccionar'],
  ['comprar', 'adquirir'],
  ['crear', 'inventar'],
  ['mostrar', 'enseñar'],
  ['guardar', 'almacenar'],
  ['buscar', 'indagar'],
  ['hallar', 'encontrar'],
  ['olvidar', 'descuidar'],
  ['recordar', 'acordarse'],
  ['preguntar', 'cuestionar'],
  ['saltar', 'brincar'],
  ['llamar', 'nombrar'],
  ['suceso', 'evento', 'acontecimiento'],
  ['camino', 'sendero', 'ruta']
];

const CURATED_ANTONYMS = [
  ['bueno', 'malo'], ['grande', 'pequeño'], ['alto', 'bajo'], ['largo', 'corto'],
  ['nuevo', 'viejo'], ['joven', 'viejo'], ['fácil', 'difícil'], ['rápido', 'lento'],
  ['caliente', 'frío'], ['claro', 'oscuro'], ['lleno', 'vacío'], ['abierto', 'cerrado'],
  ['limpio', 'sucio'], ['rico', 'pobre'], ['fuerte', 'débil'], ['duro', 'blando'],
  ['caro', 'barato'], ['feliz', 'triste'], ['alegre', 'triste'], ['contento', 'triste'],
  ['verdad', 'mentira'], ['amor', 'odio'], ['paz', 'guerra'], ['vida', 'muerte'],
  ['día', 'noche'], ['luz', 'oscuridad'], ['principio', 'fin'], ['inicio', 'fin'],
  ['entrada', 'salida'], ['pregunta', 'respuesta'], ['amigo', 'enemigo'],
  ['ganar', 'perder'], ['comprar', 'vender'], ['dar', 'recibir'], ['abrir', 'cerrar'],
  ['empezar', 'terminar'], ['comenzar', 'terminar'], ['entrar', 'salir'],
  ['subir', 'bajar'], ['ir', 'venir'], ['llegar', 'salir'], ['nacer', 'morir'],
  ['reír', 'llorar'], ['amar', 'odiar'], ['recordar', 'olvidar'],
  ['encender', 'apagar'], ['construir', 'destruir'], ['aceptar', 'rechazar'],
  ['preguntar', 'responder'], ['despertar', 'dormir'], ['sentarse', 'levantarse'],
  ['siempre', 'nunca'], ['mucho', 'poco'], ['todo', 'nada'], ['todos', 'nadie'],
  ['sí', 'no'], ['bien', 'mal'], ['mejor', 'peor'], ['mayor', 'menor'],
  ['antes', 'después'], ['cerca', 'lejos'], ['dentro', 'fuera'],
  ['arriba', 'abajo'], ['delante', 'detrás'], ['encima', 'debajo'],
  ['temprano', 'tarde'], ['pronto', 'tarde'], ['primero', 'último'],
  ['posible', 'imposible'], ['legal', 'ilegal'], ['justo', 'injusto'],
  ['seguro', 'inseguro'], ['cómodo', 'incómodo'], ['útil', 'inútil'],
  ['capaz', 'incapaz'], ['conocido', 'desconocido'], ['visible', 'invisible'],
  ['necesario', 'innecesario'], ['correcto', 'incorrecto'], ['normal', 'anormal'],
  ['orden', 'desorden'], ['ventaja', 'desventaja'], ['paciencia', 'impaciencia'],
  ['honesto', 'deshonesto'], ['sano', 'enfermo'], ['vivo', 'muerto'],
  ['despierto', 'dormido'], ['casado', 'soltero'], ['dulce', 'amargo'],
  ['seco', 'mojado'], ['pesado', 'ligero'], ['ancho', 'estrecho'],
  ['grueso', 'delgado'], ['gordo', 'flaco'], ['valiente', 'cobarde'],
  ['generoso', 'tacaño'], ['silencio', 'ruido'], ['hablar', 'callar'],
  ['aumentar', 'disminuir'], ['crecer', 'decrecer'], ['llenar', 'vaciar'],
  ['aparecer', 'desaparecer'], ['conectar', 'desconectar'], ['cargar', 'descargar'],
  ['vestirse', 'desvestirse'], ['acordarse', 'olvidarse'], ['unir', 'separar'],
  ['sumar', 'restar'], ['enseñar', 'aprender'], ['prestar', 'pedir prestado'],
  ['permitir', 'prohibir'], ['ayudar', 'molestar'], ['triunfo', 'derrota'],
  ['éxito', 'fracaso'], ['salud', 'enfermedad'], ['riqueza', 'pobreza'],
  ['alegría', 'tristeza'], ['esperanza', 'desesperanza'], ['libertad', 'esclavitud'],
  ['culpable', 'inocente'], ['tranquilo', 'nervioso'], ['moderno', 'antiguo'],
  ['igual', 'diferente'], ['público', 'privado'], ['interior', 'exterior'],
  ['superior', 'inferior'], ['izquierda', 'derecha'], ['norte', 'sur'],
  ['este', 'oeste'], ['verano', 'invierno'], ['calor', 'frío'],
  ['hambre', 'saciedad'], ['sueño', 'vigilia'], ['blanco', 'negro'],
  ['interesante', 'aburrido'], ['simpático', 'antipático'], ['educado', 'maleducado'],
  ['activo', 'pasivo'], ['real', 'falso'], ['verdadero', 'falso'],
  ['cierto', 'falso'], ['frecuente', 'raro'], ['fuerte', 'suave'],
  ['tarde', 'temprano'], ['adelante', 'atrás']
];

function main() {
  console.log('Loading seed...');
  const raw = fs.readFileSync(SEED_JSON_PATH, 'utf8');
  const seed = JSON.parse(raw);

  const concepts = seed.data.concepts || [];
  const contents = seed.data.contents || [];

  const esByConcept = new Map();
  const faByConcept = new Map();
  for (const row of contents) {
    if (row.languageCode === 'es') {
      if (!esByConcept.has(row.conceptId)) esByConcept.set(row.conceptId, []);
      esByConcept.get(row.conceptId).push(row.text);
    } else if (row.languageCode === 'fa') {
      if (!faByConcept.has(row.conceptId)) faByConcept.set(row.conceptId, []);
      faByConcept.get(row.conceptId).push(row.text);
    }
  }

  // Step 1: Classify every concept
  const conceptById = new Map();
  const normEsToConcepts = new Map(); // normalized full spanish -> array of concept objects
  const singleWordEsToConcept = new Map(); // single word (lowercased, stripped punctuation) -> best concept
  const noAccentSingleWordToConcepts = new Map();
  const verbInfToConcept = new Map();
  const roleCounts = {};
  let negativeCount = 0;

  for (const c of concepts) {
    const esList = esByConcept.get(c.id) || [];
    const faList = faByConcept.get(c.id) || [];
    const { grammarRole, isNegative } = classifyConcept(c, esList, faList);
    c.grammarRole = grammarRole;
    c.isNegative = isNegative;
    roleCounts[grammarRole] = (roleCounts[grammarRole] || 0) + 1;
    if (isNegative) negativeCount++;

    conceptById.set(c.id, c);

    const primaryEs = esList[0] || '';
    const normEs = normalizeSpanish(primaryEs);
    c._normEs = normEs;
    c._tokens = tokenizeSpanish(primaryEs);
    c._faNorms = faList.map(normalizePersian).filter(Boolean);

    if (normEs) {
      if (!normEsToConcepts.has(normEs)) normEsToConcepts.set(normEs, []);
      normEsToConcepts.get(normEs).push(c);
    }

    if (c.entryType === 'WORD' && normEs && !normEs.includes(' ')) {
      const existing = singleWordEsToConcept.get(normEs);
      if (!existing || (existing.grammarRole !== 'VERB' && c.grammarRole === 'VERB')) {
        singleWordEsToConcept.set(normEs, c);
      }
      const noAcc = stripAccents(normEs);
      if (!noAccentSingleWordToConcepts.has(noAcc)) noAccentSingleWordToConcepts.set(noAcc, []);
      noAccentSingleWordToConcepts.get(noAcc).push(c);

      if (c.grammarRole === 'VERB' && isSpanishInfinitive(normEs)) {
        if (!verbInfToConcept.has(normEs)) verbInfToConcept.set(normEs, c);
      }
    }
  }

  // Also map "el/la NOUN" to single word fallback if single word isn't present
  for (const c of concepts) {
    if (c._tokens.length === 2 && /^(el|la|los|las|un|una)$/.test(c._tokens[0])) {
      const bare = c._tokens[1];
      if (!singleWordEsToConcept.has(bare)) {
        singleWordEsToConcept.set(bare, c);
      }
    }
  }

  // Build Spanish conjugation -> verb infinitive concept index
  const conjugatedFormToVerbConcept = new Map();
  for (const [form, inf] of IRREGULAR_TO_INF.entries()) {
    const vc = verbInfToConcept.get(inf);
    if (vc) conjugatedFormToVerbConcept.set(form, vc);
  }
  for (const [inf, vc] of verbInfToConcept.entries()) {
    const forms = generateRegularForms(inf);
    for (const f of forms) {
      if (!singleWordEsToConcept.has(f) && !conjugatedFormToVerbConcept.has(f)) {
        conjugatedFormToVerbConcept.set(f, vc);
      }
    }
  }

  // Relation registry with dedupe key
  const relationMap = new Map();
  const relTypeCounts = {};

  function addRelation(sourceId, targetId, relationType, isBidirectional, confidence = 1.0, note = null) {
    if (!sourceId || !targetId || sourceId === targetId) return false;
    // Canonical ordering for bidirectional relations to avoid inverted duplicates
    let s = sourceId;
    let t = targetId;
    if (isBidirectional && s > t) {
      [s, t] = [t, s];
    }
    const key = `${s}|${t}|${relationType}`;
    if (relationMap.has(key)) return false;
    relationMap.set(key, {
      id: deterministicUuid(`rel:${key}`),
      sourceConceptId: s,
      targetConceptId: t,
      relationType,
      isBidirectional,
      confidence,
      source: 'SEED',
      note
    });
    relTypeCounts[relationType] = (relTypeCounts[relationType] || 0) + 1;
    return true;
  }

  // Rule A: NEGATIVE_FORM (one-way: negative concept -> affirmative pair OR main negated verb)
  for (const c of concepts) {
    if (!c.isNegative) continue;
    const toks = c._tokens;
    if (!toks.length) continue;

    // Try removing negation token to match an exact affirmative concept
    const stripped = toks.filter(t => !['no', 'nunca', 'jamás', 'tampoco', 'ni'].includes(t)).join(' ');
    if (stripped && stripped !== c._normEs && normEsToConcepts.has(stripped)) {
      const target = normEsToConcepts.get(stripped).find(x => !x.isNegative && x.id !== c.id);
      if (target) {
        addRelation(c.id, target.id, 'NEGATIVE_FORM', false, 0.96, 'شکل منفی');
      }
    }

    // Look for negated verb right after no/nunca/jamás (or after reflexive pronoun me/te/se/nos/lo/la)
    for (let i = 0; i < toks.length - 1; i++) {
      if (['no', 'nunca', 'jamás', 'tampoco', 'sin'].includes(toks[i])) {
        let j = i + 1;
        if (['me', 'te', 'se', 'nos', 'os', 'lo', 'la', 'le', 'los', 'las', 'les'].includes(toks[j]) && j + 1 < toks.length) {
          j++;
        }
        const cand = toks[j];
        const verbTarget = verbInfToConcept.get(cand) || conjugatedFormToVerbConcept.get(cand);
        if (verbTarget && verbTarget.id !== c.id) {
          addRelation(c.id, verbTarget.id, 'NEGATIVE_FORM', false, 0.9, 'کاربرد منفی فعل');
        }
        break;
      }
    }
  }

  // Rule B: INFLECTED_FORM (one-way: conjugated / plural / gendered / reflexive variant -> base lemma)
  for (const c of concepts) {
    const normEs = c._normEs;
    const toks = c._tokens;
    if (!normEs) continue;

    if (toks.length === 1) {
      const w = toks[0];
      // Conjugated verb
      const verbTarget = conjugatedFormToVerbConcept.get(w);
      if (verbTarget && verbTarget.id !== c.id && c.grammarRole !== 'NOUN') {
        addRelation(c.id, verbTarget.id, 'INFLECTED_FORM', false, 0.93, 'صرف فعل');
      }
      // Plural noun/adj -> singular
      if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) {
        const sing = w.slice(0, -2);
        const target = singleWordEsToConcept.get(sing);
        if (target && target.id !== c.id && target.grammarRole !== 'VERB') {
          addRelation(c.id, target.id, 'INFLECTED_FORM', false, 0.92, 'صورت جمع');
        }
      } else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('is') && !w.endsWith('us')) {
        const sing = w.slice(0, -1);
        const target = singleWordEsToConcept.get(sing);
        if (target && target.id !== c.id && target.grammarRole !== 'VERB') {
          addRelation(c.id, target.id, 'INFLECTED_FORM', false, 0.9, 'صورت جمع');
        }
      }
      // Feminine adj/noun ending in -a -> -o
      if (w.length > 4 && w.endsWith('a') && c.grammarRole === 'ADJECTIVE') {
        const masc = w.slice(0, -1) + 'o';
        const target = singleWordEsToConcept.get(masc);
        if (target && target.id !== c.id && target.grammarRole === 'ADJECTIVE') {
          addRelation(c.id, target.id, 'INFLECTED_FORM', false, 0.9, 'صورت مؤنث');
        }
      }
    } else if (toks.length === 2 && /^(me|te|se|nos|yo|tú|él|ella)$/.test(toks[0])) {
      const w = toks[1];
      const verbTarget = verbInfToConcept.get(w) || conjugatedFormToVerbConcept.get(w);
      if (verbTarget && verbTarget.id !== c.id) {
        addRelation(c.id, verbTarget.id, 'INFLECTED_FORM', false, 0.94, 'صرف فعل');
      }
    }
  }

  // Rule C: DERIVED_FROM (one-way: adverb/derived noun/prefixed verb -> base root)
  for (const c of concepts) {
    if (c._tokens.length !== 1) continue;
    const w = c._tokens[0];
    if (w.endsWith('mente') && w.length > 7) {
      const stem = w.slice(0, -5);
      const candidates = [stem, stem.endsWith('a') ? stem.slice(0, -1) + 'o' : null].filter(Boolean);
      for (const cand of candidates) {
        const target = singleWordEsToConcept.get(cand);
        if (target && target.id !== c.id) {
          addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.94, 'قید مشتق‌شده');
          break;
        }
      }
    }
    if ((w.endsWith('ción') || w.endsWith('cion')) && w.length > 6) {
      const stem = w.slice(0, -4);
      const verbCands = [stem + 'r', stem.slice(0, -1) + 'ar', stem + 'ar', stem.replace(/ac$/, 'ar')];
      for (const cand of verbCands) {
        const target = verbInfToConcept.get(cand);
        if (target && target.id !== c.id) {
          addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.9, 'اسم مصدر');
          break;
        }
      }
    }
    if (w.endsWith('miento') && w.length > 8) {
      const stem = w.slice(0, -6);
      for (const suf of ['ar', 'er', 'ir']) {
        const target = verbInfToConcept.get(stem + suf);
        if (target && target.id !== c.id) {
          addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.92, 'اسم مشتق');
          break;
        }
      }
    }
    if ((w.endsWith('dad') || w.endsWith('tad')) && w.length > 6) {
      const stem = w.slice(0, -3);
      for (const cand of [stem, stem + 'o', stem.replace(/i$/, ''), stem.replace(/ci$/, 'z')]) {
        const target = singleWordEsToConcept.get(cand);
        if (target && target.id !== c.id && target.grammarRole === 'ADJECTIVE') {
          addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.9, 'اسم صفتی');
          break;
        }
      }
    }
    for (const prefix of ['re', 'des', 'sobre', 'pre']) {
      if (w.startsWith(prefix) && w.length > prefix.length + 3 && isSpanishInfinitive(w)) {
        const base = w.slice(prefix.length);
        const target = verbInfToConcept.get(base);
        if (target && target.id !== c.id) {
          addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.88, 'فعل پیشوندی');
          break;
        }
      }
    }
  }

  // Rule D: Curated & Persian-overlap SYNONYM (bidirectional)
  for (const group of CURATED_SYNONYMS) {
    const resolved = [];
    for (const w of group) {
      const hit = singleWordEsToConcept.get(w) || (normEsToConcepts.get(w) || [])[0];
      if (hit) resolved.push(hit);
    }
    for (let i = 0; i < resolved.length; i++) {
      for (let j = i + 1; j < resolved.length; j++) {
        addRelation(resolved[i].id, resolved[j].id, 'SYNONYM', true, 0.98, 'هم‌معنی');
      }
    }
  }

  const GENERIC_FA = new Set([
    'کردن', 'بودن', 'شدن', 'داشتن', 'گرفتن', 'دادن', 'زدن', 'رفتن', 'آمدن',
    'خوب', 'بد', 'بزرگ', 'کوچک', 'زیاد', 'کم', 'کار', 'چیز', 'جا', 'راه', 'روز', 'شب', 'بله', 'نه'
  ]);
  const faToWordConcepts = new Map();
  for (const c of concepts) {
    if (c.entryType !== 'WORD' || c.isNegative) continue;
    for (const fa of c._faNorms) {
      if (!fa || fa.length < 4 || fa.includes(' ') && fa.split(' ').length > 2) continue;
      if (GENERIC_FA.has(fa)) continue;
      if (!faToWordConcepts.has(fa)) faToWordConcepts.set(fa, []);
      faToWordConcepts.get(fa).push(c);
    }
  }
  const synCounts = new Map();
  for (const [fa, list] of faToWordConcepts.entries()) {
    if (list.length < 2 || list.length > 4) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.grammarRole !== b.grammarRole) continue;
        if (a._normEs === b._normEs || stripAccents(a._normEs) === stripAccents(b._normEs)) continue;
        // Require at least 2 shared Persian glosses OR specific single gloss (>= 5 chars)
        const sharedCount = a._faNorms.filter(x => b._faNorms.includes(x) && !GENERIC_FA.has(x)).length;
        if (sharedCount >= 2 || (fa.length >= 6 && !fa.includes(' '))) {
          if ((synCounts.get(a.id) || 0) < 4 && (synCounts.get(b.id) || 0) < 4) {
            if (addRelation(a.id, b.id, 'SYNONYM', true, sharedCount >= 2 ? 0.92 : 0.85, `معنی مشترک: ${fa}`)) {
              synCounts.set(a.id, (synCounts.get(a.id) || 0) + 1);
              synCounts.set(b.id, (synCounts.get(b.id) || 0) + 1);
            }
          }
        }
      }
    }
  }

  // Rule E: Curated & morphological ANTONYM (bidirectional)
  for (const [w1, w2] of CURATED_ANTONYMS) {
    const c1 = singleWordEsToConcept.get(w1) || (normEsToConcepts.get(w1) || [])[0];
    const c2 = singleWordEsToConcept.get(w2) || (normEsToConcepts.get(w2) || [])[0];
    if (c1 && c2) {
      addRelation(c1.id, c2.id, 'ANTONYM', true, 0.98, 'متضاد');
    }
  }
  for (const c of concepts) {
    if (c._tokens.length !== 1) continue;
    const w = c._tokens[0];
    for (const pref of ['in', 'im', 'des', 'i', 'a']) {
      if (w.startsWith(pref) && w.length > pref.length + 3) {
        const base = w.slice(pref.length);
        const target = singleWordEsToConcept.get(base);
        if (target && target.id !== c.id && target.grammarRole === c.grammarRole) {
          // Verify antonym plausibility via Persian negation/opposite marker or known prefix pairs
          const faJoined = c._faNorms.join(' ');
          if (/(نا|بی|غیر|ضد|ن|برعکس)/.test(faJoined) || pref === 'des') {
            addRelation(c.id, target.id, 'ANTONYM', true, 0.87, 'متضاد پیشوندی');
          }
        }
      }
    }
  }

  // Rule F: USED_IN (one-way: PHRASE/SENTENCE -> up to 3 salient WORD/VERB concepts inside it)
  // Compute word rarity across all concepts so we link meaningful vocabulary, not filler
  const tokenFreq = new Map();
  for (const c of concepts) {
    const seen = new Set(c._tokens);
    for (const t of seen) {
      tokenFreq.set(t, (tokenFreq.get(t) || 0) + 1);
    }
  }

  for (const c of concepts) {
    if (c.entryType === 'WORD' || c._tokens.length < 2) continue;
    const candidates = [];
    const seenTargets = new Set();
    for (const tok of c._tokens) {
      if (SPANISH_STOPWORDS.has(tok) || tok.length < 3) continue;
      let target = verbInfToConcept.get(tok) || conjugatedFormToVerbConcept.get(tok) || singleWordEsToConcept.get(tok);
      if (!target || target.id === c.id || target.entryType !== 'WORD') continue;
      if (seenTargets.has(target.id)) continue;
      seenTargets.add(target.id);
      const freq = tokenFreq.get(tok) || 999;
      // Prefer verbs & specific nouns/adjectives over ultra-common words
      const score = (target.grammarRole === 'VERB' ? 1000 : 500) - Math.min(freq, 400);
      candidates.push({ target, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const item of candidates.slice(0, 3)) {
      addRelation(c.id, item.target.id, 'USED_IN', false, 0.86, null);
    }
  }

  // Strip internal temp properties before writing JSON
  for (const c of concepts) {
    delete c._normEs;
    delete c._tokens;
    delete c._faNorms;
  }

  const relations = Array.from(relationMap.values());
  seed.exportedAt = `${TODAY}T12:00:00Z`;
  seed.data.relations = relations;

  console.log('Classification counts:', roleCounts, 'negatives:', negativeCount);
  console.log('Total relations generated:', relations.length);
  console.log('Relation breakdown:', relTypeCounts);

  const outJson = JSON.stringify(seed);
  fs.writeFileSync(SEED_JSON_PATH, outJson, 'utf8');

  const gzBuf = zlib.gzipSync(Buffer.from(outJson, 'utf8'), { level: 9 });
  fs.writeFileSync(SEED_GZ_PATH, gzBuf);

  const sha256 = crypto.createHash('sha256').update(gzBuf).digest('hex');
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  manifest.seedRevision = NEW_REVISION;
  manifest.seedVersion = NEW_VERSION;
  manifest.conceptCount = concepts.length;
  manifest.relationCount = relations.length;
  manifest.updatedAt = TODAY;
  manifest.sizeBytes = gzBuf.length;
  manifest.sha256 = sha256;
  manifest.changelogFa = 'افزودن شبکه ارتباطی واژگان (مترادف، متضاد، اشتقاق، صرف فعل، صورت منفی و کاربرد در جمله) به همراه دسته‌بندی فعل‌ها و عبارت‌های منفی.';
  manifest.changelogEn = 'Added directed & symmetric vocabulary relations (synonyms, antonyms, derivations, verb inflections, negative forms, usage links) plus verb/negative classification.';
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // Integrity check
  for (const r of relations) {
    if (!conceptById.has(r.sourceConceptId) || !conceptById.has(r.targetConceptId) || r.sourceConceptId === r.targetConceptId) {
      throw new Error('Invalid relation detected: ' + JSON.stringify(r));
    }
  }
  console.log('Integrity verified! GZ size:', gzBuf.length, 'sha256:', sha256);
}

main();
