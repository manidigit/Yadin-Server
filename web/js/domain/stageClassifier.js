/**
 * Spanish-first 20-stage pedagogical fallback classifier for runtime classification
 * of global concepts not yet included in the static snapshot (mirror of scripts/classify_20_stages.py).
 */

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

const FUNCTION_WORDS_S1 = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'al', 'del',
  'yo', 'tú', 'tu', 'él', 'ella', 'usted', 'nosotros', 'nosotras', 'vosotros',
  'vosotras', 'ellos', 'ellas', 'ustedes', 'me', 'te', 'se', 'le', 'les', 'nos', 'os',
  'mi', 'mis', 'tus', 'su', 'sus', 'nuestro', 'nuestra', 'nuestros', 'nuestras',
  'vuestro', 'vuestra', 'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'esos', 'esas',
  'esto', 'eso', 'aquel', 'aquella', 'de', 'en', 'a', 'y', 'e', 'o', 'u', 'con',
  'sin', 'para', 'por', 'pero', 'porque', 'que', 'qué', 'quién', 'quien', 'dónde',
  'donde', 'cuándo', 'cuando', 'cómo', 'como', 'cuánto', 'cuánta', 'cuántos', 'cuál',
  'si', 'sí', 'no', 'ni', 'muy', 'más', 'menos', 'ya', 'también', 'tampoco', 'hay',
  'es', 'son', 'está', 'están', 'soy', 'eres', 'somos', 'estoy', 'estás', 'estamos',
]);

const STAGE1_CORE = new Set([
  'hola', '¡hola!', 'adiós', 'adios', 'hasta luego', 'hasta pronto', 'hasta mañana',
  'buenos días', '¡buenos días!', 'buen día', 'buen día / buenos días',
  'buenas tardes', 'buenas noches', 'por favor', 'gracias', 'muchas gracias',
  'de nada', 'perdón', 'perdon', 'disculpa', 'disculpe', 'lo siento', 'vale',
  'claro', 'claro / clara', 'de acuerdo', 'sí', 'si', 'no', 'ayuda', 'socorro',
  'no entiendo', 'no sé', 'no se', '¿qué tal?', 'que tal', '¿cómo estás?',
  '¿cómo está?', '¿qué pasa?', '¿cuánto?', '¿cuánto cuesta?', 'sin problema',
  'no pasa nada', '¡no pasa nada!', '¡por fin!', '¡eso es!', 'ya veo',
  'yo', 'tú', 'tu', 'él', 'el', 'ella', 'usted', 'nosotros', 'nosotras',
  'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes', 'él / ella',
  'nosotros / nosotras', 'ellos / ellas', 'mi / mis', 'tu / tus', 'este / esta', 'ese / esa',
  'de', 'en', 'a', 'y', 'o', 'con', 'sin', 'para', 'por', 'pero', 'porque', 'si', 'que',
  'qué', 'quién', 'quien', 'dónde', 'donde', 'cuándo', 'cuando', 'cómo', 'como',
  'cuánto', 'cuánto / cuánta', 'por qué', 'algo', 'nada', 'alguien', 'nadie',
  'todo', 'todo / toda', 'otro', 'otro / otra', 'muy', 'mucho', 'un poco', 'bien', 'mal',
  'ya', 'solo', 'solo / sola', 'también', 'tampoco', 'ahora', 'siempre', 'nunca',
  'aquí', 'allí', 'ahí', 'allí / ahí', 'hoy', 'ayer', 'mañana',
  'el hoy', 'el ayer', 'el/la mañana', 'el mañana / la mañana',
  'cero', 'uno', 'un / una', 'uno / una', 'dos', 'tres', 'cuatro', 'cinco', 'seis',
  'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
  'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'cien',
  'rojo', 'roja', 'azul', 'verde', 'amarillo', 'amarilla', 'negro', 'negra',
  'blanco', 'blanca', 'gris', 'naranja', 'rosa', 'marrón',
  'madre', 'mamá', 'padre', 'papá', 'hermano', 'hermana', 'hermano / hermana',
  'hijo', 'hija', 'familia', 'amigo', 'amiga', 'amigo / amiga', 'persona', 'gente',
  'hombre', 'mujer', 'niño', 'niña',
  'agua', 'pan', 'café', 'té', 'baño', 'casa', 'hogar', 'calle', 'ciudad', 'país',
  'comida', 'desayuno', 'almuerzo', 'cena', 'el almuerzo / la comida', 'leche',
  'vaso', 'taza', 'mesa', 'puerta', 'dinero', 'precio', 'tarjeta', 'billete',
  'cuenta', 'llave', 'teléfono', 'móvil', 'teléfono / móvil', 'tiempo', 'día',
  'noche', 'tarde', 'hora', 'minuto', 'segundo', 'semana', 'mes', 'año', 'fecha',
  'nombre', 'apellido', 'edad', 'dirección', 'número', 'lugar', 'cosa', 'trabajo',
  'problema', 'pregunta', 'respuesta', 'hospital', 'tienda', 'estación',
  'coche', 'auto', 'el coche / el auto', 'autobús', 'metro', 'tren', 'taxi',
  'ser', 'estar', 'tener', 'hacer', 'ir', 'venir', 'querer', 'poder', 'saber',
  'conocer', 'decir', 'dar', 'ver', 'hablar', 'comer', 'beber', 'vivir', 'dormir',
  'trabajar', 'gustar', 'necesitar', 'pensar', 'creer', 'llamar', 'llegar', 'salir',
  'entrar', 'volver', 'poner', 'tomar', 'llevar', 'traer', 'esperar', 'preguntar',
  'responder', 'entender', 'comprender', 'aprender', 'empezar', 'terminar',
  'ayudar', 'mirar', 'escuchar', 'leer', 'escribir', 'abrir', 'cerrar',
  'subir', 'bajar', 'comprar', 'pagar', 'costar', 'cambiar', 'buscar', 'encontrar',
]);

