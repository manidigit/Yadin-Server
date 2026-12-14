import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const SEED_JSON_PATH = path.join(ROOT, 'android-reference/app/src/main/assets/seed/vocabulary_seed.json');
const SEED_GZ_PATH = path.join(ROOT, 'android-reference/seed/vocabulary_seed.json.gz');
const MANIFEST_PATH = path.join(ROOT, 'android-reference/seed/seed_manifest.json');

const NEW_REVISION = 126;
const NEW_VERSION = '13307_v3.1.0';
const TODAY = '2026-12-08';

function deterministicUuid(key) {
  const hash = crypto.createHash('sha256').update(key).digest();
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function stripAccents(str) {
  return (str || '')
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

function extractHeadwordVariants(rawEs, entryType) {
  const raw = (rawEs || '').trim();
  if (!raw) return [];
  const variants = new Set();
  const normFull = normalizeSpanish(raw);
  if (normFull && !normFull.includes(' ')) variants.add(normFull);

  // Split slash entries like "cómodo / cómoda", "El/La paciente", "Autopista / Autovía", "calmado/a"
  if (raw.includes('/')) {
    const parts = raw.split('/').map((p) => normalizeSpanish(p)).filter(Boolean);
    if (parts.length === 2 && parts[0] && !parts[0].includes(' ') && parts[1].length <= 2) {
      variants.add(parts[0]);
      const base = parts[0];
      if (parts[1] === 'a' && base.endsWith('o')) {
        variants.add(base.slice(0, -1) + 'a');
      } else if (parts[1] === 'a') {
        variants.add(base + 'a');
      }
    } else {
      for (const p of parts) {
        const toks = p.split(' ').filter(Boolean);
        if (toks.length === 1) {
          variants.add(toks[0]);
        } else if (toks.length === 2 && /^(el|la|los|las|un|una)$/.test(toks[0])) {
          variants.add(toks[1]);
        }
      }
    }
    // Also handle "El/La paciente" where split produces ["el", "la paciente"]
    const cleaned = normFull.replace(/^(el|la|los|las|un|una)\s+(el|la|los|las|un|una)\s+/i, '');
    if (cleaned && !cleaned.includes(' ')) variants.add(cleaned);
  }

  // Handle "el X" / "la X" 2-token nouns
  if (entryType !== 'SENTENCE') {
    const toks = tokenizeSpanish(raw);
    if (toks.length === 2 && /^(el|la|los|las|un|una)$/.test(toks[0])) {
      variants.add(toks[1]);
    }
  }
  return Array.from(variants);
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
  'مخزن', 'پناهگاه', 'ایستادن', 'کوتاه‌مدت', 'بلندمدت', 'دوست‌داشتنی', 'خوش‌آمدگویی'
]);

const VERB_CAT_ID = 'e250e0a0-17d4-45b3-8098-bc15d8182ec1';
const FAMILY_CAT_ID = '5c5103c7-3de0-44cb-9b16-c780ff8ca59d';
const BODY_CAT_ID = '5b212ca4-8e95-49bd-b9b0-9ab422ffdfec';
const FOOD_CAT_ID = '476656a7-5638-4b73-9b7c-f44e17fae6ae';
const HOME_CAT_ID = '883ee2e9-039c-423a-9211-380862f09d99';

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
  'estrella', 'mariposa', 'nariz', 'pulgar', 'paladar', 'calamar', 'radar',
  'bazar', 'azar', 'caviar', 'manjar', 'pesar', 'andar', 'estar', 'titular', 'pilar',
  'molar', 'pulmonar', 'auricular', 'ocular', 'capilar', 'yugular', 'angular', 'estelar'
]);

const KNOWN_ADVERBS = new Set([
  'siempre', 'nunca', 'jamás', 'tampoco', 'también', 'aquí', 'acá', 'ahí', 'allí',
  'allá', 'hoy', 'ayer', 'mañana', 'ahora', 'luego', 'después', 'antes', 'pronto',
  'tarde', 'temprano', 'todavía', 'aún', 'ya', 'muy', 'mucho', 'poco', 'bastante',
  'demasiado', 'casi', 'más', 'menos', 'bien', 'mal', 'mejor', 'peor', 'despacio',
  'deprisa', 'rápido', 'lento', 'cerca', 'lejos', 'arriba', 'abajo', 'encima',
  'debajo', 'delante', 'detrás', 'dentro', 'fuera', 'adentro', 'afuera', 'quizás',
  'quizá', 'acaso', 'además', 'entonces', 'así', 'solo', 'sólo', 'apenas', 'incluso',
  'sobre todo', 'tal vez', 'a veces', 'de repente', 'por supuesto', 'adelante', 'atrás',
  'anoche', 'anteayer', 'enseguida', 'inmediatamente', 'finalmente', 'realmente',
  'solamente', 'únicamente', 'exactamente', 'generalmente', 'normalmente', 'especialmente',
  'probablemente', 'seguramente', 'posiblemente', 'lamentablemente', 'afortunadamente',
  'recientemente', 'actualmente', 'frecuentemente', 'constantemente', 'efectivamente',
  'aproximadamente', 'completamente', 'totalmente', 'parcialmente', 'absolutamente',
  'claramente', 'directamente', 'naturalmente', 'silenciosamente', 'lentamente', 'rápidamente'
]);

const KNOWN_EXPRESSIONS = new Set([
  'hola', 'adiós', 'chao', 'gracias', 'perdón', 'disculpa', 'disculpe',
  'felicidades', 'enhorabuena', 'bienvenido', 'bienvenida', 'ojalá', 'vale', 'venga',
  'sí', 'no', 'quizá', 'ay', 'uf', 'bravo', 'socorro'
]);

const KNOWN_ADJECTIVES = new Set([
  'bueno', 'buena', 'malo', 'mala', 'grande', 'pequeño', 'pequeña', 'nuevo', 'nueva',
  'viejo', 'vieja', 'joven', 'alto', 'alta', 'bajo', 'baja', 'largo', 'larga',
  'corto', 'corta', 'fácil', 'difícil', 'feliz', 'triste', 'contento', 'contenta',
  'alegre', 'rápido', 'rápida', 'lento', 'lenta', 'caliente', 'frío', 'fría',
  'tibio', 'tibia', 'rico', 'rica', 'pobre', 'bonito', 'bonita', 'hermoso', 'hermosa',
  'lindo', 'linda', 'bello', 'bella', 'feo', 'fea', 'fuerte', 'débil', 'duro', 'dura', 'blando',
  'blanda', 'suave', 'áspero', 'áspera', 'lleno', 'llena', 'vacío', 'vacía',
  'abierto', 'abierta', 'cerrado', 'cerrada', 'limpio', 'limpia', 'sucio', 'sucia',
  'claro', 'clara', 'oscuro', 'oscura', 'caro', 'cara', 'barato', 'barata', 'costoso', 'costosa',
  'económico', 'económica', 'gratis', 'gratuito', 'gratuita',
  'cierto', 'cierta', 'falso', 'falsa', 'verdadero', 'verdadera', 'posible',
  'imposible', 'necesario', 'necesaria', 'importante', 'interesante', 'aburrido',
  'aburrida', 'cansado', 'cansada', 'agotado', 'agotada', 'enfermo', 'enferma', 'sano', 'sana',
  'despierto', 'despierta', 'dormido', 'dormida', 'casado', 'casada', 'soltero',
  'soltera', 'dulce', 'amargo', 'amarga', 'salado', 'salada', 'agrio', 'agria', 'ácido', 'ácida',
  'picante', 'seco', 'seca', 'mojado', 'mojada', 'húmedo', 'húmeda', 'pesado',
  'pesada', 'ligero', 'ligera', 'liviano', 'liviana', 'ancho', 'ancha', 'estrecho',
  'estrecha', 'angosto', 'angosta', 'grueso', 'gruesa', 'delgado', 'delgada',
  'gordo', 'gorda', 'flaco', 'flaca', 'valiente', 'cobarde', 'generoso', 'generosa',
  'tacaño', 'tacaña', 'inteligente', 'tonto', 'tonta', 'listo', 'lista', 'amable', 'afable',
  'simpático', 'simpática', 'antipático', 'antipática', 'cordial', 'atento', 'atenta',
  'educado', 'educada', 'maleducado', 'maleducada', 'cortés', 'grosero', 'grosera',
  'tranquilo', 'tranquila', 'calmado', 'calmada', 'sereno', 'serena', 'nervioso', 'nerviosa',
  'seguro', 'segura', 'inseguro', 'insegura', 'peligroso', 'peligrosa',
  'cómodo', 'cómoda', 'incómodo', 'incómoda', 'útil', 'inútil', 'capaz', 'incapaz',
  'correcto', 'correcta', 'incorrecto', 'incorrecta', 'normal', 'anormal',
  'legal', 'ilegal', 'justo', 'justa', 'injusto', 'injusta',
  'rojo', 'roja', 'azul', 'verde', 'amarillo', 'amarilla', 'blanco', 'blanca',
  'negro', 'negra', 'gris', 'marrón', 'naranja', 'morado', 'morada', 'rosa', 'violeta',
  'dorado', 'dorada', 'plateado', 'plateada', 'celeste', 'turquesa', 'beige',
  'primer', 'primero', 'primera', 'último', 'última', 'próximo', 'próxima',
  'anterior', 'siguiente', 'solo', 'sola', 'junto', 'junta', 'igual', 'diferente',
  'distinto', 'distinta', 'mismo', 'misma', 'otro', 'otra', 'propio', 'propia',
  'pelirrojo', 'pelirroja', 'rubio', 'rubia', 'moreno', 'morena', 'castaño', 'castaña', 'calvo', 'calva',
  'guapo', 'guapa', 'elegante', 'encantado', 'encantada', 'agradable', 'desagradable',
  'cariñoso', 'cariñosa', 'afectuoso', 'afectuosa', 'orgulloso', 'orgullosa', 'humilde',
  'sincero', 'sincera', 'honesto', 'honesta', 'deshonesto', 'deshonesta', 'fiel', 'infiel',
  'tímido', 'tímida', 'sociable', 'extrovertido', 'introvertido', 'enojado', 'enfadado', 'furioso',
  'preocupado', 'asustado', 'sorprendido', 'confundido', 'satisfecho', 'ocupado', 'libre', 'disponible',
  'famoso', 'popular', 'conocido', 'desconocido', 'raro', 'extraño', 'especial', 'común',
  'moderno', 'antiguo', 'actual', 'reciente', 'eterno', 'temporal', 'perfecto', 'excelente',
  'maravilloso', 'estupendo', 'genial', 'fantástico', 'horrible', 'terrible', 'pésimo',
  'grave', 'leve', 'agudo', 'crónico', 'contagioso', 'saludable', 'tóxico',
  'natural', 'artificial', 'social', 'cultural', 'nacional', 'internacional', 'mundial',
  'público', 'privado', 'personal', 'profesional', 'oficial', 'real', 'virtual', 'digital',
  'profundo', 'superficial', 'interior', 'exterior', 'superior', 'inferior', 'mayor', 'menor',
  'izquierdo', 'izquierda', 'derecho', 'derecha', 'recto', 'redondo', 'cuadrado',
  'cercano', 'lejano', 'vivo', 'muerto', 'activo', 'pasivo', 'veloz', 'astuto', 'listo',
  'chico', 'diminuto', 'enorme', 'inmenso', 'gigante', 'gigantesco', 'breve', 'extenso',
  'sencillo', 'simple', 'complejo', 'complicado', 'exacto', 'preciso', 'completo', 'incompleto',
  'visible', 'invisible', 'evidente', 'obvio', 'secreto', 'culpable', 'inocente',
  'fresco', 'fresca', 'podrido', 'maduro', 'crudo', 'cocido', 'frito', 'asado', 'hervido'
]);