const STAGE2_LEXICON = new Set([
  'arroz', 'fruta', 'ensalada', 'carne', 'pollo', 'pescado', 'huevo', 'queso',
  'sopa', 'patata', 'tomate', 'manzana', 'plátano', 'azúcar', 'sal', 'aceite',
  'cerveza', 'vino', 'zumo', 'jugo', 'helado', 'postre', 'chocolate', 'mantequilla',
  'verdura', 'limón', 'cebolla', 'ajo', 'mandarina', 'hamburguesa', 'mermelada',
  'pizza', 'sándwich', 'pastel', 'panadería',
  'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo',
  'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa', 'mil',
  'medianoche', 'mediodía',
  'pronto', 'temprano', 'todavía', 'aún', 'luego', 'después', 'antes', 'a veces',
  'casi', 'primero', 'primero / primera', 'último', 'último / última', 'mismo',
  'mismo / misma', 'juntos', 'juntas', 'de noche',
  'bueno', 'buena', 'buen', 'malo', 'mala', 'grande', 'gran', 'pequeño', 'pequeña',
  'nuevo', 'nueva', 'viejo', 'vieja', 'fácil', 'difícil', 'mejor', 'peor',
  'alto', 'alta', 'bajo', 'baja', 'largo', 'larga', 'corto', 'corta',
  'frío', 'fría', 'caliente', 'caro', 'cara', 'barato', 'barata',
  'feliz', 'triste', 'alegría', 'cansado', 'cansada', 'listo', 'lista',
  'ocupado', 'ocupada', 'libre', 'abierto', 'abierta', 'cerrado', 'cerrada',
  'lleno', 'llena', 'vacío', 'vacía', 'seguro', 'segura', 'importante',
  'posible', 'imposible', 'normal', 'raro', 'rara', 'diferente', 'igual', 'real',
  'verdadero', 'falso', 'correcto', 'fuerte', 'débil', 'duro', 'blando', 'ligero', 'pesado',
  'derecha', 'izquierda', 'recto', 'recta', 'cerca', 'lejos', 'dentro', 'fuera',
  'arriba', 'abajo', 'delante', 'detrás',
  'pasar', 'quedar', 'recordar', 'olvidar', 'seguir', 'dejar', 'sentir', 'sentirse',
  'intentar', 'probar', 'funcionar', 'servir', 'romper', 'explicar', 'mover',
  'moverse', 'parar', 'continuar', 'comenzar', 'perder', 'ganar', 'usar', 'utilizar',
  'preferir', 'elegir', 'decidir', 'avisar', 'contestar', 'cuidar', 'descansar',
  'limpiar', 'preparar', 'cocinar', 'viajar', 'pasear', 'caminar', 'andar',
  'correr', 'saltar', 'enseñar', 'estudiar', 'reír', 'llorar', 'gritar',
  'tengo hambre', 'tengo sed', 'tengo frío', 'tengo calor', 'tengo sueño',
  'quiero agua', 'estoy cansado', 'estoy cansada', 'me siento solo', 'estoy solo',
  'escuela', 'colegio', 'clase', 'libro', 'papel', 'bolígrafo', 'lápiz',
  'viaje', 'camino', 'lado', 'parte', 'idea', 'verdad', 'mentira', 'razón',
  'ejemplo', 'motivo', 'situación', 'historia', 'noticia', 'mensaje', 'correo',
  'plato', 'cuchara', 'tenedor', 'cuchillo', 'reloj', 'gafas', 'maleta', 'mochila',
  'ropa', 'zapato', 'vez', 'la vez',
]);

const STAGE3_LEXICON = new Set([
  'parada', 'aeropuerto', 'puerto', 'hotel', 'restaurante', 'bar', 'cafetería',
  'banco', 'farmacia', 'supermercado', 'mercado', 'plaza', 'parque', 'playa',
  'museo', 'cine', 'teatro', 'iglesia', 'oficina', 'comisaría', 'embajada',
  'edificio', 'piso', 'suelo', 'esquina', 'semáforo', 'paso de cebra', 'cruce',
  'carretera', 'mapa', 'entrada', 'salida', 'taquilla', 'andén', 'asiento',
  'avión', 'barco', 'bicicleta', 'bici', 'la bicicleta / la bici', 'moto',
  'motocicleta', 'motocicleta / moto', 'camión', 'ambulancia', 'tráfico',
  'transporte', 'pasajero', 'pasajera', 'viajero', 'viajera', 'bache',
  'coger un taxi', 'tomar un taxi', 'girar a la derecha', 'girar a la izquierda',
  'todo recto', '¿dónde está el baño?', 'coche eléctrico',
  'cuerpo', 'cabeza', 'cara', 'ojo', 'ojos', 'oreja', 'oído', 'nariz', 'boca',
  'diente', 'dientes', 'lengua', 'cuello', 'garganta', 'hombro', 'brazo', 'mano',
  'dedo', 'pecho', 'espalda', 'estómago', 'barriga', 'pierna', 'rodilla', 'pie',
  'pies', 'músculo', 'músculos', 'piel', 'pelo', 'sangre', 'corazón', 'salud',
  'médico', 'doctora', 'doctor', 'enfermero', 'enfermera', 'paciente', 'clínica',
  'fiebre', 'dolor', 'gripe', 'tos', 'resfriado', 'alergia', 'herida', 'cita',
  'medicamento', 'medicina', 'pastilla', 'receta', 'enfermo', 'enferma', 'sano', 'sana',
  'vivo', 'viva', 'muerto', 'muerta', 'abrazo', 'un abrazo',
  'me duele la cabeza', 'me duele el estómago', 'me duele la espalda',
  'me duele la rodilla', 'me duele la garganta', 'me duele la mano',
  'me duele el pecho', 'me duele el brazo', 'me duelen las piernas',
  'me duelen los músculos', 'me duelen los pies', 'me duelen los pies.',
  'me duelen los oídos', 'me duele aquí', 'me duele aquí.', 'me duele mucho',
  'me duele todo', 'me duele todo.', 'tengo fiebre', 'tengo gripe', 'tengo tos',
  'tengo alergia', 'tengo dolor de cabeza', 'tengo dolor de espalda',
  'tengo dolor de estómago', 'no me encuentro bien', 'estoy resfriado',
  'estoy resfriado / resfriada', 'me cuesta respirar', 'me cuesta respirar.',
  'no puedo dormir', 'no puedo dormir.', 'no puedo respirar bien',
  'silla', 'sillón', 'sofá', 'cama', 'almohada', 'sábana', 'manta', 'armario',
  'espejo', 'lámpara', 'luz', 'techo', 'ventana', 'pared', 'pasillo', 'balcón',
  'terraza', 'garaje', 'jardín', 'escalera', 'ascensor', 'ducha', 'toalla', 'jabón',
  'váter', 'grifo', 'botella', 'caja', 'bolsa', 'televisión', 'ordenador',
  'limpiador', 'jarra',
  'faltar', 'sobrar', 'caer', 'acabar', 'prometer', 'conseguir', 'lograr',
  'girar', 'doblar', 'cruzar', 'aparcar', 'conducir', 'manejar', 'respirar',
  'toser', 'doler', 'curar', 'visitar', 'invitar',
]);

const STAGE4_LEXICON = new Set([
  'la cuenta, por favor', 'una mesa para dos', '¿hay parking?', '¿hay restaurante?',
  '¿hay mucho tráfico?', '¿puedo pagar con tarjeta?', '¿puedo aparcar aquí?',
  'la carta', 'el menú', 'camarero', 'camarera', 'cliente', 'servicio', 'propina',
  'cambio', 'efectivo', 'talla', 'descuento', 'oferta', 'recibo', 'probador',
  'camisa', 'camiseta', 'pantalón', 'pantalones', 'vaqueros', 'vestido', 'falda',
  'abrigo', 'chaqueta', 'jersey', 'calcetines', 'zapatos', 'botas', 'sombrero',
  'gorra', 'bolso', 'cinturón', 'paraguas',
  'sol', 'lluvia', 'nieve', 'viento', 'nube', 'nubes', 'tormenta', 'niebla', 'calor', 'clima',
  'al lado', 'enfrente', 'encima', 'debajo', 'esta noche', 'por la noche', 'esta tarde',
  'mesita de noche', 'lámpara de noche', 'que aproveche', 'que aproveche.',
  'mira', '¡mira!', 'ven', 'dime', 'dígame', '¿dígame?', 'espera', 'espere',
  'abre', 'cierra', 'pasa', 'oye', 'oiga', 'venga', '¡venga!', 'toma', 'tome',
  'dame', 'deme', 'vamos', 'entra', 'sal', 'tranquilo', 'tranquila', '¡tranquilo!',
  '¡tranquila!', 'cuidado', 'silencio', 'perdona', 'perdone',
  'llamarse', 'levantarse', 'ducharse', 'acostarse', 'lavarse', 'vestirse',
  'sentarse', 'quedarse', 'despertar', 'despertarse', 'dormirse',
]);