const NOUN_EXCEPTIONS_ENDING_ADJ_SUFFIX = new Set([
  'presidente', 'estudiante', 'cliente', 'agente', 'paciente', 'serpiente', 'diente',
  'puente', 'fuente', 'mente', 'gente', 'ambiente', 'accidente', 'incidente', 'presente',
  'continente', 'pendiente', 'corriente', 'pariente', 'sirviente', 'asistente', 'dependiente',
  'antibiótico', 'antihistamínico', 'antiséptico', 'antiácido', 'diagnóstico', 'médico',
  'periódico', 'plástico', 'tráfico', 'público', 'técnico', 'músico', 'químico', 'físico',
  'clínica', 'fábrica', 'música', 'técnica', 'práctica', 'botánica', 'química', 'física',
  'estómago', 'hígado', 'párpado', 'dedo', 'codo', 'ojo', 'hombro', 'brazo', 'cuello',
  'pecho', 'labio', 'tobillo', 'nudillo', 'muslo', 'esqueleto', 'tímpano', 'cerebro',
  'mercado', 'supermercado', 'helado', 'pescado', 'asado', 'guisado', 'bocadillo',
  'estado', 'lado', 'grado', 'resultado', 'cuidado', 'pasado', 'futuro', 'recuerdo',
  'vecino', 'primo', 'tío', 'sobrino', 'cuñado', 'nieto', 'abuelo', 'marido', 'esposo',
  'camino', 'destino', 'vino', 'molino', 'pepino', 'tocino', 'comino', 'pino', 'lino',
  'panadero', 'cocinero', 'camarero', 'mesero', 'carpintero', 'bombero', 'enfermero',
  'dinero', 'enero', 'febrero', 'octubre', 'sombrero', 'sendero', 'velero', 'florero',
  'armario', 'diccionario', 'calendario', 'horario', 'salario', 'escenario', 'aniversario',
  'universitario', 'veterinario', 'empresario', 'secretario', 'comisario', 'adversario',
  'animal', 'hospital', 'capital', 'hotel', 'cristal', 'metal', 'canal', 'festival',
  'funeral', 'catedral', 'portal', 'postal', 'coral', 'moral', 'pedal', 'señal',
  'esposa', 'cosa', 'rosa', 'casa', 'masa', 'tasa', 'grasa', 'brasa', 'bolsa', 'mariposa',
  'mesa', 'fresa', 'sorpresa', 'empresa', 'princesa', 'promesa', 'compresa', 'camisa',
  'risa', 'brisa', 'prisa', 'sonrisa', 'tiza', 'caza', 'plaza', 'taza', 'raza', 'cabeza',
  'nariz', 'feliz' // feliz IS adj, handled via KNOWN_ADJECTIVES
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

function isPersianAdjectiveLike(faList) {
  if (!faList.length) return false;
  let score = 0;
  for (const raw of faList) {
    const fa = normalizePersian(raw);
    if (/(?:انه|ناک|مند|آور|انگیز|پذیر|شده|دارای|بخش|کننده|ترین|خوش‌|بد‌|نا|غیر|بی‌)/.test(fa)) score++;
    if (/^(?:مهربان|راحت|زیبا|قشنگ|زشت|سخت|آسان|سریع|آهسته|گرم|سرد|خوب|بد|بزرگ|کوچک|بلند|کوتاه|تمیز|کثیف|روشن|تاریک|شاد|غمگین|خوشحال|عصبانی|خسته|بیمار|سالم|قدیمی|جدید|گران|ارزان|درست|غلط|مهم|جالب|خطرناک|آرام|امن|کامل|ناقص|مفید|لازم|ضروری|شیرین|تلخ|شور|ترش|تند|خشک|خیس|سنگین|سبک|پهن|باریک|چاق|لاغر|شجاع|ترسو|باهوش|احمق|مؤدب|بی‌ادب|راستگو|صادق)$/.test(fa)) {
      score += 2;
    }
  }
  return score >= 1;
}

function isSpanishInfinitive(normEs) {
  if (!normEs || normEs.includes(' ')) return false;
  if (NON_VERB_ES_INFINITIVE_LIKE.has(normEs) && !['ser', 'estar', 'andar', 'ver', 'ir', 'dar', 'oír'].includes(normEs)) {
    return false;
  }
  return /(?:ar|er|ir|ír|arse|erse|irse)$/.test(normEs) && normEs.length >= 2;
}

function isMascFemAdjSlashPair(rawEs, categoryId) {
  if (!rawEs.includes('/')) return false;
  if (categoryId === FAMILY_CAT_ID) return false;
  if (/^(?:el|la|los|las|un|una)\s*\//i.test(rawEs.trim())) return false;
  const parts = rawEs.split('/').map((p) => normalizeSpanish(p)).filter(Boolean);
  if (parts.length !== 2) return false;
  const [p1, p2] = parts;
  if (p1.includes(' ') || p2.includes(' ')) return false;
  if (p1.endsWith('o') && p2 === p1.slice(0, -1) + 'a') return true;
  if (p1.endsWith('or') && p2 === p1 + 'a') return true;
  if (p1.endsWith('ón') && p2 === p1.slice(0, -2) + 'ona') return true;
  if (p1.endsWith('és') && p2 === p1.slice(0, -2) + 'esa') return true;
  return false;
}

function classifyConcept(concept, esList, faList) {
  const rawEs = (esList[0] || '').trim();
  const normEs = normalizeSpanish(rawEs);
  const tokens = normEs ? normEs.split(' ') : [];
  const faJoined = faList.map(normalizePersian).join(' | ');
  const variants = extractHeadwordVariants(rawEs, concept.entryType);

  let isNegative = false;
  if (!NEGATIVE_EXCLUSIONS.has(normEs)) {
    const hasNegEs = NEGATIVE_ES_REGEX.test(rawEs);
    const hasNegFa = NEGATIVE_FA_REGEX.test(faJoined);
    if (hasNegEs && (tokens.length > 1 || ['no', 'nunca', 'jamás', 'tampoco', 'nada', 'nadie'].includes(normEs))) {
      isNegative = true;
    } else if (hasNegEs && hasNegFa) {
      isNegative = true;
    } else if (tokens.length >= 2 && /^(no|nunca|jamás|tampoco|ni|sin)\b/i.test(normEs) && hasNegFa) {
      isNegative = true;
    }
  }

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
    const firstTok = variants[0] || tokens[0] || '';
    const isVerbCat = concept.categoryId === VERB_CAT_ID;
    const persianVerb = isPersianVerbPhrase(faList);
    const isKnownAdj = variants.some((v) => KNOWN_ADJECTIVES.has(v)) || KNOWN_ADJECTIVES.has(normEs);
    const isKnownAdv = variants.some((v) => KNOWN_ADVERBS.has(v)) || KNOWN_ADVERBS.has(normEs);

    if (
      (variants.some((v) => isSpanishInfinitive(v)) && (isVerbCat || persianVerb || ['ser', 'estar', 'ir', 'ver', 'dar'].includes(firstTok))) ||
      (isVerbCat && persianVerb)
    ) {
      grammarRole = 'VERB';
    } else if (KNOWN_EXPRESSIONS.has(firstTok) || KNOWN_EXPRESSIONS.has(normEs)) {
      grammarRole = 'EXPRESSION';
    } else if (isKnownAdv || (firstTok.endsWith('mente') && firstTok.length > 6)) {
      grammarRole = 'ADVERB';
    } else if (isKnownAdj) {
      grammarRole = 'ADJECTIVE';
    } else if (
      isMascFemAdjSlashPair(rawEs, concept.categoryId) &&
      !persianVerb &&
      !NOUN_EXCEPTIONS_ENDING_ADJ_SUFFIX.has(firstTok)
    ) {
      grammarRole = 'ADJECTIVE';
    } else if (
      /(?:oso|osa|able|ible|ivo|iva|ante|ente|ísimo|ísima|esco|esca|iento|ienta)$/.test(firstTok) &&
      !persianVerb &&
      !NOUN_EXCEPTIONS_ENDING_ADJ_SUFFIX.has(firstTok) &&
      ![BODY_CAT_ID, FOOD_CAT_ID, HOME_CAT_ID, FAMILY_CAT_ID].includes(concept.categoryId)
    ) {
      grammarRole = 'ADJECTIVE';
    } else if (
      /(?:ico|ica|ario|aria|al|ar|il|ez|az|oz)$/.test(firstTok) &&
      !persianVerb &&
      !NOUN_EXCEPTIONS_ENDING_ADJ_SUFFIX.has(firstTok) &&
      ![BODY_CAT_ID, FOOD_CAT_ID, HOME_CAT_ID, FAMILY_CAT_ID].includes(concept.categoryId) &&
      isPersianAdjectiveLike(faList)
    ) {
      grammarRole = 'ADJECTIVE';
    } else if (
      /(?:ción|sión|dad|tad|miento|eza|anza|encia|ancia|ismo|ista|ura|ería)$/.test(firstTok) ||
      [BODY_CAT_ID, FOOD_CAT_ID, HOME_CAT_ID, FAMILY_CAT_ID].includes(concept.categoryId)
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

const IRREGULAR_TO_INF = new Map([
  ...['soy','eres','es','somos','sois','son','era','eras','éramos','eran','fui','fuiste','fue','fuimos','fueron','seré','serás','será','seremos','serán','sería','sea','seas','seamos','sean','sido','siendo'].map(f => [f, 'ser']),
  ...['estoy','estás','está','estamos','estáis','están','estaba','estabas','estábamos','estaban','estuve','estuviste','estuvo','estuvimos','estuvieron','estaré','estará','estaremos','estarán','estaría','esté','estés','estemos','estén','estado','estando'].map(f => [f, 'estar']),
  ...['voy','vas','va','vamos','vais','van','iba','ibas','íbamos','iban','fue','fuiste','fuimos','fueron','iré','irás','irá','iremos','irán','iría','vaya','vayas','vayamos','vayan','ido','yendo','ve'].map(f => [f, 'ir']),
  ...['tengo','tienes','tiene','tenemos','tenéis','tienen','tenía','tenías','tenían','tuve','tuviste','tuvo','tuvimos','tuvieron','tendré','tendrás','tendrá','tendremos','tendrán','tendría','tenga','tengas','tengamos','tengan','tenido','teniendo','ten'].map(f => [f, 'tener']),
  ...['hago','haces','hace','hacemos','hacéis','hacen','hacía','hacías','hacían','hice','hiciste','hizo','hicimos','hicieron','haré','harás','hará','haremos','harán','haría','haga','hagas','hagamos','hagan','hecho','haciendo','haz'].map(f => [f, 'hacer']),
  ...['puedo','puedes','puede','podemos','podéis','pueden','podía','pude','pudiste','pudo','pudimos','pudieron','podré','podrá','podremos','podrán','podría','pueda','puedas','puedan','podido','pudiendo'].map(f => [f, 'poder']),
  ...['quiero','quieres','quiere','queremos','queréis','quieren','quería','quise','quisiste','quiso','quisimos','quisieron','querré','querrá','querremos','querrán','querría','quiera','quieras','quieran','querido','queriendo'].map(f => [f, 'querer']),
  ...['digo','dices','dice','decimos','decís','dicen','decía','dije','dijiste','dijo','dijimos','dijeron','diré','dirá','diremos','dirán','diría','diga','digas','digan','dicho','diciendo','di'].map(f => [f, 'decir']),
  ...['vengo','vienes','viene','venimos','venís','vienen','venía','vine','viniste','vino','vinimos','vinieron','vendré','vendrá','vendremos','vendrán','vendría','venga','vengas','vengan','venido','viniendo','ven'].map(f => [f, 'venir']),
  ...['sé','sabes','sabe','sabemos','sabéis','saben','sabía','supe','supiste','supo','supimos','supieron','sabré','sabrá','sabremos','sabrán','sabría','sepa','sepas','sepan','sabido','sabiendo'].map(f => [f, 'saber']),
  ...['pongo','pones','pone','ponemos','ponéis','ponen','ponía','puse','pusiste','puso','pusimos','pusieron','pondré','pondrá','pondremos','pondrán','pondría','ponga','pongas','pongan','puesto','poniendo','pon'].map(f => [f, 'poner']),
  ...['salgo','sales','sale','salimos','salís','salen','salía','salí','saliste','salió','salimos','salieron','saldré','saldrá','saldremos','saldrán','saldría','salga','salgas','salgan','salido','saliendo','sal'].map(f => [f, 'salir']),
  ...['veo','ves','ve','vemos','veis','ven','veía','vi','viste','vio','vimos','vieron','veré','verá','veremos','verán','vería','vea','veas','vean','visto','viendo'].map(f => [f, 'ver']),
  ...['doy','das','da','damos','dais','dan','daba','di','diste','dio','dimos','dieron','daré','dará','daremos','darán','daría','dé','des','demos','den','dado','dando'].map(f => [f, 'dar']),
  ...['he','has','ha','hay','hemos','habéis','han','había','hube','hubo','habrá','habría','haya','habido','habiendo'].map(f => [f, 'haber']),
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
  ['amable', 'simpático', 'cordial', 'atento', 'afectuoso', 'agradable', 'cortés', 'gentil', 'afable', 'cariñoso'],
  ['antipático', 'grosero', 'maleducado', 'desagradable', 'rudo', 'áspero'],
  ['hola', 'buenos días', 'saludos'],
  ['adiós', 'hasta luego', 'chao', 'nos vemos'],
  ['gracias', 'muchas gracias', 'agradecido'],
  ['empezar', 'comenzar', 'iniciar'],
  ['acabar', 'terminar', 'finalizar', 'concluir'],
  ['bonito', 'hermoso', 'lindo', 'bello', 'precioso', 'guapo'],
  ['coche', 'auto', 'automóvil', 'carro'],
  ['dinero', 'efectivo', 'plata'],
  ['trabajo', 'empleo', 'labor', 'oficio'],
  ['casa', 'hogar', 'vivienda', 'residencia', 'domicilio'],
  ['rápido', 'veloz', 'ligero', 'pronto'],
  ['fácil', 'sencillo', 'simple'],
  ['difícil', 'complicado', 'duro', 'complejo'],
  ['contento', 'feliz', 'alegre', 'satisfecho', 'encantado'],
  ['triste', 'apenado', 'melancólico', 'deprimido'],
  ['miedo', 'temor', 'susto', 'pánico', 'terror'],
  ['enojo', 'ira', 'rabia', 'enfado', 'furia'],
  ['mirar', 'observar', 'ver', 'contemplar'],
  ['escuchar', 'oír'],
  ['responder', 'contestar'],
  ['ayudar', 'auxiliar', 'asistir', 'apoyar', 'socorrer'],
  ['necesitar', 'requerir', 'precisar'],
  ['desear', 'querer', 'anhelar'],
  ['caminar', 'andar', 'pasear', 'marchar'],
  ['hablar', 'conversar', 'charlar', 'dialogar', 'platicar'],
  ['profesor', 'maestro', 'docente'],
  ['médico', 'doctor'],
  ['estudiante', 'alumno', 'discípulo'],
  ['cuarto', 'habitación', 'dormitorio', 'alcoba', 'pieza'],
  ['pelo', 'cabello'],
  ['cara', 'rostro', 'faz'],
  ['enviar', 'mandar', 'remitir'],
  ['regresar', 'volver', 'retornar'],
  ['entender', 'comprender', 'captar'],
  ['enojarse', 'enfadarse', 'molestarse', 'irritarse'],
  ['tienda', 'almacén', 'comercio', 'negocio'],
  ['boleto', 'billete', 'entrada', 'pasaje'],
  ['computadora', 'ordenador'],
  ['teléfono', 'celular', 'móvil'],
  ['lentes', 'gafas', 'anteojos'],
  ['comida', 'alimento', 'alimentos'],
  ['pequeño', 'chico', 'diminuto', 'minúsculo'],
  ['grande', 'enorme', 'inmenso', 'gigante'],
  ['caro', 'costoso'],
  ['barato', 'económico'],
  ['tranquilo', 'calmado', 'sereno', 'pacífico', 'sosegado'],
  ['inteligente', 'listo', 'astuto', 'brillante', 'sabio'],
  ['tonto', 'necio', 'bobo', 'estúpido'],
  ['raro', 'extraño', 'insólito', 'curioso'],
  ['cierto', 'verdadero', 'real', 'auténtico'],
  ['falso', 'mentiroso', 'engañoso'],
  ['viejo', 'antiguo', 'anciano'],
  ['moderno', 'actual', 'nuevo', 'reciente'],
  ['limpio', 'aseado', 'pulcro'],
  ['sucio', 'manchado', 'inmundo'],
  ['cansado', 'agotado', 'fatigado', 'rendido'],
  ['elegir', 'escoger', 'seleccionar', 'optar'],
  ['comprar', 'adquirir'],
  ['crear', 'inventar', 'diseñar'],
  ['mostrar', 'enseñar', 'exhibir', 'indicar'],
  ['guardar', 'almacenar', 'conservar'],
  ['buscar', 'indagar', 'rastrear'],
  ['hallar', 'encontrar', 'descubrir'],
  ['olvidar', 'descuidar'],
  ['recordar', 'acordarse', 'memorar'],
  ['preguntar', 'cuestionar', 'interrogar'],
  ['saltar', 'brincar'],
  ['llamar', 'nombrar', 'denominar'],
  ['suceso', 'evento', 'acontecimiento', 'hecho'],
  ['camino', 'sendero', 'ruta', 'vía', 'carretera', 'autopista'],
  ['problema', 'inconveniente', 'dificultad', 'contratiempo'],
  ['solución', 'remedio', 'salida', 'respuesta'],
  ['regalo', 'obsequio', 'presente'],
  ['fiesta', 'celebración', 'festejo'],
  ['viaje', 'travesía', 'excursión', 'recorrido'],
  ['maleta', 'equipaje', 'valija'],
  ['esposa', 'mujer'],
  ['esposo', 'marido'],
  ['niño', 'chico', 'pequeño', 'criatura'],
  ['anciano', 'abuelo', 'mayor'],
  ['amigo', 'compañero', 'colega', 'camarada'],
  ['enfermedad', 'mal', 'dolencia', 'padecimiento'],
  ['remedio', 'medicina', 'medicamento', 'fármaco'],
  ['dolor', 'molestia', 'malestar'],
  ['lluvia', 'aguacero', 'precipitación'],
  ['viento', 'brisa', 'aire'],
  ['calor', 'bochorno'],
  ['frío', 'helado', 'fresco'],
  ['oscuro', 'sombrío', 'tenebroso'],
  ['brillante', 'luminoso', 'radiante'],
  ['seguro', 'cierto', 'confiable', 'protegido'],
  ['peligro', 'riesgo', 'amenaza'],
  ['peligroso', 'arriesgado'],
  ['error', 'fallo', 'equivocación', 'falta'],
  ['oportunidad', 'ocasión', 'posibilidad'],
  ['meta', 'objetivo', 'propósito', 'fin'],
  ['idea', 'pensamiento', 'concepto', 'noción'],
  ['noticia', 'novedad', 'aviso', 'información'],
  ['carta', 'mensaje', 'nota', 'correo'],
  ['sabor', 'gusto'],
  ['olor', 'aroma', 'fragancia', 'perfume'],
  ['ruido', 'sonido', 'estruendo', 'bullicio'],
  ['silencio', 'calma', 'quietud'],
  ['risa', 'carcajada', 'sonrisa'],
  ['llanto', 'lágrimas'],
  ['gustar', 'agradar', 'encantar'],
  ['odiar', 'detestar', 'aborrecer'],
  ['amar', 'querer', 'adorar'],
  ['creer', 'pensar', 'opinar', 'considerar'],
  ['saber', 'conocer'],
  ['pedir', 'solicitar', 'rogar'],
  ['dar', 'entregar', 'regalar', 'brindar', 'ofrecer'],
  ['tomar', 'agarrar', 'coger'],
  ['poner', 'colocar', 'situar', 'ubicar'],
  ['quitar', 'sacar', 'retirar', 'eliminar'],
  ['romper', 'quebrar', 'destrozar'],
  ['arreglar', 'reparar', 'componer'],
  ['limpiar', 'lavar', 'asear'],
  ['cocinar', 'guisar', 'preparar'],
  ['beber', 'tomar'],
  ['dormir', 'descansar', 'reposar'],
  ['levantarse', 'despertarse', 'alzarse'],
  ['sentarse', 'acomodarse'],
  ['pagar', 'abonar'],
  ['costar', 'valer'],
  ['usar', 'utilizar', 'emplear'],
  ['cambiar', 'modificar', 'alterar', 'variar'],
  ['mejorar', 'progresar', 'avanzar'],
  ['empeorar', 'deteriorar'],
  ['aumentar', 'incrementar', 'subir', 'crecer'],
  ['disminuir', 'reducir', 'bajar', 'menguar']
];

const CURATED_ANTONYMS = [
  ['amable', 'antipático'], ['amable', 'grosero'], ['amable', 'maleducado'], ['amable', 'descortés'],
  ['bueno', 'malo'], ['grande', 'pequeño'], ['alto', 'bajo'], ['largo', 'corto'],
  ['nuevo', 'viejo'], ['joven', 'viejo'], ['fácil', 'difícil'], ['rápido', 'lento'],
  ['caliente', 'frío'], ['claro', 'oscuro'], ['lleno', 'vacío'], ['abierto', 'cerrado'],
  ['limpio', 'sucio'], ['rico', 'pobre'], ['fuerte', 'débil'], ['duro', 'blando'],
  ['caro', 'barato'], ['costoso', 'económico'], ['feliz', 'triste'], ['alegre', 'triste'], ['contento', 'triste'],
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
  ['honesto', 'deshonesto'], ['sincero', 'mentiroso'], ['fiel', 'infiel'],
  ['sano', 'enfermo'], ['vivo', 'muerto'], ['despierto', 'dormido'],
  ['casado', 'soltero'], ['dulce', 'amargo'], ['dulce', 'salado'],
  ['seco', 'mojado'], ['seco', 'húmedo'], ['pesado', 'ligero'], ['pesado', 'liviano'],
  ['ancho', 'estrecho'], ['ancho', 'angosto'], ['grueso', 'delgado'], ['gordo', 'flaco'],
  ['valiente', 'cobarde'], ['generoso', 'tacaño'], ['silencio', 'ruido'], ['hablar', 'callar'],
  ['aumentar', 'disminuir'], ['crecer', 'decrecer'], ['llenar', 'vaciar'],
  ['aparecer', 'desaparecer'], ['conectar', 'desconectar'], ['cargar', 'descargar'],
  ['vestirse', 'desvestirse'], ['acordarse', 'olvidarse'], ['unir', 'separar'],
  ['sumar', 'restar'], ['enseñar', 'aprender'], ['prestar', 'pedir prestado'],
  ['permitir', 'prohibir'], ['ayudar', 'molestar'], ['triunfo', 'derrota'],
  ['éxito', 'fracaso'], ['salud', 'enfermedad'], ['riqueza', 'pobreza'],
  ['alegría', 'tristeza'], ['esperanza', 'desesperanza'], ['libertad', 'esclavitud'],
  ['culpable', 'inocente'], ['tranquilo', 'nervioso'], ['calmado', 'nervioso'],
  ['moderno', 'antiguo'], ['igual', 'diferente'], ['igual', 'distinto'],
  ['público', 'privado'], ['interior', 'exterior'], ['superior', 'inferior'],
  ['izquierda', 'derecha'], ['izquierdo', 'derecho'], ['norte', 'sur'], ['este', 'oeste'],
  ['verano', 'invierno'], ['calor', 'frío'], ['hambre', 'saciedad'], ['sueño', 'vigilia'],
  ['blanco', 'negro'], ['interesante', 'aburrido'], ['simpático', 'antipático'],
  ['educado', 'maleducado'], ['cortés', 'grosero'], ['agradable', 'desagradable'],
  ['activo', 'pasivo'], ['real', 'falso'], ['verdadero', 'falso'], ['cierto', 'falso'],
  ['frecuente', 'raro'], ['fuerte', 'suave'], ['tarde', 'temprano'], ['adelante', 'atrás'],
  ['hermoso', 'feo'], ['bonito', 'feo'], ['lindo', 'feo'], ['guapo', 'feo'],
  ['ocupado', 'libre'], ['trabajar', 'descansar'], ['gastar', 'ahorrar'],
  ['adelgazar', 'engordar'], ['romper', 'arreglar'], ['mejorar', 'empeorar'],
  ['poner', 'quitar'], ['añadir', 'quitar'], ['buscar', 'encontrar'],
  ['enviar', 'recibir'], ['preguntar', 'contestar'], ['traer', 'llevar'],
  ['entender', 'confundir'], ['creer', 'dudar'], ['gustar', 'odiar'],
  ['proteger', 'atacar'], ['defender', 'atacar'], ['conseguir', 'perder'],
  ['maduro', 'verde'], ['fresco', 'podrido'], ['crudo', 'cocido'],
  ['completo', 'incompleto'], ['exacto', 'aproximado'], ['simple', 'complejo'],
  ['natural', 'artificial'], ['fijo', 'móvil'], ['profundo', 'superficial'],
  ['cercano', 'lejano'], ['peligroso', 'seguro'], ['satisfecho', 'decepcionado']
];

const CURATED_WORD_FAMILIES = [
  ['amable', 'amar', 'amor', 'amigo', 'amistad', 'amabilidad', 'amablemente'],
  ['cocina', 'cocinar', 'cocinero', 'cocido'],
  ['trabajo', 'trabajar', 'trabajador'],
  ['estudio', 'estudiar', 'estudiante'],
  ['música', 'músico', 'musical'],
  ['arte', 'artista', 'artístico'],
  ['medicina', 'médico', 'medicamento'],
  ['salud', 'saludable', 'sano', 'sanar'],
  ['enfermo', 'enfermedad', 'enfermero', 'enfermarse'],
  ['libro', 'librería', 'libre', 'libertad'],
  ['flor', 'florero', 'florería', 'florecer'],
  ['pan', 'panadero', 'panadería'],
  ['zapato', 'zapatero', 'zapatería', 'zapatilla'],
  ['agua', 'aguacero', 'paraguas', 'acuático'],
  ['mar', 'marino', 'marinero', 'marisco'],
  ['tierra', 'terrestre', 'terremoto', 'aterrizar'],
  ['sol', 'solar', 'soleado'],
  ['lluvia', 'llover', 'lluvioso'],
  ['viento', 'ventana', 'ventilador'],
  ['tiempo', 'temporal', 'temprano'],
  ['día', 'diario', 'cotidiano'],
  ['noche', 'anoche', 'medianoche'],
  ['ojo', 'anteojos', 'ojalá'],
  ['diente', 'dentista', 'dental'],
  ['cabeza', 'cabello', 'peluquero'],
  ['mano', 'manual', 'manejar', 'manejable'],
  ['pie', 'zapato', 'caminar', 'sendero'],
  ['corazón', 'cordial', 'recordar'],
  ['familia', 'familiar', 'familiaridad'],
  ['niño', 'niñez', 'niñera'],
  ['viejo', 'vejez', 'envejecer'],
  ['joven', 'juventud', 'rejuvenecer'],
  ['vida', 'vivir', 'vivo', 'vivienda'],
  ['muerte', 'morir', 'muerto', 'mortal'],
  ['feliz', 'felicidad', 'felizmente', 'felicitar'],
  ['triste', 'tristeza', 'tristemente', 'entristecer'],
  ['miedo', 'temor', 'temer', 'temeroso'],
  ['alegría', 'alegre', 'alegrar', 'alegremente'],
  ['enojo', 'enojarse', 'enojado'],
  ['enfado', 'enfadarse', 'enfadado'],
  ['paz', 'pacífico', 'tranquilo', 'tranquilidad'],
  ['verdad', 'verdadero', 'verdaderamente'],
  ['mentira', 'mentir', 'mentiroso'],
  ['ayuda', 'ayudar', 'ayudante'],
  ['compra', 'comprar', 'comprador'],
  ['venta', 'vender', 'vendedor'],
  ['viaje', 'viajar', 'viajero'],
  ['vuelo', 'volar', 'aeropuerto'],
  ['conducir', 'conductor', 'conducción'],
  ['enseñar', 'enseñanza', 'profesor'],
  ['aprender', 'aprendizaje', 'aprendiz'],
  ['hablar', 'habla', 'hablante', 'charla'],
  ['escribir', 'escritura', 'escritor', 'escrito'],
  ['leer', 'lectura', 'lector'],
  ['pintar', 'pintura', 'pintor'],
  ['cantar', 'canción', 'cantante'],
  ['bailar', 'baile', 'bailarín'],
  ['nadar', 'natación', 'nadador'],
  ['jugar', 'juego', 'jugador', 'juguete'],
  ['deporte', 'deportista', 'deportivo'],
  ['comida', 'comer', 'comedor', 'comestible'],
  ['bebida', 'beber', 'bebedor'],
  ['sueño', 'soñar', 'dormir', 'dormitorio'],
  ['despertar', 'despertador', 'despierto'],
  ['limpio', 'limpiar', 'limpieza'],
  ['sucio', 'ensuciar', 'suciedad'],
  ['calor', 'caliente', 'calentar', 'calefacción'],
  ['frío', 'enfriar', 'resfriado'],
  ['seguro', 'seguridad', 'asegurar', 'inseguro'],
  ['peligro', 'peligroso', 'arriesgado'],
  ['fácil', 'facilidad', 'facilitar', 'fácilmente'],
  ['difícil', 'dificultad', 'dificultar'],
  ['posible', 'posibilidad', 'imposible', 'posiblemente'],
  ['necesario', 'necesidad', 'necesitar'],
  ['importante', 'importancia', 'importar'],
  ['rápido', 'rapidez', 'rápidamente'],
  ['lento', 'lentitud', 'lentamente'],
  ['claro', 'claridad', 'aclarar', 'claramente'],
  ['oscuro', 'oscuridad', 'oscurecer'],
  ['nuevo', 'novedad', 'nuevamente', 'renovar'],
  ['color', 'colorear', 'colorido'],
  ['precio', 'apreciar', 'precioso'],
  ['valor', 'valer', 'valioso', 'valiente'],
  ['fuerza', 'fuerte', 'fortalecer', 'esfuerzo'],
  ['dolor', 'doler', 'doloroso'],
  ['cuidado', 'cuidar', 'cuidadoso', 'descuidar'],
  ['esperanza', 'esperar', 'desesperanza'],
  ['cambio', 'cambiar', 'intercambiar'],
  ['construir', 'construcción', 'edificio'],
  ['decidir', 'decisión', 'decidido'],
  ['explicar', 'explicación', 'explicativo'],
  ['informar', 'información', 'informativo'],
  ['preparar', 'preparación', 'preparado'],
  ['organizar', 'organización', 'organizado'],
  ['comunicar', 'comunicación', 'comunidad'],
  ['educar', 'educación', 'educado', 'maleducado'],
  ['respeto', 'respetar', 'respetuoso'],
  ['confianza', 'confiar', 'confiable', 'desconfiar']
];

const PERSIAN_ANTONYM_PAIRS = [
  ['بزرگ', 'کوچک'], ['بلند', 'کوتاه'], ['گرم', 'سرد'], ['خوب', 'بد'],
  ['زیاد', 'کم'], ['آسان', 'سخت'], ['سریع', 'آهسته'], ['جدید', 'قدیمی'],
  ['جوان', 'پیر'], ['تمیز', 'کثیف'], ['روشن', 'تاریک'], ['باز', 'بسته'],
  ['پر', 'خالی'], ['شاد', 'غمگین'], ['خوشحال', 'غمگین'], ['ثروتمند', 'فقیر'],
  ['قوی', 'ضعیف'], ['گران', 'ارزان'], ['شیرین', 'تلخ'], ['خشک', 'خیس'],
  ['سنگین', 'سبک'], ['پهن', 'باریک'], ['چاق', 'لاغر'], ['زشت', 'زیبا'],
  ['درست', 'غلط'], ['راست', 'دروغ'], ['دوست', 'دشمن'], ['صلح', 'جنگ'],
  ['زندگی', 'مرگ'], ['روز', 'شب'], ['شروع', 'پایان'], ['صبح', 'شب'],
  ['دور', 'نزدیک'], ['بالا', 'پایین'], ['داخل', 'خارج'], ['جلو', 'عقب'],
  ['زود', 'دیر'], ['اول', 'آخر'], ['همیشه', 'هرگز'], ['مهربان', 'بدجنس'],
  ['مهربان', 'بی‌ادب'], ['مودب', 'بی‌ادب'], ['مؤدب', 'بی‌ادب'], ['امن', 'خطرناک'],
  ['آرام', 'عصبی'], ['بیدار', 'خواب'], ['زنده', 'مرده'], ['سالم', 'بیمار'],
  ['مفید', 'بی‌فایده'], ['قانونی', 'غیرقانونی'], ['عادلانه', 'ناعادلانه']
];

const CURATED_CONTRASTS = [
  ['si', 'sí'], ['el', 'él'], ['tu', 'tú'], ['mi', 'mí'], ['te', 'té'], ['se', 'sé'],
  ['mas', 'más'], ['solo', 'sólo'], ['esta', 'está'], ['estas', 'estás'], ['este', 'esté'],
  ['hablo', 'habló'], ['papa', 'papá'], ['como', 'cómo'], ['que', 'qué'], ['quien', 'quién'],
  ['donde', 'dónde'], ['cuando', 'cuándo'], ['cuanto', 'cuánto'], ['cual', 'cuál'],
  ['hola', 'ola'], ['casa', 'caza'], ['pero', 'perro'], ['caro', 'carro'],
  ['ves', 'vez'], ['has', 'haz'], ['bello', 'vello'], ['tubo', 'tuvo'], ['hierba', 'yerba'],
  ['callo', 'cayó'], ['abrazar', 'abrasar'], ['coser', 'cocer'], ['cerrar', 'serrar'],
  ['haya', 'halla'], ['vaya', 'valla'], ['sabia', 'savia'], ['bota', 'vota'],
  ['ahora', 'ahorra'], ['año', 'ano'], ['pena', 'peña'], ['mano', 'malo'],
  ['pelo', 'pero'], ['cama', 'casa'], ['mesa', 'misa'], ['rosa', 'roca'],
  ['amable', 'afable'], ['amable', 'amarte'], ['amar', 'amargo'],
  ['hombre', 'hambre'], ['hombro', 'hombre'], ['cielo', 'ciego'], ['llave', 'calle'],
  ['lleno', 'lento'], ['campo', 'tiempo'], ['suelo', 'sueño'], ['cuento', 'cuenta'],
  ['pueblo', 'puedo'], ['siento', 'ciento'], ['fuerza', 'puerta'], ['pecho', 'hecho'],
  ['cara', 'carta'], ['corto', 'carta'], ['parte', 'parque'], ['arte', 'antes'],
  ['vida', 'vista'], ['vino', 'vivo'], ['largo', 'lago'], ['lado', 'lago'],
  ['piso', 'peso'], ['paso', 'peso'], ['caso', 'casa'], ['vaso', 'paso'],
  ['ropa', 'sopa'], ['copa', 'sopa'], ['boca', 'roca'], ['nota', 'bota']
];

function damerauLevenshteinOne(a, b) {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (a === b) return false;
  if (la === lb) {
    let diffs = [];
    for (let i = 0; i < la; i++) {
      if (a[i] !== b[i]) diffs.push(i);
      if (diffs.length > 2) return false;
    }
    if (diffs.length === 1) return true;
    if (diffs.length === 2 && diffs[1] === diffs[0] + 1) {
      return a[diffs[0]] === b[diffs[1]] && a[diffs[1]] === b[diffs[0]];
    }
    return false;
  }
  const [shorter, longer] = la < lb ? [a, b] : [b, a];
  let i = 0, j = 0, skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i++;
      j++;
    } else if (!skipped) {
      skipped = true;
      j++;
    } else {
      return false;
    }
  }
  return true;
}

function phoneticSkeleton(word) {
  return stripAccents(word)
    .replace(/h/g, '')
    .replace(/v/g, 'b')
    .replace(/qu/g, 'k')
    .replace(/c([ei])/g, 's$1')
    .replace(/z/g, 's')
    .replace(/ll/g, 'y')
    .replace(/rr/g, 'r')
    .replace(/ge/g, 'je')
    .replace(/gi/g, 'ji');
}

function lexicalRootStem(word) {
  const w = stripAccents(word);
  if (w.length < 5) return null;
  const suffixes = [
    'amientos', 'imientos', 'amiento', 'imiento', 'aciones', 'iciones',
    'acion', 'icion', 'idades', 'idades', 'mente', 'anzas', 'encias', 'ancias',
    'adora', 'adores', 'edor', 'idora', 'idad', 'tad', 'anza', 'encia', 'ancia',
    'able', 'ible', 'ante', 'ente', 'ismo', 'ista', 'ero', 'era', 'oso', 'osa',
    'ivo', 'iva', 'ura', 'eza', 'eria', 'ito', 'ita', 'illo', 'illa',
    'arse', 'erse', 'irse', 'ar', 'er', 'ir', 'ado', 'ido', 'ando', 'iendo',
    'es', 'os', 'as', 'o', 'a', 'e'
  ];
  for (const s of suffixes) {
    if (w.endsWith(s) && w.length - s.length >= 4) {
      return w.slice(0, -s.length);
    }
  }
  return w.length >= 5 ? w : null;
}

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

  const conceptById = new Map();
  const normEsToConcepts = new Map();
  const singleWordEsToConcept = new Map();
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
    c._rawEs = primaryEs;
    c._normEs = normEs;
    c._tokens = tokenizeSpanish(primaryEs);
    c._variants = extractHeadwordVariants(primaryEs, c.entryType);
    c._faNorms = faList.map(normalizePersian).filter(Boolean);

    if (normEs) {
      if (!normEsToConcepts.has(normEs)) normEsToConcepts.set(normEs, []);
      normEsToConcepts.get(normEs).push(c);
    }

    if (c.entryType === 'WORD' && c._variants.length > 0) {
      for (const v of c._variants) {
        if (!v || v.includes(' ')) continue;
        const existing = singleWordEsToConcept.get(v);
        if (!existing || (existing.grammarRole !== 'VERB' && c.grammarRole === 'VERB')) {
          singleWordEsToConcept.set(v, c);
        }
        const noAcc = stripAccents(v);
        if (!noAccentSingleWordToConcepts.has(noAcc)) noAccentSingleWordToConcepts.set(noAcc, []);
        if (!noAccentSingleWordToConcepts.get(noAcc).includes(c)) {
          noAccentSingleWordToConcepts.get(noAcc).push(c);
        }
        if (c.grammarRole === 'VERB' && isSpanishInfinitive(v)) {
          if (!verbInfToConcept.has(v)) verbInfToConcept.set(v, c);
        }
      }
    } else if (c.entryType === 'PHRASE' && c._variants.length === 1) {
      const v = c._variants[0];
      if (!singleWordEsToConcept.has(v)) {
        singleWordEsToConcept.set(v, c);
      }
    }
  }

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

  const relationMap = new Map();
  const pairLinked = new Set();
  const relTypeCounts = {};

  function addRelation(sourceId, targetId, relationType, isBidirectional, confidence = 1.0, note = null) {
    if (!sourceId || !targetId || sourceId === targetId) return false;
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
    const pairKey = sourceId < targetId ? `${sourceId}|${targetId}` : `${targetId}|${sourceId}`;
    pairLinked.add(pairKey);
    relTypeCounts[relationType] = (relTypeCounts[relationType] || 0) + 1;
    return true;
  }

  function areAlreadyLinked(idA, idB) {
    const pairKey = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
    return pairLinked.has(pairKey);
  }

  // Rule A: NEGATIVE_FORM
  for (const c of concepts) {
    if (!c.isNegative) continue;
    const toks = c._tokens;
    if (!toks.length) continue;

    const stripped = toks.filter(t => !['no', 'nunca', 'jamás', 'tampoco', 'ni'].includes(t)).join(' ');
    if (stripped && stripped !== c._normEs && normEsToConcepts.has(stripped)) {
      const target = normEsToConcepts.get(stripped).find(x => !x.isNegative && x.id !== c.id);
      if (target) {
        addRelation(c.id, target.id, 'NEGATIVE_FORM', false, 0.96, 'شکل منفی');
      }
    }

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

  // Rule B: INFLECTED_FORM
  for (const c of concepts) {
    const normEs = c._normEs;
    const toks = c._tokens;
    if (!normEs) continue;

    if (toks.length === 1) {
      const w = toks[0];
      const verbTarget = conjugatedFormToVerbConcept.get(w);
      if (verbTarget && verbTarget.id !== c.id && c.grammarRole !== 'NOUN') {
        addRelation(c.id, verbTarget.id, 'INFLECTED_FORM', false, 0.93, 'صرف فعل');
      }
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

  // Rule C: DERIVED_FROM (morphological derivations)
  for (const c of concepts) {
    if (c.entryType !== 'WORD') continue;
    for (const w of c._variants) {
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
      if ((w.endsWith('ción') || w.endsWith('cion') || w.endsWith('sión') || w.endsWith('sion')) && w.length > 6) {
        const stem = w.slice(0, -4);
        const verbCands = [stem + 'r', stem.slice(0, -1) + 'ar', stem + 'ar', stem + 'er', stem + 'ir', stem.replace(/ac$/, 'ar')];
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
      if ((w.endsWith('dad') || w.endsWith('tad') || w.endsWith('eza') || w.endsWith('ura')) && w.length > 6) {
        const stem = w.slice(0, -3);
        const stem4 = w.length > 8 && w.endsWith('idad') ? w.slice(0, -4) : null;
        const candidates = [
          stem,
          stem + 'o',
          stem + 'e',
          stem4,
          stem4 ? stem4 + 'o' : null,
          stem4 && stem4.endsWith('bil') ? stem4.slice(0, -3) + 'ble' : null,
          stem.replace(/i$/, ''),
          stem.replace(/ci$/, 'z')
        ].filter(Boolean);
        for (const cand of candidates) {
          const target = singleWordEsToConcept.get(cand);
          if (target && target.id !== c.id && target.grammarRole === 'ADJECTIVE') {
            addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.9, 'اسم صفتی');
            break;
          }
        }
      }
      if ((w.endsWith('able') || w.endsWith('ible')) && w.length > 6) {
        const stem = w.slice(0, -4);
        for (const suf of ['ar', 'er', 'ir']) {
          const target = verbInfToConcept.get(stem + suf);
          if (target && target.id !== c.id) {
            addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.89, 'صفت مشتق از فعل');
            break;
          }
        }
      }
      if ((w.endsWith('ero') || w.endsWith('era') || w.endsWith('ista')) && w.length > 6) {
        const stem = w.endsWith('ista') ? w.slice(0, -4) : w.slice(0, -3);
        for (const cand of [stem, stem + 'a', stem + 'o', stem + 'e', stem + 'ar']) {
          const target = singleWordEsToConcept.get(cand);
          if (target && target.id !== c.id) {
            addRelation(c.id, target.id, 'DERIVED_FROM', false, 0.87, 'مشتق شغلی/نسبی');
            break;
          }
        }
      }
      for (const prefix of ['re', 'des', 'sobre', 'pre', 'entre', 'sub']) {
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
  }

  // Rule D: Curated & Persian-overlap SYNONYM (bidirectional)
  for (const group of CURATED_SYNONYMS) {
    const resolved = [];
    for (const w of group) {
      const hit = singleWordEsToConcept.get(w) || (normEsToConcepts.get(w) || [])[0];
      if (hit && !resolved.includes(hit)) resolved.push(hit);
    }
    for (let i = 0; i < resolved.length; i++) {
      for (let j = i + 1; j < resolved.length; j++) {
        addRelation(resolved[i].id, resolved[j].id, 'SYNONYM', true, 0.98, 'هم‌معنی');
      }
    }
  }

  const GENERIC_FA = new Set([
    'کردن', 'بودن', 'شدن', 'داشتن', 'گرفتن', 'دادن', 'زدن', 'رفتن', 'آمدن',
    'خوب', 'بد', 'بزرگ', 'کوچک', 'زیاد', 'کم', 'کار', 'چیز', 'جا', 'راه', 'روز', 'شب', 'بله', 'نه', 'مرد', 'زن'
  ]);
  const faToWordConcepts = new Map();
  for (const c of concepts) {
    if (c.entryType === 'SENTENCE' || c.isNegative) continue;
    if (c.entryType === 'PHRASE' && c._tokens.length > 2) continue;
    for (const fa of c._faNorms) {
      if (!fa || fa.length < 3 || fa.split(' ').length > 3) continue;
      if (GENERIC_FA.has(fa)) continue;
      if (!faToWordConcepts.has(fa)) faToWordConcepts.set(fa, []);
      if (!faToWordConcepts.get(fa).includes(c)) faToWordConcepts.get(fa).push(c);
    }
  }
  const synCounts = new Map();
  for (const [fa, list] of faToWordConcepts.entries()) {
    if (list.length < 2 || list.length > 6) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.grammarRole !== b.grammarRole) continue;
        if (a._normEs === b._normEs || stripAccents(a._normEs) === stripAccents(b._normEs)) continue;
        const sharedCount = a._faNorms.filter(x => b._faNorms.includes(x) && !GENERIC_FA.has(x)).length;
        if (sharedCount >= 2 || (fa.length >= 4 && !fa.includes(' ')) || (fa.length >= 7)) {
          if ((synCounts.get(a.id) || 0) < 4 && (synCounts.get(b.id) || 0) < 4) {
            if (addRelation(a.id, b.id, 'SYNONYM', true, sharedCount >= 2 ? 0.93 : 0.87, `معنی مشترک: ${fa}`)) {
              synCounts.set(a.id, (synCounts.get(a.id) || 0) + 1);
              synCounts.set(b.id, (synCounts.get(b.id) || 0) + 1);
            }
          }
        }
      }
    }
  }

  // Rule E: Curated, prefix & Persian-gloss ANTONYM (bidirectional)
  for (const [w1, w2] of CURATED_ANTONYMS) {
    const c1 = singleWordEsToConcept.get(w1) || (normEsToConcepts.get(w1) || [])[0];
    const c2 = singleWordEsToConcept.get(w2) || (normEsToConcepts.get(w2) || [])[0];
    if (c1 && c2 && c1.id !== c2.id) {
      addRelation(c1.id, c2.id, 'ANTONYM', true, 0.98, 'متضاد');
    }
  }
  for (const c of concepts) {
    if (c.entryType !== 'WORD') continue;
    for (const w of c._variants) {
      for (const pref of ['in', 'im', 'des', 'anti', 'i', 'a']) {
        if (w.startsWith(pref) && w.length > pref.length + 3) {
          const base = w.slice(pref.length);
          const target = singleWordEsToConcept.get(base);
          if (target && target.id !== c.id && target.grammarRole === c.grammarRole && !areAlreadyLinked(c.id, target.id)) {
            const faJoined = c._faNorms.join(' ');
            if (/(نا|بی|غیر|ضد|ن|برعکس)/.test(faJoined) || pref === 'des' || pref === 'anti') {
              addRelation(c.id, target.id, 'ANTONYM', true, 0.87, 'متضاد پیشوندی');
            }
          }
        }
      }
    }
  }
  const antCounts = new Map();
  for (const [fa1, fa2] of PERSIAN_ANTONYM_PAIRS) {
    const list1 = (faToWordConcepts.get(fa1) || []).filter(c => c.entryType === 'WORD');
    const list2 = (faToWordConcepts.get(fa2) || []).filter(c => c.entryType === 'WORD');
    for (const a of list1.slice(0, 3)) {
      for (const b of list2.slice(0, 3)) {
        if (a.id === b.id || a.grammarRole !== b.grammarRole || areAlreadyLinked(a.id, b.id)) continue;
        if ((antCounts.get(a.id) || 0) >= 3 || (antCounts.get(b.id) || 0) >= 3) continue;
        if (addRelation(a.id, b.id, 'ANTONYM', true, 0.88, `متضاد (${fa1} ↔ ${fa2})`)) {
          antCounts.set(a.id, (antCounts.get(a.id) || 0) + 1);
          antCounts.set(b.id, (antCounts.get(b.id) || 0) + 1);
        }
      }
    }
  }

  // Rule F: RELATED_TO (curated word families + shared >=5-char lexical root clusters)
  const relatedCounts = new Map();
  for (const family of CURATED_WORD_FAMILIES) {
    const resolved = [];
    for (const w of family) {
      const hit = singleWordEsToConcept.get(w) || (normEsToConcepts.get(w) || [])[0];
      if (hit && !resolved.includes(hit)) resolved.push(hit);
    }
    for (let i = 0; i < resolved.length; i++) {
      for (let j = i + 1; j < resolved.length; j++) {
        const a = resolved[i], b = resolved[j];
        if (areAlreadyLinked(a.id, b.id)) continue;
        if ((relatedCounts.get(a.id) || 0) >= 5 || (relatedCounts.get(b.id) || 0) >= 5) continue;
        if (addRelation(a.id, b.id, 'RELATED_TO', true, 0.92, 'هم‌ریشه / خانواده واژگانی')) {
          relatedCounts.set(a.id, (relatedCounts.get(a.id) || 0) + 1);
          relatedCounts.set(b.id, (relatedCounts.get(b.id) || 0) + 1);
        }
      }
    }
  }

  const rootBuckets = new Map();
  for (const c of concepts) {
    if (c.entryType !== 'WORD') continue;
    const w = c._variants[0];
    if (!w) continue;
    const stem = lexicalRootStem(w);
    if (!stem || stem.length < 5) continue;
    if (!rootBuckets.has(stem)) rootBuckets.set(stem, []);
    rootBuckets.get(stem).push(c);
  }
  for (const [, group] of rootBuckets.entries()) {
    if (group.length < 2 || group.length > 6) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i], b = group[j];
        if (areAlreadyLinked(a.id, b.id)) continue;
        if ((relatedCounts.get(a.id) || 0) >= 3 || (relatedCounts.get(b.id) || 0) >= 3) continue;
        if (addRelation(a.id, b.id, 'RELATED_TO', true, 0.84, 'هم‌ریشه / خانواده واژگانی')) {
          relatedCounts.set(a.id, (relatedCounts.get(a.id) || 0) + 1);
          relatedCounts.set(b.id, (relatedCounts.get(b.id) || 0) + 1);
        }
      }
    }
  }

  // Rule G: CONTRAST (orthographic minimal pairs, diacritics, phonetic homophones, spelling lookalikes)
  const contrastCounts = new Map();
  for (const [w1, w2] of CURATED_CONTRASTS) {
    const c1 = singleWordEsToConcept.get(w1) || (normEsToConcepts.get(w1) || [])[0];
    const c2 = singleWordEsToConcept.get(w2) || (normEsToConcepts.get(w2) || [])[0];
    if (c1 && c2 && c1.id !== c2.id && !areAlreadyLinked(c1.id, c2.id)) {
      if (addRelation(c1.id, c2.id, 'CONTRAST', true, 0.95, 'تشابه املایی / تلفظی')) {
        contrastCounts.set(c1.id, (contrastCounts.get(c1.id) || 0) + 1);
        contrastCounts.set(c2.id, (contrastCounts.get(c2.id) || 0) + 1);
      }
    }
  }

  // Accent pairs across all single words
  for (const [, list] of noAccentSingleWordToConcepts.entries()) {
    if (list.length < 2 || list.length > 4) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a._normEs === b._normEs || areAlreadyLinked(a.id, b.id)) continue;
        if (addRelation(a.id, b.id, 'CONTRAST', true, 0.95, 'تفاوت اکسان / املا')) {
          contrastCounts.set(a.id, (contrastCounts.get(a.id) || 0) + 1);
          contrastCounts.set(b.id, (contrastCounts.get(b.id) || 0) + 1);
        }
      }
    }
  }

  // Phonetic skeleton equivalence classes (silent h, b/v, c/s/z, ll/y)
  const phoneticBuckets = new Map();
  const singleWordEntries = [];
  for (const c of concepts) {
    if (c.entryType !== 'WORD') continue;
    const w = c._variants[0];
    if (!w || w.length < 3 || SPANISH_STOPWORDS.has(w)) continue;
    const bare = stripAccents(w);
    singleWordEntries.push({ c, bare });
    const skel = phoneticSkeleton(w);
    if (skel.length >= 3) {
      if (!phoneticBuckets.has(skel)) phoneticBuckets.set(skel, []);
      phoneticBuckets.get(skel).push(c);
    }
  }
  for (const [, list] of phoneticBuckets.entries()) {
    if (list.length < 2 || list.length > 4) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (areAlreadyLinked(a.id, b.id)) continue;
        if ((contrastCounts.get(a.id) || 0) >= 3 || (contrastCounts.get(b.id) || 0) >= 3) continue;
        if (addRelation(a.id, b.id, 'CONTRAST', true, 0.9, 'تشابه تلفظی / املایی')) {
          contrastCounts.set(a.id, (contrastCounts.get(a.id) || 0) + 1);
          contrastCounts.set(b.id, (contrastCounts.get(b.id) || 0) + 1);
        }
      }
    }
  }

  // Fast spelling-neighbor bucket (delete-1 signature on words len 4..10) to find orthographic minimal pairs in O(N)
  const delSigBuckets = new Map();
  for (const item of singleWordEntries) {
    const w = item.bare;
    if (w.length < 4 || w.length > 10) continue;
    for (let k = 0; k < w.length; k++) {
      const sig = w.slice(0, k) + '*' + w.slice(k + 1);
      if (!delSigBuckets.has(sig)) delSigBuckets.set(sig, []);
      delSigBuckets.get(sig).push(item);
    }
  }
  for (const [, items] of delSigBuckets.entries()) {
    if (items.length < 2 || items.length > 4) continue;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const A = items[i], B = items[j];
        if (A.c.id === B.c.id || A.bare === B.bare) continue;
        if (areAlreadyLinked(A.c.id, B.c.id)) continue;
        // Skip mere o/a or -s gender/number pairs of the same stem
        if (A.bare.slice(0, -1) === B.bare.slice(0, -1) && ['o', 'a', 'e', 's'].includes(A.bare.slice(-1)) && ['o', 'a', 'e', 's'].includes(B.bare.slice(-1))) {
          continue;
        }
        const sa = lexicalRootStem(A.bare), sb = lexicalRootStem(B.bare);
        if (sa && sb && sa === sb) continue;
        if ((contrastCounts.get(A.c.id) || 0) >= 2 || (contrastCounts.get(B.c.id) || 0) >= 2) continue;
        if (damerauLevenshteinOne(A.bare, B.bare)) {
          if (addRelation(A.c.id, B.c.id, 'CONTRAST', true, 0.82, 'کلمه هم‌ریخت (تشابه املایی)')) {
            contrastCounts.set(A.c.id, (contrastCounts.get(A.c.id) || 0) + 1);
            contrastCounts.set(B.c.id, (contrastCounts.get(B.c.id) || 0) + 1);
          }
        }
      }
    }
  }

  // Rule H: USED_IN (PHRASE -> up to 3 salient WORDs) & EXAMPLE_OF (SENTENCE -> up to 3 salient WORDs)
  const tokenFreq = new Map();
  for (const c of concepts) {
    const seen = new Set(c._tokens);
    for (const t of seen) {
      tokenFreq.set(t, (tokenFreq.get(t) || 0) + 1);
    }
  }

  function resolveTokenToWordConcept(tok) {
    if (!tok || SPANISH_STOPWORDS.has(tok) || tok.length < 3) return null;
    let target = verbInfToConcept.get(tok) || conjugatedFormToVerbConcept.get(tok) || singleWordEsToConcept.get(tok);
    if (!target && tok.endsWith('es') && tok.length > 4) {
      target = singleWordEsToConcept.get(tok.slice(0, -2));
    } else if (!target && tok.endsWith('s') && tok.length > 3) {
      target = singleWordEsToConcept.get(tok.slice(0, -1));
    }
    return target;
  }

  for (const c of concepts) {
    if (c.entryType === 'WORD' || c._tokens.length < 2) continue;
    const candidates = [];
    const seenTargets = new Set();
    for (const tok of c._tokens) {
      const target = resolveTokenToWordConcept(tok);
      if (!target || target.id === c.id || target.entryType !== 'WORD') continue;
      if (seenTargets.has(target.id) || areAlreadyLinked(c.id, target.id)) continue;
      seenTargets.add(target.id);
      const freq = tokenFreq.get(tok) || 999;
      const roleBonus = target.grammarRole === 'VERB' ? 1000 : (target.grammarRole === 'ADJECTIVE' ? 750 : 500);
      const score = roleBonus - Math.min(freq, 400);
      candidates.push({ target, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    const relType = c.entryType === 'SENTENCE' ? 'EXAMPLE_OF' : 'USED_IN';
    for (const item of candidates.slice(0, 3)) {
      addRelation(c.id, item.target.id, relType, false, 0.88, null);
    }
  }

  for (const c of concepts) {
    delete c._rawEs;
    delete c._normEs;
    delete c._tokens;
    delete c._variants;
    delete c._faNorms;
  }

  const relations = Array.from(relationMap.values());
  seed.exportedAt = `${TODAY}T12:00:00Z`;
  seed.data.relations = relations;

  const linked = new Set();
  for (const r of relations) {
    linked.add(r.sourceConceptId);
    linked.add(r.targetConceptId);
  }

  console.log('Classification counts:', roleCounts, 'negatives:', negativeCount);
  console.log('Total relations generated:', relations.length, '| Linked concepts:', linked.size, '/', concepts.length);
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
  manifest.changelogFa = 'پالایش جامع نقش‌های دستوری (به‌ویژه صفت‌ها و قیدها) و گسترش کامل گراف روابط واژگان شامل مترادف، متضاد، هم‌ریشه/خانواده واژگانی، تشابه املایی و تلفظی، اشتقاق، صرف فعل، صورت منفی و مثال در جمله.';
  manifest.changelogEn = 'Refined grammatical role classification and comprehensively enriched vocabulary graph with synonyms, antonyms, word families, orthographic/phonetic contrasts, derivations, inflections, negatives, and usage examples.';
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  for (const r of relations) {
    if (!conceptById.has(r.sourceConceptId) || !conceptById.has(r.targetConceptId) || r.sourceConceptId === r.targetConceptId) {
      throw new Error('Invalid relation detected: ' + JSON.stringify(r));
    }
  }
  console.log('Integrity verified! GZ size:', gzBuf.length, 'sha256:', sha256);
}

main();