const STAGE5_LEXICON = new Set([
  'profesor', 'profesora', 'maestro', 'maestra', 'cocinero', 'cocinera',
  'conductor', 'conductora', 'trabajador', 'jefe', 'jefa', 'empleado', 'empleada',
  'vendedor', 'vendedora', 'policía', 'bombero', 'bombero / bombera', 'abogado',
  'ingeniero', 'arquitecto', 'periodista', 'artista', 'músico', 'actor', 'actriz',
  'estudiante', 'jardinero', 'jardinero / jardinera', 'pescador', 'pescador / pescadora',
  'técnico', 'bastante', 'demasiado', 'apenas', 'casi siempre', 'casi nunca',
  'a menudo', 'de vez en cuando', 'todos los días', 'a diario', 'cada día', 'cada vez',
  'voy', 'vas', 'va', 'vamos', 'vais', 'van',
  'vengo', 'vienes', 'viene', 'venimos', 'venís', 'vienen',
  'tengo', 'tienes', 'tiene', 'tenemos', 'tenéis', 'tienen',
  'digo', 'dices', 'dice', 'decimos', 'decís', 'dicen',
  'hago', 'haces', 'hace', 'hacemos', 'hacéis', 'hacen',
  'sé', 'sabes', 'sabe', 'sabemos', 'sabéis', 'saben',
  'puedo', 'puedes', 'puede', 'podemos', 'podéis', 'pueden',
  'quiero', 'quieres', 'quiere', 'queremos', 'queréis', 'quieren',
  'pongo', 'salgo', 'traigo', 'oigo', 'conozco', 'veo', 'doy', 'estoy', 'soy',
  'deber', 'soler', 'parecer', 'parecerse',
]);

const STAGE6_LEXICON = new Set([
  'salsa', 'ingredientes', 'ingrediente', 'receta', 'harina', 'levadura', 'vinagre',
  'pimienta', 'especias', 'hierbas', 'sartén', 'olla', 'cazuela', 'horno', 'microondas',
  'nevera', 'frigorífico', 'congelador', 'lavadora', 'secadora', 'lavavajillas',
  'plancha', 'aspiradora', 'tostadora', 'cafetera', 'batidora', 'fregadero',
  'hervir', 'freír', 'sofreír', 'asar', 'hornear', 'cortar', 'picar', 'mezclar', 'batir',
  'añadir', 'pelar', 'ordenar', 'planchar', 'barrer', 'fregar', 'tender',
  'poco hecho', 'poco hecho.', 'muy hecho', 'muy hecho.', '¿tenéis arroz?', '¿viene con ensalada?',
  'abuelo', 'abuela', 'tío', 'tía', 'tío / tía', 'primo', 'prima', 'sobrino', 'sobrina',
  'suegro', 'suegra', 'cuñado', 'cuñada', 'yerno', 'nuera', 'nieto', 'nieta',
  'marido', 'esposo', 'esposa', 'novio', 'novia', 'pareja', 'boda', 'matrimonio',
  'me gusta', 'te gusta', 'le gusta', 'nos gusta', 'me encanta', 'me interesa',
  'me parece', 'me importa', 'me falta', 'me sobra', 'me molesta',
]);

const STAGE7_LEXICON = new Set([
  'equipaje', 'reserva', 'pasaporte', 'visado', 'vuelo', 'embarque', 'aduana',
  'retraso', 'cancelación', 'itinerario', 'excursión', 'turismo', 'turista', 'guía',
  'check-in', 'check-out',
  'oficina', 'reunión', 'empresa', 'compañía', 'negocio', 'proyecto', 'contrato',
  'sueldo', 'salario', 'horario', 'turno', 'descanso', 'vacaciones', 'festivo',
  'currículum', 'entrevista', 'puesto', 'tarea', 'informe', 'carpeta', 'archivo',
  'documento', 'firma', 'sello', 'agenda', 'calendario', 'fin de semana',
  'deporte', 'fútbol', 'baloncesto', 'tenis', 'natación', 'gimnasio', 'partido', 'equipo',
  'piscina', 'estadio', 'entrenamiento', 'senderismo', 'camping', 'isla',
]);

const STAGE8_LEXICON = new Set([
  'amable', 'simpático', 'simpática', 'antipático', 'antipática', 'educado', 'educada',
  'nervioso', 'nerviosa', 'cómodo', 'cómoda', 'incómodo', 'limpio', 'limpia',
  'sucio', 'sucia', 'rápido', 'rápida', 'lento', 'lenta', 'divertido', 'divertida',
  'aburrido', 'aburrida', 'interesante', 'peligroso', 'peligrosa', 'alegre',
  'contento', 'contenta', 'enfadado', 'enfadada', 'preocupado', 'asustado',
  'sorprendido', 'emocionado', 'orgulloso', 'tímido', 'valiente', 'generoso', 'egoísta',
  'honesto', 'sincero', 'puntual', 'paciente', 'impaciente', 'perezoso',
  'inteligente', 'tonto', 'guapo', 'guapa', 'feo', 'fea', 'joven', 'mayor', 'menor',
  'moderno', 'antiguo', 'útil', 'inútil', 'necesario', 'suficiente', 'gratuito', 'perfecto',
]);

const IRREG_PRETERITE = new Set([
  'fui', 'fuiste', 'fue', 'fuimos', 'fuisteis', 'fueron',
  'hice', 'hiciste', 'hizo', 'hicimos', 'hicisteis', 'hicieron',
  'tuve', 'tuviste', 'tuvo', 'tuvimos', 'tuvisteis', 'tuvieron',
  'estuve', 'estuviste', 'estuvo', 'estuvimos', 'estuvisteis', 'estuvieron',
  'pude', 'pudiste', 'pudo', 'pudimos', 'pudisteis', 'pudieron',
  'puse', 'pusiste', 'puso', 'pusimos', 'pusisteis', 'pusieron',
  'supe', 'supiste', 'supo', 'supimos', 'supisteis', 'supieron',
  'vine', 'viniste', 'vino', 'vinimos', 'vinisteis', 'vinieron',
  'dije', 'dijiste', 'dijo', 'dijimos', 'dijisteis', 'dijeron',
  'traje', 'trajiste', 'trajo', 'trajimos', 'trajisteis', 'trajeron',
  'quise', 'quisiste', 'quiso', 'quisimos', 'quisisteis', 'quisieron',
  'di', 'diste', 'dio', 'dimos', 'disteis', 'dieron',
  'vi', 'viste', 'vio', 'vimos', 'visteis', 'vieron',
  'anduve', 'anduviste', 'anduvo', 'anduvimos', 'anduvisteis', 'anduvieron',
  'hube', 'hubiste', 'hubo', 'hubimos', 'hubisteis', 'hubieron',
  'conduje', 'condujo', 'condujeron', 'produje', 'produjo', 'produjeron',
  'dormí', 'durmió', 'durmieron', 'pedí', 'pidió', 'pidieron',
  'sentí', 'sintió', 'sintieron', 'morí', 'murió', 'murieron',
  'leí', 'leyó', 'leyeron', 'oí', 'oyó', 'oyeron', 'caí', 'cayó', 'cayeron',
  'nació', 'nacieron', 'asistieron',
]);

const IRREG_IMPERFECT = new Set([
  'era', 'eras', 'éramos', 'erais', 'eran',
  'iba', 'ibas', 'íbamos', 'ibais', 'iban',
  'veía', 'veías', 'veíamos', 'veíais', 'veían',
]);

const IRREG_FUTURE = new Set([
  'haré', 'harás', 'hará', 'haremos', 'haréis', 'harán',
  'podré', 'podrás', 'podrá', 'podremos', 'podréis', 'podrán',
  'tendré', 'tendrás', 'tendrá', 'tendremos', 'tendréis', 'tendrán',
  'vendré', 'vendrás', 'vendrá', 'vendremos', 'vendréis', 'vendrán',
  'diré', 'dirás', 'dirá', 'diremos', 'diréis', 'dirán',
  'pondré', 'pondrás', 'pondrá', 'pondremos', 'pondréis', 'pondrán',
  'saldré', 'saldrás', 'saldrá', 'saldremos', 'saldréis', 'saldrán',
  'sabré', 'sabrás', 'sabrá', 'sabremos', 'sabréis', 'sabrán',
  'querré', 'querrás', 'querrá', 'querremos', 'querréis', 'querrán',
  'habré', 'habrás', 'habrá', 'habremos', 'habréis', 'habrán',
  'seré', 'serás', 'será', 'seremos', 'seréis', 'serán',
  'iré', 'irás', 'irá', 'iremos', 'iréis', 'irán',
  'valdré', 'valdrá', 'cabré', 'cabrá',
]);

const IRREG_CONDITIONAL = new Set([
  'haría', 'harías', 'haríamos', 'haríais', 'harían',
  'podría', 'podrías', 'podríamos', 'podríais', 'podrían',
  'tendría', 'tendrías', 'tendríamos', 'tendríais', 'tendrían',
  'vendría', 'vendrías', 'vendríamos', 'vendríais', 'vendrían',
  'diría', 'dirías', 'diríamos', 'diríais', 'dirían',
  'pondría', 'pondrías', 'pondríamos', 'pondríais', 'pondrían',
  'saldría', 'saldrías', 'saldríamos', 'saldríais', 'saldrían',
  'sabría', 'sabrías', 'sabríamos', 'sabríais', 'sabrían',
  'querría', 'querrías', 'querríamos', 'querríais', 'querrían',
  'habría', 'habrías', 'habríamos', 'habríais', 'habrían',
  'sería', 'serías', 'seríamos', 'seríais', 'serían',
  'iría', 'irías', 'iríamos', 'iríais', 'irían',
  'gustaría', 'encantaría', 'importaría', 'debería', 'deberías', 'deberíamos', 'quisiera',
]);

const IMPERFECT_SUBJ_WORDS = new Set([
  'fuera', 'fueras', 'fuéramos', 'fueran', 'fuese', 'fuesen',
  'tuviera', 'tuvieras', 'tuviéramos', 'tuvieran', 'tuviese',
  'hiciera', 'hicieras', 'hiciéramos', 'hicieran', 'hiciese',
  'pudiera', 'pudieras', 'pudiéramos', 'pudieran', 'pudiese',
  'hubiera', 'hubieras', 'hubiéramos', 'hubieran', 'hubiese',
  'supiera', 'viniera', 'dijera', 'pusiera', 'diera', 'viera', 'estuviera', 'estuviese',
]);

const SUBJ_PRESENT_IRREG = new Set([
  'sea', 'seas', 'seamos', 'seáis', 'sean',
  'esté', 'estés', 'estemos', 'estéis', 'estén',
  'vaya', 'vayas', 'vayamos', 'vayáis', 'vayan',
  'tenga', 'tengas', 'tengamos', 'tengáis', 'tengan',
  'haga', 'hagas', 'hagamos', 'hagáis', 'hagan',
  'diga', 'digas', 'digamos', 'digáis', 'digan',
  'ponga', 'pongas', 'pongamos', 'pongáis', 'pongan',
  'venga', 'vengas', 'vengamos', 'vengáis', 'vengan',
  'salga', 'salgas', 'salgamos', 'salgáis', 'salgan',
  'pueda', 'puedas', 'podamos', 'podáis', 'puedan',
  'quiera', 'quieras', 'queramos', 'queráis', 'quieran',
  'sepa', 'sepas', 'sepamos', 'sepáis', 'sepan',
  'dé', 'des', 'demos', 'deis', 'den',
  'vea', 'veas', 'veamos', 'veáis', 'vean',
  'oiga', 'oigas', 'oigamos', 'oigáis', 'oigan',
  'conozca', 'conduzca', 'traduzca', 'produzca', 'parezca',
  'traiga', 'caiga', 'haya',
]);

const FORMAL_IMPERATIVE_WORDS = new Set([
  'añada', 'ponga', 'gire', 'doble', 'siga', 'tome', 'espere', 'abra', 'cierre',
  'haga', 'diga', 'tenga', 'vaya', 'venga', 'suba', 'baje', 'freme', 'frene', 'pare',
  'señalice', 'compruebe', 'revise', 'mantenga', 'reduzca', 'respete', 'túmbese', 'siéntese',
]);

const RIA_NOUNS = new Set([
  'panadería', 'frutería', 'carnicería', 'pescadería', 'pastelería', 'heladería',
  'cafetería', 'pizzería', 'librería', 'papelería', 'ferretería', 'joyería',
  'relojería', 'zapatería', 'peluquería', 'barbería', 'lavandería', 'tintorería',
  'sastrería', 'mercería', 'floristería', 'perfumería', 'droguería', 'enfermería',
  'cirugía', 'policía', 'guardería', 'portería', 'conserjería', 'secretaría',
  'comisaría', 'alegría', 'mayoría', 'minoría', 'categoría', 'teoría', 'energía',
  'batería', 'avería', 'tubería', 'cañería', 'carrocería', 'tapicería', 'bujía',
  'galería', 'lotería', 'tontería', 'bobería', 'grosería', 'porquería', 'ingeniería',
  'economía', 'autonomía', 'anatomía', 'radiografía', 'ecografía', 'alergología',
  'cardiología', 'psiquiatría', 'pediatría', 'geriatría', 'odontología', 'mercancía',
  'garantía', 'compañía', 'estadía', 'estantería', 'cristalería', 'cubertería',
  'día', 'mediodía', 'tía', 'guía', 'vía', 'autovía', 'tranvía', 'melodía', 'poesía',
  'fantasía', 'cortesía', 'hipocresía', 'ironía', 'armonía', 'simpatía', 'empatía',
  'agonía', 'manía', 'sangría', 'fotografía', 'geografía', 'biografía', 'ortografía',
  'tecnología', 'ideología', 'biología', 'psicología', 'sociología', 'ecología',
]);

const PRETERITE_O_NOUNS = new Set([
  'avión', 'camión', 'ratón', 'limón', 'melón', 'jamón', 'jabón', 'balón', 'sillón',
  'cajón', 'salón', 'buzón', 'botón', 'carbón', 'algodón', 'corazón', 'perdón', 'buró',
  'dominó', 'bongó', 'rococó', 'plató', 'menú', 'champú', 'tabú', 'bambú', 'iglú',
]);

const NON_PAST_IMPERF_WORDS = new Set([
  'sábana', 'cabaña', 'calabaza', 'caravana', 'guayaba', 'sílaba',
  'día', 'días', 'tía', 'tías', 'mía', 'mías', 'fría', 'frías', 'vacía', 'vacías',
  'guía', 'guías', 'vía', 'vías', 'manía', 'bujía', 'batería', 'avería',
]);

const TECH_DRIVING_WORDS = [
  'alternador', 'catalizador', 'radiador', 'servomotor', 'cigüeñal',
  'árbol de levas', 'embrague', 'palanca de cambios', 'pastilla de freno',
  'disco de freno', 'amortiguador', 'dirección asistida', 'bujía',
  'pistón', 'cilindro', 'culata', 'cárter', 'diferencial',
  'neumático', 'banda de rodadura', 'aquaplaning', 'derrape',
  'tacógrafo', 'catadióptrico', 'luz de gálibo',
  'deslumbramiento', 'distancia de detención', 'distancia de frenado',
  'distancia de reacción', 'tiempo de reacción', 'alcoholemia', 'etilómetro',
  'inmovilización', 'permiso por puntos', 'masa máxima autorizada', 'remolque',
  'semirremolque', 'vehículo articulado', 'cuadriciclo', 'ciclomotor',
  'trolebús', 'calzada', 'arcén', 'mediana', 'bordillo',
  'carril reversible', 'carril adicional', 'red viaria', 'isleta',
  'cebreado', 'resalto', 'badén', 'visibilidad reducida',
  'parte amistoso', 'adherencia', 'frenada de emergencia', 'itv',
];

const TECH_MEDICAL_WORDS = [
  'cuádriceps', 'deltoides', 'rótula', 'tímpano',
  'tabique', 'encía', 'paladar', 'frenillo', 'juanete', 'nudillo',
  'vena', 'arteria', 'aorta', 'vesícula', 'glóbulo', 'médula',
  'disco intervertebral', 'ligamento', 'cordón umbilical', 'cavidad torácica',
  'pabellón auricular', 'fosa nasal', 'marcapasos', 'quirófano',
  'osteoporosis', 'cirrosis', 'faringitis', 'gastritis', 'úlcera',
  'esguince', 'antiséptico', 'antiácido', 'antihistamínico', 'antibiótico',
  'analgésico', 'anestesia', 'cesárea', 'biopsia', 'electrocardiograma',
  'paro cardíaco', 'válvula cardíaca', 'insuficiencia renal', 'hígado',
  'riñón', 'páncreas', 'bazo', 'tiroides', 'tráquea', 'laringe',
  'esófago', 'duodeno', 'próstata', 'útero', 'ovario',
  'neurona', 'coágulo', 'embolia', 'trombosis',
  'infarto', 'antígenos', 'patógeno', 'contraindicación', 'posología',
  'intravenoso', 'cardiovascular', 'neurológico',
];

const PROVERBS_REFRANES = [
  'más vale pájaro en mano', 'pájaro en mano', 'no hay mal que por bien no venga',
  'dos no discuten si uno no quiere', 'poderoso caballero es don dinero',
  'a caballo regalado', 'a buen entendedor', 'al mal tiempo buena cara',
  'camarón que se duerme', 'cría cuervos', 'de tal palo tal astilla',
  'dime con quién andas', 'el que mucho abarca', 'en boca cerrada no entran moscas',
  'hombre prevenido vale por dos', 'lo que no mata engorda', 'más vale tarde que nunca',
  'no dejes para mañana', 'ojos que no ven', 'perro ladrador', 'quien bien te quiere',
  'tener más años que matusalén', 'vivir a cuerpo de rey', 'a falta de pan',
  'agua pasada no mueve molino', 'cada loco con su tema', 'el hábito no hace al monje',
  'no hay tu tía', 'no es oro todo lo que reluce', 'por la boca muere el pez',
  'quien siembra vientos', 'zapatero a tus zapatos',
];

const COLLOCATIONS_STAGE16 = [
  'darse cuenta', 'ponerse de acuerdo', 'echar una mano', 'tener en cuenta',
  'hacer caso', 'tomar una decisión', 'tener ganas', 'valer la pena', 'merecer la pena',
  'fijarse en', 'convertirse en', 'hacerse cargo', 'llevar a cabo', 'dar un paseo',
  'echar de menos', 'estar de acuerdo', 'ponerse en contacto', 'tener lugar',
  'dar igual', 'dar la vuelta', 'ir de compras', 'sacar provecho',
  'de hecho', 'sin embargo', 'por lo visto', 'a propósito', 'por un lado', 'por otro lado',
  'en cambio', 'respecto a', 'con respecto a', 'a pesar de', 'sin lugar a dudas',
  'por si acaso', 'de todas formas', 'de todas maneras', 'a la vez', 'en realidad',
  'es decir', 'o sea', 'al menos', 'por lo menos', 'no obstante', 'sin duda',
  'acabar de', 'dejar de', 'volver a', 'ponerse a',
];

const IDIOMS_SLANG_STAGE17 = [
  'ser pan comido', 'soltar la pasta', 'ser la leche', 'ser la pera', 'media naranja',
  'luna de miel', 'estar como un tren', 'estar en tu salsa', 'ser un crack',
  'ser un fenómeno', 'ser coser y cantar', 'ser la caña', 'ser la hostia',
  'tener mala pinta', 'tener rollo', 'tener un cacao', 'tener pájaros en la cabeza',
  'en un abrir y cerrar de ojos', 'costar un ojo de la cara', 'meter la pata',
  'tomar el pelo', 'estar en las nubes', 'quedarse de piedra', 'no tener ni idea',
  'ni idea', '¡qué va!', 'guay', 'mola', 'molar', 'chulo', 'chula', 'tío bueno',
  'qué pasa, tío', 'huevón', 'cagarla', 'liarla', '¡caracoles!', '¡ostras!',
  'estar hasta', 'madre del amor de dios', 'por la gracia de dios',
  'estar como una cabra', 'importar un pimiento', 'no dar pie con bola',
  'ponerse las pilas', 'tirar la toalla', 'tomarse el pelo', 'dar en el clavo',
];

const CORE_INFINITIVE_STAGES = new Map([
  ...[
    'ser', 'estar', 'tener', 'hacer', 'ir', 'venir', 'querer', 'poder', 'saber',
    'conocer', 'decir', 'dar', 'ver', 'hablar', 'comer', 'beber', 'vivir', 'dormir',
    'trabajar', 'gustar', 'necesitar', 'pensar', 'creer', 'llamar', 'llegar', 'salir',
    'entrar', 'volver', 'poner', 'tomar', 'llevar', 'traer', 'esperar', 'preguntar',
    'responder', 'entender', 'comprender', 'aprender', 'empezar', 'terminar',
    'ayudar', 'mirar', 'escuchar', 'leer', 'escribir', 'abrir', 'cerrar',
    'subir', 'bajar', 'comprar', 'pagar', 'costar', 'cambiar', 'buscar', 'encontrar',
  ].map((v) => [v, 1]),
  ...[
    'pasar', 'quedar', 'recordar', 'olvidar', 'seguir', 'dejar', 'sentir', 'sentirse',
    'intentar', 'probar', 'funcionar', 'servir', 'romper', 'explicar', 'mover', 'moverse',
    'parar', 'continuar', 'comenzar', 'perder', 'ganar', 'usar', 'utilizar',
    'preferir', 'elegir', 'decidir', 'avisar', 'contestar', 'cuidar', 'descansar',
    'limpiar', 'preparar', 'cocinar', 'viajar', 'pasear', 'caminar', 'andar',
    'correr', 'saltar', 'enseñar', 'estudiar', 'reír', 'llorar', 'gritar',
  ].map((v) => [v, 2]),
  ...[
    'faltar', 'sobrar', 'caer', 'acabar', 'prometer', 'conseguir', 'lograr',
    'girar', 'doblar', 'cruzar', 'aparcar', 'conducir', 'manejar', 'frenar',
    'respirar', 'toser', 'doler', 'curar', 'sanar', 'visitar', 'invitar',
  ].map((v) => [v, 3]),
  ...[
    'llamarse', 'levantarse', 'ducharse', 'acostarse', 'lavarse', 'vestirse',
    'sentarse', 'quedarse', 'despertarse', 'dormirse', 'peinarse', 'afeitarse',
    'maquillarse', 'quitarse', 'ponerse', 'reírse', 'enfadarse', 'alegrarse', 'preocuparse',
  ].map((v) => [v, 4]),
]);

const NON_INF_WORDS = new Set([
  'mar', 'bar', 'par', 'sol', 'sur', 'pan', 'sal', 'vez', 'mes', 'dos', 'tres',
  'mujer', 'taller', 'placer', 'color', 'calor', 'dolor', 'motor', 'señor', 'favor',
  'amor', 'valor', 'actor', 'conductor', 'profesor', 'interior', 'exterior', 'superior',
  'inferior', 'mayor', 'menor', 'mejor', 'peor', 'anterior', 'posterior', 'alquiler',
  'chofer', 'líder', 'suéter', 'ordenador', 'azúcar', 'dólar', 'lugar', 'hogar', 'altar',
  'collar', 'bazar', 'radar', 'lunar', 'solar', 'militar', 'popular', 'familiar',
  'regular', 'similar', 'particular', 'circular', 'angular', 'muscular', 'articular',
  'auricular', 'celular', 'titular', 'ejemplar', 'caviar', 'estándar', 'azar', 'néctar',
  'ámbar', 'cáncer', 'láser', 'póster', 'mártir', 'éter', 'cráter', 'revólver', 'tráiler',
  'anochecer', 'atardecer', 'amanecer',
]);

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

const KNOWN_INF_EXACT = new Set([
  'ir', 'oír', 'oir', 'reír', 'reir', 'freír', 'freir', 'ser', 'ver', 'dar',
  'poder', 'saber', 'querer', 'deber', 'comer', 'haber', 'tener', 'hacer',
]);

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

const SUBJ_TRIGGERS = [
  'ojalá', 'para que', 'antes de que', 'sin que',
  'a menos que', 'a fin de que', 'con tal de que',
  'espero que', 'quiero que', 'necesito que', 'pido que',
  'dudo que', 'no creo que', 'no pienso que',
  'es importante que', 'es necesario que', 'es mejor que',
  'es posible que', 'puede que', 'me alegro de que',
  'siento que', 'te recomiendo que', 'te aconsejo que',
];

const IMPERF_SUBJ_NOUN_EXCL = new Set([
  'para', 'cara', 'clara', 'rara', 'cuchara', 'lámpara', 'cámara', 'manera',
  'primera', 'tercera', 'carretera', 'acera', 'madera', 'bandera',
  'frontera', 'escalera', 'nevera', 'lavadora', 'silla', 'mesa', 'casa',
]);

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
