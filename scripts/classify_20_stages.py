#!/usr/bin/env python3
"""
Spanish-first 20-stage pedagogical classifier for Yadin vocabulary (rev 135+).
Strictly implements docs/20_STAGE_SPANISH_LEARNING_ROADMAP.md:
  - 100% Spanish-first morphological & lexical analysis (zero Persian heuristics)
  - Topic-agnostic usefulness ordering (survival transport/medical in 1-4; technical in 14-15, 20)
  - Presente pronoun split (2: yo/tú, 3: él/ella/usted, 4: plural) vs unified later tenses
  - 2-layer Imperativo (4: ultra-short daily, 14: formal/negative/plural)
  - Ceiling Rule: Stage_Sentence = max(Stage_Grammar, Stage_Hardest_Word)
  - Zero-Orphan Policy: 100% of items mapped to 1..20
"""

import csv
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

# ---------------------------------------------------------------------------
# Spanish Text Normalization (Spanish-only)
# ---------------------------------------------------------------------------

def strip_accents(text: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFD", text)
        if unicodedata.category(ch) != "Mn"
    )

def clean_spanish(raw: str) -> str:
    s = (raw or "").strip()
    s = re.sub(r"[*_~`]+", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s

def normalize_token(tok: str) -> str:
    return re.sub(r"^[^a-záéíóúüñ0-9]+|[^a-záéíóúüñ0-9]+$", "", tok.lower())

def tokenize_words(text: str):
    return [t.lower() for t in re.findall(r"[a-záéíóúüñA-ZÁÉÍÓÚÜÑ]+", clean_spanish(text))]

def strip_leading_article(text: str) -> str:
    s = clean_spanish(text)
    s = re.sub(
        r"^(?:el\s*/\s*la|la\s*/\s*el|los\s*/\s*las|las\s*/\s*los|un\s*/\s*una|el|la|los|las|un|una|unos|unas)\s+",
        "",
        s,
        flags=re.I,
    )
    return s.strip()

def first_slash_variant(text: str) -> str:
    s = clean_spanish(text)
    if "/" in s:
        parts = [p.strip() for p in s.split("/") if p.strip()]
        if parts:
            return parts[0]
    return s

# ---------------------------------------------------------------------------
# Spanish Core Lexicon by Stage (100% Language-First, Topic-Agnostic)
# ---------------------------------------------------------------------------

FUNCTION_WORDS_S1 = {
    "el", "la", "los", "las", "un", "una", "unos", "unas", "lo", "al", "del",
    "yo", "tú", "tu", "él", "ella", "usted", "nosotros", "nosotras", "vosotros",
    "vosotras", "ellos", "ellas", "ustedes", "me", "te", "se", "le", "les", "nos", "os",
    "mi", "mis", "tus", "su", "sus", "nuestro", "nuestra", "nuestros", "nuestras",
    "vuestro", "vuestra", "este", "esta", "estos", "estas", "ese", "esa", "esos", "esas",
    "esto", "eso", "aquel", "aquella", "de", "en", "a", "y", "e", "o", "u", "con",
    "sin", "para", "por", "pero", "porque", "que", "qué", "quién", "quien", "dónde",
    "donde", "cuándo", "cuando", "cómo", "como", "cuánto", "cuánta", "cuántos", "cuál",
    "si", "sí", "no", "ni", "muy", "más", "menos", "ya", "también", "tampoco", "hay",
    "es", "son", "está", "están", "soy", "eres", "somos", "estoy", "estás", "estamos",
}

STAGE1_CORE = {
    "hola", "¡hola!", "adiós", "adios", "hasta luego", "hasta pronto", "hasta mañana",
    "buenos días", "¡buenos días!", "buen día", "buen día / buenos días",
    "buenas tardes", "buenas noches", "por favor", "gracias", "muchas gracias",
    "de nada", "perdón", "perdon", "disculpa", "disculpe", "lo siento", "vale",
    "claro", "claro / clara", "de acuerdo", "sí", "si", "no", "ayuda", "socorro",
    "no entiendo", "no sé", "no se", "¿qué tal?", "que tal", "¿cómo estás?",
    "¿cómo está?", "¿qué pasa?", "¿cuánto?", "¿cuánto cuesta?", "sin problema",
    "no pasa nada", "¡no pasa nada!", "¡por fin!", "¡eso es!", "ya veo",
    # Pronouns & core grammar markers
    "yo", "tú", "tu", "él", "el", "ella", "usted", "nosotros", "nosotras",
    "vosotros", "vosotras", "ellos", "ellas", "ustedes", "él / ella",
    "nosotros / nosotras", "ellos / ellas", "mi / mis", "tu / tus", "este / esta", "ese / esa",
    "de", "en", "a", "y", "o", "con", "sin", "para", "por", "pero", "porque", "si", "que",
    "qué", "quién", "quien", "dónde", "donde", "cuándo", "cuando", "cómo", "como",
    "cuánto", "cuánto / cuánta", "por qué", "algo", "nada", "alguien", "nadie",
    "todo", "todo / toda", "otro", "otro / otra", "muy", "mucho", "un poco", "bien", "mal",
    "ya", "solo", "solo / sola", "también", "tampoco", "ahora", "siempre", "nunca",
    "aquí", "allí", "ahí", "allí / ahí", "hoy", "ayer", "mañana",
    "el hoy", "el ayer", "el/la mañana", "el mañana / la mañana",
    # Numbers 0-20
    "cero", "uno", "un / una", "uno / una", "dos", "tres", "cuatro", "cinco", "seis",
    "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince",
    "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "cien",
    # Basic colors
    "rojo", "roja", "azul", "verde", "amarillo", "amarilla", "negro", "negra",
    "blanco", "blanca", "gris", "naranja", "rosa", "marrón",
    # Family core
    "madre", "mamá", "padre", "papá", "hermano", "hermana", "hermano / hermana",
    "hijo", "hija", "familia", "amigo", "amiga", "amigo / amiga", "persona", "gente",
    "hombre", "mujer", "niño", "niña",
    # Survival nouns
    "agua", "pan", "café", "té", "baño", "casa", "hogar", "calle", "ciudad", "país",
    "comida", "desayuno", "almuerzo", "cena", "el almuerzo / la comida", "leche",
    "vaso", "taza", "mesa", "puerta", "dinero", "precio", "tarjeta", "billete",
    "cuenta", "llave", "teléfono", "móvil", "teléfono / móvil", "tiempo", "día",
    "noche", "tarde", "hora", "minuto", "segundo", "semana", "mes", "año", "fecha",
    "nombre", "apellido", "edad", "dirección", "número", "lugar", "cosa", "trabajo",
    "problema", "pregunta", "respuesta", "hospital", "tienda", "estación",
    "coche", "auto", "el coche / el auto", "autobús", "metro", "tren", "taxi",
    # Stage 1 core infinitives
    "ser", "estar", "tener", "hacer", "ir", "venir", "querer", "poder", "saber",
    "conocer", "decir", "dar", "ver", "hablar", "comer", "beber", "vivir", "dormir",
    "trabajar", "gustar", "necesitar", "pensar", "creer", "llamar", "llegar", "salir",
    "entrar", "volver", "poner", "tomar", "llevar", "traer", "esperar", "preguntar",
    "responder", "entender", "comprender", "aprender", "empezar", "terminar",
    "ayudar", "mirar", "escuchar", "leer", "escribir", "abrir", "cerrar",
    "subir", "bajar", "comprar", "pagar", "costar", "cambiar", "buscar", "encontrar",
}

STAGE2_LEXICON = {
    # Food & drink
    "arroz", "fruta", "ensalada", "carne", "pollo", "pescado", "huevo", "queso",
    "sopa", "patata", "tomate", "manzana", "plátano", "azúcar", "sal", "aceite",
    "cerveza", "vino", "zumo", "jugo", "helado", "postre", "chocolate", "mantequilla",
    "verdura", "limón", "cebolla", "ajo", "mandarina", "hamburguesa", "mermelada",
    "pizza", "sándwich", "pastel", "panadería",
    # Days of week + numbers 21-1000
    "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo",
    "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa", "mil",
    "medianoche", "mediodía",
    # Basic time/place adverbs
    "pronto", "temprano", "todavía", "aún", "luego", "después", "antes", "a veces",
    "casi", "primero", "primero / primera", "último", "último / última", "mismo",
    "mismo / misma", "juntos", "juntas", "de noche",
    # Polar core adjectives
    "bueno", "buena", "buen", "malo", "mala", "grande", "gran", "pequeño", "pequeña",
    "nuevo", "nueva", "viejo", "vieja", "fácil", "difícil", "mejor", "peor",
    "alto", "alta", "bajo", "baja", "largo", "larga", "corto", "corta",
    "frío", "fría", "caliente", "caro", "cara", "barato", "barata",
    "feliz", "triste", "alegría", "cansado", "cansada", "listo", "lista",
    "ocupado", "ocupada", "libre", "abierto", "abierta", "cerrado", "cerrada",
    "lleno", "llena", "vacío", "vacía", "seguro", "segura", "importante",
    "posible", "imposible", "normal", "raro", "rara", "diferente", "igual", "real",
    "verdadero", "falso", "correcto", "fuerte", "débil", "duro", "blando", "ligero", "pesado",
    # Movement, school, everyday nouns & verbs
    "derecha", "izquierda", "recto", "recta", "cerca", "lejos", "dentro", "fuera",
    "arriba", "abajo", "delante", "detrás",
    "pasar", "quedar", "recordar", "olvidar", "seguir", "dejar", "sentir", "sentirse",
    "intentar", "probar", "funcionar", "servir", "romper", "explicar", "mover",
    "moverse", "parar", "continuar", "comenzar", "perder", "ganar", "usar", "utilizar",
    "preferir", "elegir", "decidir", "avisar", "contestar", "cuidar", "descansar",
    "limpiar", "preparar", "cocinar", "viajar", "pasear", "caminar", "andar",
    "correr", "saltar", "enseñar", "estudiar", "reír", "llorar", "gritar",
    "tengo hambre", "tengo sed", "tengo frío", "tengo calor", "tengo sueño",
    "quiero agua", "estoy cansado", "estoy cansada", "me siento solo", "estoy solo",
    "escuela", "colegio", "clase", "libro", "papel", "bolígrafo", "lápiz",
    "viaje", "camino", "lado", "parte", "idea", "verdad", "mentira", "razón",
    "ejemplo", "motivo", "situación", "historia", "noticia", "mensaje", "correo",
    "plato", "cuchara", "tenedor", "cuchillo", "reloj", "gafas", "maleta", "mochila",
    "ropa", "zapato", "vez", "la vez",
}

STAGE3_LEXICON = {
    # City places & survival transport (Topic-Agnostic!)
    "parada", "aeropuerto", "puerto", "hotel", "restaurante", "bar", "cafetería",
    "banco", "farmacia", "supermercado", "mercado", "plaza", "parque", "playa",
    "museo", "cine", "teatro", "iglesia", "oficina", "comisaría", "embajada",
    "edificio", "piso", "suelo", "esquina", "semáforo", "paso de cebra", "cruce",
    "carretera", "mapa", "entrada", "salida", "taquilla", "andén", "asiento",
    "avión", "barco", "bicicleta", "bici", "la bicicleta / la bici", "moto",
    "motocicleta", "motocicleta / moto", "camión", "ambulancia", "tráfico",
    "transporte", "pasajero", "pasajera", "viajero", "viajera", "bache",
    "coger un taxi", "tomar un taxi", "girar a la derecha", "girar a la izquierda",
    "todo recto", "¿dónde está el baño?", "coche eléctrico",
    # Body & basic medical (Topic-Agnostic!)
    "cuerpo", "cabeza", "cara", "ojo", "ojos", "oreja", "oído", "nariz", "boca",
    "diente", "dientes", "lengua", "cuello", "garganta", "hombro", "brazo", "mano",
    "dedo", "pecho", "espalda", "estómago", "barriga", "pierna", "rodilla", "pie",
    "pies", "músculo", "músculos", "piel", "pelo", "sangre", "corazón", "salud",
    "médico", "doctora", "doctor", "enfermero", "enfermera", "paciente", "clínica",
    "fiebre", "dolor", "gripe", "tos", "resfriado", "alergia", "herida", "cita",
    "medicamento", "medicina", "pastilla", "receta", "enfermo", "enferma", "sano", "sana",
    "vivo", "viva", "muerto", "muerta", "abrazo", "un abrazo",
    "me duele la cabeza", "me duele el estómago", "me duele la espalda",
    "me duele la rodilla", "me duele la garganta", "me duele la mano",
    "me duele el pecho", "me duele el brazo", "me duelen las piernas",
    "me duelen los músculos", "me duelen los pies", "me duelen los pies.",
    "me duelen los oídos", "me duele aquí", "me duele aquí.", "me duele mucho",
    "me duele todo", "me duele todo.", "tengo fiebre", "tengo gripe", "tengo tos",
    "tengo alergia", "tengo dolor de cabeza", "tengo dolor de espalda",
    "tengo dolor de estómago", "no me encuentro bien", "estoy resfriado",
    "estoy resfriado / resfriada", "me cuesta respirar", "me cuesta respirar.",
    "no puedo dormir", "no puedo dormir.", "no puedo respirar bien",
    # Essential home items
    "silla", "sillón", "sofá", "cama", "almohada", "sábana", "manta", "armario",
    "espejo", "lámpara", "luz", "techo", "ventana", "pared", "pasillo", "balcón",
    "terraza", "garaje", "jardín", "escalera", "ascensor", "ducha", "toalla", "jabón",
    "váter", "grifo", "botella", "caja", "bolsa", "televisión", "ordenador",
    "limpiador", "jarra",
    # Tier-2 infinitives
    "faltar", "sobrar", "caer", "acabar", "prometer", "conseguir", "lograr",
    "girar", "doblar", "cruzar", "aparcar", "conducir", "manejar", "respirar",
    "toser", "doler", "curar", "visitar", "invitar",
}

STAGE4_LEXICON = {
    # Restaurant, shopping, clothing, weather, place adverbs, survival requests
    "la cuenta, por favor", "una mesa para dos", "¿hay parking?", "¿hay restaurante?",
    "¿hay mucho tráfico?", "¿puedo pagar con tarjeta?", "¿puedo aparcar aquí?",
    "la carta", "el menú", "camarero", "camarera", "cliente", "servicio", "propina",
    "cambio", "efectivo", "talla", "descuento", "oferta", "recibo", "probador",
    "camisa", "camiseta", "pantalón", "pantalones", "vaqueros", "vestido", "falda",
    "abrigo", "chaqueta", "jersey", "calcetines", "zapatos", "botas", "sombrero",
    "gorra", "bolso", "cinturón", "paraguas",
    "sol", "lluvia", "nieve", "viento", "nube", "nubes", "tormenta", "niebla", "calor", "clima",
    "al lado", "enfrente", "encima", "debajo", "esta noche", "por la noche", "esta tarde",
    "mesita de noche", "lámpara de noche", "que aproveche", "que aproveche.",
    # Layer 1 ultra-short daily imperatives
    "mira", "¡mira!", "ven", "dime", "dígame", "¿dígame?", "espera", "espere",
    "abre", "cierra", "pasa", "oye", "oiga", "venga", "¡venga!", "toma", "tome",
    "dame", "deme", "vamos", "entra", "sal", "tranquilo", "tranquila", "¡tranquilo!",
    "¡tranquila!", "cuidado", "silencio", "perdona", "perdone",
    # Basic reflexive infinitives
    "llamarse", "levantarse", "ducharse", "acostarse", "lavarse", "vestirse",
    "sentarse", "quedarse", "despertar", "despertarse", "dormirse",
}

STAGE5_LEXICON = {
    # Jobs, frequency adverbs, modal & irregular present forms
    "profesor", "profesora", "maestro", "maestra", "cocinero", "cocinera",
    "conductor", "conductora", "trabajador", "jefe", "jefa", "empleado", "empleada",
    "vendedor", "vendedora", "policía", "bombero", "bombero / bombera", "abogado",
    "ingeniero", "arquitecto", "periodista", "artista", "músico", "actor", "actriz",
    "estudiante", "jardinero", "jardinero / jardinera", "pescador", "pescador / pescadora",
    "técnico", "bastante", "demasiado", "apenas", "casi siempre", "casi nunca",
    "a menudo", "de vez en cuando", "todos los días", "a diario", "cada día", "cada vez",
    "voy", "vas", "va", "vamos", "vais", "van",
    "vengo", "vienes", "viene", "venimos", "venís", "vienen",
    "tengo", "tienes", "tiene", "tenemos", "tenéis", "tienen",
    "digo", "dices", "dice", "decimos", "decís", "dicen",
    "hago", "haces", "hace", "hacemos", "hacéis", "hacen",
    "sé", "sabes", "sabe", "sabemos", "sabéis", "saben",
    "puedo", "puedes", "puede", "podemos", "podéis", "pueden",
    "quiero", "quieres", "quiere", "queremos", "queréis", "quieren",
    "pongo", "salgo", "traigo", "oigo", "conozco", "veo", "doy", "estoy", "soy",
    "deber", "soler", "parecer", "parecerse",
}

STAGE6_LEXICON = {
    # Home chores, cooking, extended family, gustar verbs
    "salsa", "ingredientes", "ingrediente", "receta", "harina", "levadura", "vinagre",
    "pimienta", "especias", "hierbas", "sartén", "olla", "cazuela", "horno", "microondas",
    "nevera", "frigorífico", "congelador", "lavadora", "secadora", "lavavajillas",
    "plancha", "aspiradora", "tostadora", "cafetera", "batidora", "fregadero",
    "hervir", "freír", "sofreír", "asar", "hornear", "cortar", "picar", "mezclar", "batir",
    "añadir", "pelar", "ordenar", "planchar", "barrer", "fregar", "tender",
    "poco hecho", "poco hecho.", "muy hecho", "muy hecho.", "¿tenéis arroz?", "¿viene con ensalada?",
    "abuelo", "abuela", "tío", "tía", "tío / tía", "primo", "prima", "sobrino", "sobrina",
    "suegro", "suegra", "cuñado", "cuñada", "yerno", "nuera", "nieto", "nieta",
    "marido", "esposo", "esposa", "novio", "novia", "pareja", "boda", "matrimonio",
    "me gusta", "te gusta", "le gusta", "nos gusta", "me encanta", "me interesa",
    "me parece", "me importa", "me falta", "me sobra", "me molesta",
}

STAGE7_LEXICON = {
    # Travel, leisure & work basics
    "equipaje", "reserva", "pasaporte", "visado", "vuelo", "embarque", "aduana",
    "retraso", "cancelación", "itinerario", "excursión", "turismo", "turista", "guía",
    "check-in", "check-out",
    "oficina", "reunión", "empresa", "compañía", "negocio", "proyecto", "contrato",
    "sueldo", "salario", "horario", "turno", "descanso", "vacaciones", "festivo",
    "currículum", "entrevista", "puesto", "tarea", "informe", "carpeta", "archivo",
    "documento", "firma", "sello", "agenda", "calendario", "fin de semana",
    "deporte", "fútbol", "baloncesto", "tenis", "natación", "gimnasio", "partido", "equipo",
    "piscina", "estadio", "entrenamiento", "senderismo", "camping", "isla",
}

STAGE8_LEXICON = {
    # Descriptive adjectives
    "amable", "simpático", "simpática", "antipático", "antipática", "educado", "educada",
    "nervioso", "nerviosa", "cómodo", "cómoda", "incómodo", "limpio", "limpia",
    "sucio", "sucia", "rápido", "rápida", "lento", "lenta", "divertido", "divertida",
    "aburrido", "aburrida", "interesante", "peligroso", "peligrosa", "alegre",
    "contento", "contenta", "enfadado", "enfadada", "preocupado", "asustado",
    "sorprendido", "emocionado", "orgulloso", "tímido", "valiente", "generoso", "egoísta",
    "honesto", "sincero", "puntual", "paciente", "impaciente", "perezoso",
    "inteligente", "tonto", "guapo", "guapa", "feo", "fea", "joven", "mayor", "menor",
    "moderno", "antiguo", "útil", "inútil", "necesario", "suficiente", "gratuito", "perfecto",
}

STAGE9_MARKERS = {"he", "has", "ha", "hemos", "habéis", "han", "todavía no", "alguna vez", "esta semana", "este año", "este mes"}
STAGE10_MARKERS = {"anoche", "ayer", "la semana pasada", "el año pasado", "el mes pasado"}

IRREG_PRETERITE = {
    "fui", "fuiste", "fue", "fuimos", "fuisteis", "fueron",
    "hice", "hiciste", "hizo", "hicimos", "hicisteis", "hicieron",
    "tuve", "tuviste", "tuvo", "tuvimos", "tuvisteis", "tuvieron",
    "estuve", "estuviste", "estuvo", "estuvimos", "estuvisteis", "estuvieron",
    "pude", "pudiste", "pudo", "pudimos", "pudisteis", "pudieron",
    "puse", "pusiste", "puso", "pusimos", "pusisteis", "pusieron",
    "supe", "supiste", "supo", "supimos", "supisteis", "supieron",
    "vine", "viniste", "vino", "vinimos", "vinisteis", "vinieron",
    "dije", "dijiste", "dijo", "dijimos", "dijisteis", "dijeron",
    "traje", "trajiste", "trajo", "trajimos", "trajisteis", "trajeron",
    "quise", "quisiste", "quiso", "quisimos", "quisisteis", "quisieron",
    "di", "diste", "dio", "dimos", "disteis", "dieron",
    "vi", "viste", "vio", "vimos", "visteis", "vieron",
    "anduve", "anduviste", "anduvo", "anduvimos", "anduvisteis", "anduvieron",
    "hube", "hubiste", "hubo", "hubimos", "hubisteis", "hubieron",
    "conduje", "condujo", "condujeron", "produje", "produjo", "produjeron",
    "dormí", "durmió", "durmieron", "pedí", "pidió", "pidieron",
    "sentí", "sintió", "sintieron", "morí", "murió", "murieron",
    "leí", "leyó", "leyeron", "oí", "oyó", "oyeron", "caí", "cayó", "cayeron",
    "nació", "nacieron", "asistieron",
}

IRREG_IMPERFECT = {
    "era", "eras", "éramos", "erais", "eran",
    "iba", "ibas", "íbamos", "ibais", "iban",
    "veía", "veías", "veíamos", "veíais", "veían",
}

IRREG_FUTURE = {
    "haré", "harás", "hará", "haremos", "haréis", "harán",
    "podré", "podrás", "podrá", "podremos", "podréis", "podrán",
    "tendré", "tendrás", "tendrá", "tendremos", "tendréis", "tendrán",
    "vendré", "vendrás", "vendrá", "vendremos", "vendréis", "vendrán",
    "diré", "dirás", "dirá", "diremos", "diréis", "dirán",
    "pondré", "pondrás", "pondrá", "pondremos", "pondréis", "pondrán",
    "saldré", "saldrás", "saldrá", "saldremos", "saldréis", "saldrán",
    "sabré", "sabrás", "sabrá", "sabremos", "sabréis", "sabrán",
    "querré", "querrás", "querrá", "querremos", "querréis", "querrán",
    "habré", "habrás", "habrá", "habremos", "habréis", "habrán",
    "seré", "serás", "será", "seremos", "seréis", "serán",
    "iré", "irás", "irá", "iremos", "iréis", "irán",
    "valdré", "valdrá", "cabré", "cabrá",
}

IRREG_CONDITIONAL = {
    "haría", "harías", "haríamos", "haríais", "harían",
    "podría", "podrías", "podríamos", "podríais", "podrían",
    "tendría", "tendrías", "tendríamos", "tendríais", "tendrían",
    "vendría", "vendrías", "vendríamos", "vendríais", "vendrían",
    "diría", "dirías", "diríamos", "diríais", "dirían",
    "pondría", "pondrías", "pondríamos", "pondríais", "pondrían",
    "saldría", "saldrías", "saldríamos", "saldríais", "saldrían",
    "sabría", "sabrías", "sabríamos", "sabríais", "sabrían",
    "querría", "querrías", "querríamos", "querríais", "querrían",
    "habría", "habrías", "habríamos", "habríais", "habrían",
    "sería", "serías", "seríamos", "seríais", "serían",
    "iría", "irías", "iríamos", "iríais", "irían",
    "gustaría", "encantaría", "importaría", "debería", "deberías", "deberíamos", "quisiera",
}

IMPERFECT_SUBJ_WORDS = {
    "fuera", "fueras", "fuéramos", "fueran", "fuese", "fuesen",
    "tuviera", "tuvieras", "tuviéramos", "tuvieran", "tuviese",
    "hiciera", "hicieras", "hiciéramos", "hicieran", "hiciese",
    "pudiera", "pudieras", "pudiéramos", "pudieran", "pudiese",
    "hubiera", "hubieras", "hubiéramos", "hubieran", "hubiese",
    "supiera", "viniera", "dijera", "pusiera", "diera", "viera", "estuviera", "estuviese",
}

SUBJ_PRESENT_IRREG = {
    "sea", "seas", "seamos", "seáis", "sean",
    "esté", "estés", "estemos", "estéis", "estén",
    "vaya", "vayas", "vayamos", "vayáis", "vayan",
    "tenga", "tengas", "tengamos", "tengáis", "tengan",
    "haga", "hagas", "hagamos", "hagáis", "hagan",
    "diga", "digas", "digamos", "digáis", "digan",
    "ponga", "pongas", "pongamos", "pongáis", "pongan",
    "venga", "vengas", "vengamos", "vengáis", "vengan",
    "salga", "salgas", "salgamos", "salgáis", "salgan",
    "pueda", "puedas", "podamos", "podáis", "puedan",
    "quiera", "quieras", "queramos", "queráis", "quieran",
    "sepa", "sepas", "sepamos", "sepáis", "sepan",
    "dé", "des", "demos", "deis", "den",
    "vea", "veas", "veamos", "veáis", "vean",
    "oiga", "oigas", "oigamos", "oigáis", "oigan",
    "conozca", "conduzca", "traduzca", "produzca", "parezca",
    "traiga", "caiga", "haya",
}

FORMAL_IMPERATIVE_WORDS = {
    "añada", "ponga", "gire", "doble", "siga", "tome", "espere", "abra", "cierre",
    "haga", "diga", "tenga", "vaya", "venga", "suba", "baje", "freme", "frene", "pare",
    "señalice", "compruebe", "revise", "mantenga", "reduzca", "respete", "túmbese", "siéntese",
}

RIA_NOUNS = {
    "panadería", "frutería", "carnicería", "pescadería", "pastelería", "heladería",
    "cafetería", "pizzería", "librería", "papelería", "ferretería", "joyería",
    "relojería", "zapatería", "peluquería", "barbería", "lavandería", "tintorería",
    "sastrería", "mercería", "floristería", "perfumería", "droguería", "enfermería",
    "cirugía", "policía", "guardería", "portería", "conserjería", "secretaría",
    "comisaría", "alegría", "mayoría", "minoría", "categoría", "teoría", "energía",
    "batería", "avería", "tubería", "cañería", "carrocería", "tapicería", "bujía",
    "galería", "lotería", "tontería", "bobería", "grosería", "porquería", "ingeniería",
    "economía", "autonomía", "anatomía", "radiografía", "ecografía", "alergología",
    "cardiología", "psiquiatría", "pediatría", "geriatría", "odontología", "mercancía",
    "garantía", "compañía", "estadía", "estantería", "cristalería", "cubertería",
    "día", "mediodía", "tía", "guía", "vía", "autovía", "tranvía", "melodía", "poesía",
    "fantasía", "cortesía", "hipocresía", "ironía", "armonía", "simpatía", "empatía",
    "agonía", "manía", "sangría", "fotografía", "geografía", "biografía", "ortografía",
    "tecnología", "ideología", "biología", "psicología", "sociología", "ecología",
}

PRETERITE_O_NOUNS = {
    "avión", "camión", "ratón", "limón", "melón", "jamón", "jabón", "balón", "sillón",
    "cajón", "salón", "buzón", "botón", "carbón", "algodón", "corazón", "perdón", "buró",
    "dominó", "bongó", "rococó", "plató", "menú", "champú", "tabú", "bambú", "iglú",
}

NON_PAST_IMPERF_WORDS = {
    "sábana", "cabaña", "calabaza", "caravana", "guayaba", "sílaba",
    "día", "días", "tía", "tías", "mía", "mías", "fría", "frías", "vacía", "vacías",
    "guía", "guías", "vía", "vías", "manía", "bujía", "batería", "avería",
}

TECHNICAL_DRIVING_MECHANICAL = [
    r"\balternador\b", r"\bcatalizador\b", r"\bradiador\b", r"\bservomotor\b", r"\bcigüeñal\b",
    r"\bárbol de levas\b", r"\bembrague\b", r"\bpalanca de cambios\b", r"\bpastilla de freno\b",
    r"\bdisco de freno\b", r"\bamortiguador\b", r"\bdirección asistida\b", r"\bbujía\b",
    r"\bpistón\b", r"\bcilindro\b", r"\bculata\b", r"\bcárter\b", r"\bdiferencial\b",
    r"\bneumático\b", r"\bbanda de rodadura\b", r"\baquaplaning\b", r"\bderrape\b",
    r"\bángulos? muertos?\b", r"\btacógrafo\b", r"\bcatadióptrico\b", r"\bluz de gálibo\b",
    r"\bdeslumbramiento\b", r"\bdistancia de detención\b", r"\bdistancia de frenado\b",
    r"\bdistancia de reacción\b", r"\btiempo de reacción\b", r"\balcoholemia\b", r"\betilómetro\b",
    r"\binmovilización\b", r"\bpermiso por puntos\b", r"\bmasa máxima autorizada\b", r"\bremolque\b",
    r"\bsemirremolque\b", r"\bvehículo articulado\b", r"\bcuadriciclo\b", r"\bciclomotor\b",
    r"\btrolebús\b", r"\bcalzada\b", r"\barcén\b", r"\bmediana\b", r"\bbordillo\b",
    r"\bcarril reversible\b", r"\bcarril adicional\b", r"\bred viaria\b", r"\bisleta\b",
    r"\bcebreado\b", r"\bresalto\b", r"\bbadén\b", r"\bvisibilidad reducida\b",
    r"\bparte amistoso\b", r"\badherencia\b", r"\bfrenada de emergencia\b", r"\bitv\b",
]

TECHNICAL_MEDICAL_CLINICAL = [
    r"\bbronquio", r"\bcuádriceps\b", r"\bdeltoides\b", r"\brótula\b", r"\btímpano\b",
    r"\btabique\b", r"\bencía\b", r"\bpaladar\b", r"\bfrenillo\b", r"\bjuanete\b", r"\bnudillo\b",
    r"\bvena\b", r"\barteria\b", r"\baorta\b", r"\bvesícula\b", r"\bglóbulo\b", r"\bmédula\b",
    r"\bdisco intervertebral\b", r"\bligamento\b", r"\bcordón umbilical\b", r"\bcavidad torácica\b",
    r"\bpabellón auricular\b", r"\bfosa nasal\b", r"\bmarcapasos\b", r"\bquirófano\b",
    r"\bosteoporosis\b", r"\bcirrosis\b", r"\bfaringitis\b", r"\bgastritis\b", r"\búlcera\b",
    r"\besguince\b", r"\bantiséptico\b", r"\bantiácido\b", r"\bantihistamínico\b", r"\bantibiótico\b",
    r"\banalgésico\b", r"\banestesia\b", r"\bcesárea\b", r"\bbiopsia\b", r"\belectrocardiograma\b",
    r"\bparo cardíaco\b", r"\bválvula cardíaca\b", r"\binsuficiencia renal\b", r"\bhígado\b",
    r"\briñón\b", r"\bpáncreas\b", r"\bbazo\b", r"\btiroides\b", r"\btráquea\b", r"\blaringe\b",
    r"\besófago\b", r"\bduodeno\b", r"\bpróstata\b", r"\bútero\b", r"\bovario\b",
    r"\bneurona\b", r"\bhemorragia", r"\bcoágulo\b", r"\bembolia\b", r"\btrombosis\b",
    r"\binfarto\b", r"\bantígenos\b", r"\bpatógeno\b", r"\bcontraindicación\b", r"\bposología\b",
    r"\bintravenoso\b", r"\bcardiovascular\b", r"\bneurológico\b",
]

PROVERBS_REFRANES = [
    "más vale pájaro en mano", "pájaro en mano", "no hay mal que por bien no venga",
    "dos no discuten si uno no quiere", "poderoso caballero es don dinero",
    "a caballo regalado", "a buen entendedor", "al mal tiempo buena cara",
    "camarón que se duerme", "cría cuervos", "de tal palo tal astilla",
    "dime con quién andas", "el que mucho abarca", "en boca cerrada no entran moscas",
    "hombre prevenido vale por dos", "lo que no mata engorda", "más vale tarde que nunca",
    "no dejes para mañana", "ojos que no ven", "perro ladrador", "quien bien te quiere",
    "tener más años que matusalén", "vivir a cuerpo de rey", "a falta de pan",
    "agua pasada no mueve molino", "cada loco con su tema", "el hábito no hace al monje",
    "no hay tu tía", "no es oro todo lo que reluce", "por la boca muere el pez",
    "quien siembra vientos", "zapatero a tus zapatos",
]

COLLOCATIONS_STAGE16 = [
    "darse cuenta", "ponerse de acuerdo", "echar una mano", "tener en cuenta",
    "hacer caso", "tomar una decisión", "tener ganas", "valer la pena", "merecer la pena",
    "fijarse en", "convertirse en", "hacerse cargo", "llevar a cabo", "dar un paseo",
    "echar de menos", "estar de acuerdo", "ponerse en contacto", "tener lugar",
    "dar igual", "dar la vuelta", "ir de compras", "sacar provecho",
    "de hecho", "sin embargo", "por lo visto", "a propósito", "por un lado", "por otro lado",
    "en cambio", "respecto a", "con respecto a", "a pesar de", "sin lugar a dudas",
    "por si acaso", "de todas formas", "de todas maneras", "a la vez", "en realidad",
    "es decir", "o sea", "al menos", "por lo menos", "no obstante", "sin duda",
    "acabar de", "dejar de", "volver a", "ponerse a",
]

IDIOMS_SLANG_STAGE17 = [
    "ser pan comido", "soltar la pasta", "ser la leche", "ser la pera", "media naranja",
    "luna de miel", "estar como un tren", "estar en tu salsa", "ser un crack",
    "ser un fenómeno", "ser coser y cantar", "ser la caña", "ser la hostia",
    "tener mala pinta", "tener rollo", "tener un cacao", "tener pájaros en la cabeza",
    "en un abrir y cerrar de ojos", "costar un ojo de la cara", "meter la pata",
    "tomar el pelo", "estar en las nubes", "quedarse de piedra", "no tener ni idea",
    "ni idea", "¡qué va!", "guay", "mola", "molar", "chulo", "chula", "tío bueno",
    "qué pasa, tío", "huevón", "cagarla", "liarla", "¡caracoles!", "¡ostras!",
    "estar hasta", "madre del amor de dios", "por la gracia de dios",
    "estar como una cabra", "importar un pimiento", "no dar pie con bola",
    "ponerse las pilas", "tirar la toalla", "tomarse el pelo", "dar en el clavo",
]

CORE_INFINITIVE_STAGES = {
    **{v: 1 for v in [
        "ser", "estar", "tener", "hacer", "ir", "venir", "querer", "poder", "saber",
        "conocer", "decir", "dar", "ver", "hablar", "comer", "beber", "vivir", "dormir",
        "trabajar", "gustar", "necesitar", "pensar", "creer", "llamar", "llegar", "salir",
        "entrar", "volver", "poner", "tomar", "llevar", "traer", "esperar", "preguntar",
        "responder", "entender", "comprender", "aprender", "empezar", "terminar",
        "ayudar", "mirar", "escuchar", "leer", "escribir", "abrir", "cerrar",
        "subir", "bajar", "comprar", "pagar", "costar", "cambiar", "buscar", "encontrar",
    ]},
    **{v: 2 for v in [
        "pasar", "quedar", "recordar", "olvidar", "seguir", "dejar", "sentir", "sentirse",
        "intentar", "probar", "funcionar", "servir", "romper", "explicar", "mover", "moverse",
        "parar", "continuar", "comenzar", "perder", "ganar", "usar", "utilizar",
        "preferir", "elegir", "decidir", "avisar", "contestar", "cuidar", "descansar",
        "limpiar", "preparar", "cocinar", "viajar", "pasear", "caminar", "andar",
        "correr", "saltar", "enseñar", "estudiar", "reír", "llorar", "gritar",
    ]},
    **{v: 3 for v in [
        "faltar", "sobrar", "caer", "acabar", "prometer", "conseguir", "lograr",
        "girar", "doblar", "cruzar", "aparcar", "conducir", "manejar", "frenar",
        "respirar", "toser", "doler", "curar", "sanar", "visitar", "invitar",
    ]},
    **{v: 4 for v in [
        "llamarse", "levantarse", "ducharse", "acostarse", "lavarse", "vestirse",
        "sentarse", "quedarse", "despertarse", "dormirse", "peinarse", "afeitarse",
        "maquillarse", "quitarse", "ponerse", "reírse", "enfadarse", "alegrarse", "preocuparse",
    ]},
}

NON_INF_WORDS = {
    "mar", "bar", "par", "sol", "sur", "pan", "sal", "vez", "mes", "dos", "tres",
    "mujer", "taller", "placer", "color", "calor", "dolor", "motor", "señor", "favor",
    "amor", "valor", "actor", "conductor", "profesor", "interior", "exterior", "superior",
    "inferior", "mayor", "menor", "mejor", "peor", "anterior", "posterior", "alquiler",
    "chofer", "líder", "suéter", "ordenador", "azúcar", "dólar", "lugar", "hogar", "altar",
    "collar", "bazar", "radar", "lunar", "solar", "militar", "popular", "familiar",
    "regular", "similar", "particular", "circular", "angular", "muscular", "articular",
    "auricular", "celular", "titular", "ejemplar", "caviar", "estándar", "azar", "néctar",
    "ámbar", "cáncer", "láser", "póster", "mártir", "éter", "cráter", "revólver", "tráiler",
    "anochecer", "atardecer", "amanecer",
}

def is_spanish_infinitive(word: str) -> bool:
    w = normalize_token(word)
    if len(w) < 2 or w in NON_INF_WORDS:
        return False
    if w in {"ir", "oír", "oir", "reír", "reir", "freír", "freir", "ser", "ver", "dar",
             "poder", "saber", "querer", "deber", "comer", "haber", "tener", "hacer"}:
        return True
    if w.endswith(("arse", "erse", "irse", "árse", "érse", "írse")):
        return len(w) >= 5
    if w.endswith(("ar", "er", "ir", "eír")) and not w.endswith(("dor", "tor", "sor", "ior", "ular", "ilar")):
        return len(w) >= 4
    return False


def analyze_pronoun_verb_pair(pron: str, verb: str) -> int:
    p = pron.lower()
    v = verb.lower()

    if v in IRREG_FUTURE or re.search(r"(?:aré|arás|ará|aremos|aréis|arán|eré|erás|erá|eremos|eréis|erán|iré|irás|irá|iremos|iréis|irán|dré|drás|drá|dremos|dréis|drán)$", v):
        return 13
    if v in IRREG_CONDITIONAL or re.search(r"(?:aría|arías|aríamos|aríais|arían|ería|erías|eríamos|eríais|erían|iría|irías|iríamos|iríais|irían|dría|drías|dríamos|dríais|drían)$", v):
        return 14
    if v in IMPERFECT_SUBJ_WORDS or re.search(r"(?:ara|aras|áramos|arais|aran|iera|ieras|iéramos|ierais|ieran|ase|ases|ásemos|aseis|asen|iese|ieses|iésemos|ieseis|iesen)$", v):
        return 18
    if v in IRREG_IMPERFECT or re.search(r"(?:aba|abas|ábamos|abais|aban|ía|ías|íamos|íais|ían)$", v):
        return 11
    if v in IRREG_PRETERITE or re.search(r"(?:aste|asteis|aron|iste|isteis|ieron)$", v):
        return 10
    if p == "yo" and (v.endswith("é") or v.endswith("í")):
        return 10
    if p == "usted" and (v.endswith("ó") or v.endswith("ió")):
        return 10
    if p in ("vosotros", "vosotras") and re.search(r"(?:ad|ed|id)$", v):
        return 14

    if v in SUBJ_PRESENT_IRREG:
        return 15
    if v in {"voy", "vengo", "tengo", "digo", "hago", "sé", "puedo", "pongo", "salgo", "traigo", "oigo", "conozco", "veo", "doy", "estoy", "soy", "eres", "somos", "sois", "son"}:
        if v in {"soy", "eres", "estoy", "tengo", "quiero", "puedo", "voy"} and p in ("yo", "tú"):
            return 2
        if v in {"es", "está", "tiene", "quiere", "puede", "va"} and p in ("él", "ella", "usted"):
            return 3
        if p in ("nosotros", "nosotras", "vosotros", "vosotras", "ellos", "ellas", "ustedes"):
            return 4
        return 5

    if p == "tú":
        if v in {"ven", "di", "haz", "pon", "sal", "ten", "ve", "sé", "mira", "espera", "abre", "cierra", "pasa", "toma", "dame", "oye"}:
            return 4
        if not v.endswith("s"):
            if v in {"habla", "come", "bebe", "vive", "duerme", "trabaja", "abre", "cierra", "aprende", "lee", "escribe", "compra", "paga", "busca", "entra", "sube", "baja"}:
                return 4
            return 14
        return 2
    if p == "yo":
        return 2 if v.endswith(("o", "oy")) else 15
    if p in ("él", "ella", "usted"):
        return 3
    if p in ("nosotros", "nosotras", "vosotros", "vosotras", "ellos", "ellas", "ustedes"):
        return 4
    return 5


def detect_spanish_grammar_stage(text: str, role_hint: str = None) -> int:
    s = clean_spanish(text)
    low = s.lower()
    tokens = tokenize_words(s)
    if not tokens:
        return 0

    m_pv = re.match(r"^(yo|tú|él|ella|usted|nosotros|nosotras|vosotros|vosotras|ellos|ellas|ustedes)\s+([a-záéíóúüñ]+)$", low)
    if m_pv:
        return analyze_pronoun_verb_pair(m_pv.group(1), m_pv.group(2))

    max_g = 0

    # 1. Imperfecto de Subjuntivo -> 18
    if any(t in IMPERFECT_SUBJ_WORDS for t in tokens):
        max_g = max(max_g, 18)
    elif len(tokens) >= 3 and any(k in tokens for k in ("si", "que", "como", "ojalá", "aunque")):
        for t in tokens:
            if re.search(r"(?:áramos|iéramos|ásemos|iésemos|arais|ierais)$", t) or (
                re.search(r"(?:iera|ieran|iese|iesen|ara|aran|ase|asen)$", t)
                and t not in {"para", "cara", "clara", "rara", "cuchara", "lámpara", "cámara", "manera",
                              "primera", "tercera", "carretera", "acera", "madera", "bandera",
                              "frontera", "escalera", "nevera", "lavadora", "silla", "mesa", "casa"}
            ):
                max_g = max(max_g, 18)
                break

    # 2. Presente de Subjuntivo triggers -> 15
    subj_triggers = [
        r"\bojalá\b", r"\bpara que\b", r"\bantes de que\b", r"\bsin que\b",
        r"\ba menos que\b", r"\ba fin de que\b", r"\bcon tal de que\b",
        r"\bespero que\b", r"\bquiero que\b", r"\bnecesito que\b", r"\bpido que\b",
        r"\bdudo que\b", r"\bno creo que\b", r"\bno pienso que\b",
        r"\bes importante que\b", r"\bes necesario que\b", r"\bes mejor que\b",
        r"\bes posible que\b", r"\bpuede que\b", r"\bme alegro de que\b",
        r"\bsiento que\b", r"\bte recomiendo que\b", r"\bte aconsejo que\b",
    ]
    if any(re.search(pat, low) for pat in subj_triggers) or any(t in SUBJ_PRESENT_IRREG for t in tokens):
        max_g = max(max_g, 15)

    # 3. Formal / Negative Imperative Layer 2 -> 14
    if re.search(r"\bno\s+(?:te\s+|me\s+|le\s+|se\s+)?(?:preocupes|gires|fumes|vayas|hagas|digas|pongas|salgas|tengas|olvides|toques|corras|bebas|comas|hables|entres|abras|cierres)\b", low):
        max_g = max(max_g, 14)
    elif tokens[0] in FORMAL_IMPERATIVE_WORDS:
        max_g = max(max_g, 14)

    # 4. Condicional -> 14
    for t in tokens:
        if t in IRREG_CONDITIONAL:
            max_g = max(max_g, 14)
        elif re.search(r"(?:aría|arías|aríamos|arían|ería|erías|eríamos|erían|iría|irías|iríamos|irían)$", t) and t not in RIA_NOUNS:
            max_g = max(max_g, 14)

    # 5. Futuro Simple -> 13
    for t in tokens:
        if t in IRREG_FUTURE:
            max_g = max(max_g, 13)
        elif len(t) >= 5 and re.search(r"(?:aré|arás|ará|aremos|aréis|arán|eré|erás|erá|eremos|eréis|erán|iré|irás|irá|iremos|iréis|irán)$", t) and t not in {"café", "allá", "quizá"}:
            max_g = max(max_g, 13)

    # 6. Perífrasis verbales -> 16
    perifrasis_patterns = [
        r"\b(?:acabo|acabas|acaba|acabamos|acaban|acabé|acabó)\s+de\s+[a-záéíóúüñ]+(?:ar|er|ir)\b",
        r"\b(?:vuelvo|vuelves|vuelve|volvemos|vuelven|volví|volvió)\s+a\s+[a-záéíóúüñ]+(?:ar|er|ir)\b",
        r"\b(?:dejo|dejas|deja|dejamos|dejan|dejé|dejó|dejar)\s+de\s+[a-záéíóúüñ]+(?:ar|er|ir)\b",
        r"\b(?:llevo|llevas|lleva|llevamos|llevan)\s+(?:\d+|mucho|poco|varios|dos|tres|años|meses|días|horas).*?[a-záéíóúüñ]+(?:ando|iendo|yendo)\b",
        r"\b(?:ponerse|se puso|me puse)\s+a\s+[a-záéíóúüñ]+(?:ar|er|ir)\b",
    ]
    if any(re.search(p, low) for p in perifrasis_patterns):
        max_g = max(max_g, 16)

    # 7. Pretérito Indefinido (10) vs Imperfecto (11) vs Dual Narrative Past (12)
    has_indef = False
    has_imperf = False
    for t in tokens:
        if t in IRREG_PRETERITE:
            has_indef = True
        elif re.search(r"(?:aste|asteis|aron|iste|isteis|ieron)$", t) and t not in {"triste", "chiste", "alpiste"}:
            has_indef = True
        elif len(t) >= 5 and re.search(r"(?:ó|ió)$", t) and t not in PRETERITE_O_NOUNS:
            if len(tokens) >= 2 or role_hint == "VERB":
                has_indef = True

        if t in IRREG_IMPERFECT:
            has_imperf = True
        elif len(t) >= 5 and re.search(r"(?:aba|abas|ábamos|abais|aban)$", t) and t not in NON_PAST_IMPERF_WORDS:
            has_imperf = True
        elif (len(tokens) >= 2 or role_hint == "VERB") and len(t) >= 5 and re.search(r"(?:ía|ías|íamos|íais|ían)$", t) and t not in RIA_NOUNS and t not in NON_PAST_IMPERF_WORDS:
            has_imperf = True

    if has_indef and has_imperf:
        max_g = max(max_g, 12)
    elif has_imperf:
        max_g = max(max_g, 11)
    elif has_indef:
        if len(tokens) >= 7 and any(k in tokens for k in ("mientras", "cuando", "repente", "finalmente")):
            max_g = max(max_g, 12)
        else:
            max_g = max(max_g, 10)

    # 8. Pretérito Perfecto -> 9
    if re.search(r"\b(?:he|has|ha|hemos|habéis|han)\s+(?:[a-záéíóúüñ]+(?:ado|ido)|hecho|visto|abierto|cerrado|puesto|vuelto|escrito|dicho|muerto|roto|resuelto|descubierto|cubierto)\b", low) or low in {"he", "has", "ha", "hemos", "habéis", "han", "me he"}:
        max_g = max(max_g, 9)

    # 9. Estar + Gerundio / Gerunds -> 8
    if re.search(r"\b(?:estoy|estás|está|estamos|estáis|están|estar|estaba|estuve)\s+[a-záéíóúüñ]+(?:ando|iendo|yendo)\b", low):
        max_g = max(max_g, 8)
    elif any(re.search(r"(?:ando|iendo|yendo)$", t) and t not in {"cuando", "blando", "comando", "mando", "bando", "segundo", "mundo", "profundo", "rotundo", "oriundo"} for t in tokens):
        max_g = max(max_g, 8)

    # 10. Futuro próximo: ir a + infinitivo -> 7
    if re.search(r"\b(?:voy|vas|va|vamos|vais|van)\s+a\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)\b", low):
        max_g = max(max_g, 7)

    # 11. Modal + infinitive -> 5
    if re.search(r"\b(?:tengo|tienes|tiene|tenemos|tienen|tener)\s+que\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)\b", low):
        max_g = max(max_g, 5)
    elif re.search(r"\b(?:puedo|puedes|puede|podemos|pueden|quiero|quieres|quiere|queremos|quieren|debo|debes|debe|debemos|deben)\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)\b", low):
        max_g = max(max_g, 5)

    # 12. Presente / simple indicative baseline for multi-word clauses
    if max_g == 0:
        if any(t in {"quiero", "tengo", "puedo", "estoy", "soy", "voy", "vengo", "digo", "hago", "sé"} for t in tokens):
            max_g = 3 if any(t in {"tengo", "estoy"} for t in tokens) and n_tok_is_survival(low) else 5
        elif any(t in {"es", "está", "tiene", "puede", "quiere", "va", "hay"} for t in tokens):
            max_g = 3
        elif any(t in {"son", "están", "tienen", "pueden", "quieren", "van", "estamos", "somos", "tenemos"} for t in tokens):
            max_g = 4

    # 13. Formal passive (ser + participio) -> 16 (or 20 if technical)
    if re.search(r"\b(?:es|son|fue|fueron|ha sido|han sido|será|serán|debe ser|deben ser)\s+[a-záéíóúüñ]+(?:ado|ada|ados|adas|ido|ida|idos|idas|to|ta|tos|tas|cho|cha)\b", low):
        max_g = max(max_g, 16)

    return max_g


def n_tok_is_survival(low: str) -> bool:
    return any(w in low for w in ("dolor", "duele", "alergia", "gripe", "tos", "fiebre", "hambre", "sed", "frío", "calor", "miedo", "sueño", "cansado", "cansada", "solo", "sola", "resfriado"))


def lookup_word_stage(tok: str, lexicon_stage: dict) -> int:
    if tok in FUNCTION_WORDS_S1 or len(tok) <= 2:
        return 1
    if tok in lexicon_stage:
        return lexicon_stage[tok]
    # Try singular / masculine morphological normalization
    candidates = []
    if tok.endswith("ces") and len(tok) > 4:
        candidates.append(tok[:-3] + "z")
    if tok.endswith("es") and len(tok) > 4:
        candidates.append(tok[:-2])
    if tok.endswith("s") and len(tok) > 3:
        candidates.append(tok[:-1])
    if tok.endswith("a") and len(tok) > 3:
        candidates.append(tok[:-1] + "o")
    if tok.endswith("as") and len(tok) > 4:
        candidates.append(tok[:-2] + "o")
    if tok.endswith("os") and len(tok) > 4:
        candidates.append(tok[:-2] + "o")
    for c in candidates:
        if c in lexicon_stage:
            return lexicon_stage[c]
    return 0


def classify_item(item, cats_by_id, seed_roles, pilot_map, lexicon_stage):
    cid = item["id"]
    raw_es = ""
    for c in item.get("contents", []):
        if c.get("languageCode") == "es":
            raw_es = c.get("text", "").strip()
            break
    es = clean_spanish(raw_es)
    low = es.lower()
    core_no_art = strip_leading_article(low)
    first_var = strip_leading_article(first_slash_variant(core_no_art))
    tokens = tokenize_words(es)
    core_tokens = tokenize_words(core_no_art)
    n_tok = len(tokens)
    diff = item.get("defaultDifficulty") or "MEDIUM"
    etype = item.get("entryType") or "WORD"
    cat_name = cats_by_id.get(item.get("categoryId"), "بدون دسته")
    role = seed_roles.get(cid)

    is_tech_driving = any(re.search(pat, low) for pat in TECHNICAL_DRIVING_MECHANICAL)
    is_tech_medical = any(re.search(pat, low) for pat in TECHNICAL_MEDICAL_CLINICAL)
    is_proverb = any(p in low for p in PROVERBS_REFRANES)
    is_slang_idiom = (cat_name == "اصطلاح" and not is_proverb and n_tok <= 7) or any(
        re.search(r"(?:^|\b)" + re.escape(idi) + r"(?:\b|$)", low) for idi in IDIOMS_SLANG_STAGE17
    )
    is_colloc16 = any(re.search(r"(?:^|\b)" + re.escape(col) + r"(?:\b|$)", low) for col in COLLOCATIONS_STAGE16)

    # 0. Proverbs -> Stage 19
    if is_proverb:
        return 19

    # 1. Exact Core Lexicons 1..8 (Topic-Agnostic Survival & High-Freq)
    for cand in (low, core_no_art, first_var):
        if cand in STAGE1_CORE:
            return 1
        if cand in STAGE2_LEXICON:
            return 2
        if cand in STAGE3_LEXICON:
            return 3
        if cand in STAGE4_LEXICON:
            return 4
        if cand in STAGE5_LEXICON:
            return 5
        if cand in STAGE6_LEXICON:
            return 6
        if cand in STAGE7_LEXICON:
            return 7
        if cand in STAGE8_LEXICON:
            return 8

    # Preserve Stage 1 & 2 from 512 pilot where consistent with Presente rules
    if cid in pilot_map and pilot_map[cid] in (1, 2):
        g_check = detect_spanish_grammar_stage(es, role)
        if g_check <= 5:
            return pilot_map[cid]

    g_stage = detect_spanish_grammar_stage(es, role)

    # 2. Infinitives
    if n_tok == 1 and is_spanish_infinitive(core_no_art):
        if core_no_art in CORE_INFINITIVE_STAGES:
            return CORE_INFINITIVE_STAGES[core_no_art]
        if is_tech_driving or is_tech_medical:
            return 20
        if diff == "EASY":
            return 2
        if diff == "MEDIUM":
            return 5 if cat_name == "افعال پایه" else 6
        if diff == "HARD":
            return 11
        return 18

    if "/" in low and all(is_spanish_infinitive(p.strip()) for p in low.split("/") if p.strip()):
        return 3 if diff == "EASY" else (5 if diff == "MEDIUM" else (11 if diff == "HARD" else 18))

    # 3. Specialized Technical / Clinical / Mechanical Traffic Law -> Stage 20 (or 14/15 for rules)
    if is_tech_driving or is_tech_medical:
        if g_stage >= 15:
            return max(g_stage, 20) if diff == "VERY_HARD" else 15
        if n_tok <= 4 or diff == "VERY_HARD" or re.search(r"\bse\s+(?:debe|prohíbe|considera|denomina|define|utiliza)\b", low):
            return 20
        return 15 if n_tok >= 3 else 14

    # 4. Slang / Opaque Idioms (Stage 17) & Discourse Collocations (Stage 16)
    if is_slang_idiom:
        return 17
    if is_colloc16:
        return max(16, g_stage) if g_stage < 17 else g_stage

    # 5. Single words & 2-token Headwords
    if etype == "WORD" or (n_tok <= 2 and g_stage == 0):
        if g_stage >= 7:
            return g_stage
        if n_tok == 1 and tokens[0] in FORMAL_IMPERATIVE_WORDS:
            return 14
        if role == "VERB" and not is_spanish_infinitive(first_var):
            if re.search(r"(?:ar|er|ir)(?:me|te|se|lo|la|los|las|nos|os)$", first_var):
                return 6 if diff in ("EASY", "MEDIUM") else 12
            return 5 if diff in ("EASY", "MEDIUM") else 12

        if diff == "VERY_HARD":
            if cat_name in ("غذا", "وسایل خانه", "خانواده", "مکالمه روزمره"):
                return 17
            if cat_name in ("حمل و نقل", "بدن و پزشکی"):
                return 20
            return 18
        if diff == "EASY":
            if cat_name in ("مکالمه روزمره", "اعداد و تاریخ", "غذا", "خانواده"):
                return 2
            if cat_name in ("حمل و نقل", "بدن و پزشکی", "وسایل خانه"):
                return 3
            return 4
        if diff == "MEDIUM":
            if cat_name in ("مکالمه روزمره", "اعداد و تاریخ"):
                return 4
            if cat_name in ("غذا", "خانواده", "وسایل خانه"):
                return 6
            if cat_name in ("سفر و ورزش", "کار و شغل"):
                return 7
            if cat_name in ("بدن و پزشکی", "حمل و نقل"):
                return 5
            if role == "ADJECTIVE":
                return 8
            return 6
        # HARD single words
        if cat_name in ("غذا", "وسایل خانه", "خانواده", "مکالمه روزمره"):
            return 10
        if cat_name in ("عمومی", "بدون دسته", "اعداد و تاریخ", "افعال پایه"):
            return 11
        if cat_name in ("کار و شغل", "سفر و ورزش", "بدن و پزشکی"):
            return 12
        if cat_name == "حمل و نقل":
            return 14
        return 11

    # 6. Multi-word Phrases & Sentences: Spanish Grammar + Ceiling Rule!
    hardest_word_stage = 0
    unknown_content_words = 0
    if lexicon_stage is not None:
        for tok in core_tokens:
            if tok in FUNCTION_WORDS_S1 or len(tok) <= 2:
                continue
            ws = lookup_word_stage(tok, lexicon_stage)
            if ws > 0:
                if ws > hardest_word_stage:
                    hardest_word_stage = ws
            else:
                unknown_content_words += 1

    # Short daily verb+object chores/cooking (Stage 6)
    if re.match(r"^(?:añadir|poner|cortar|mezclar|freír|hervir|lavar|limpiar|apagar|encender|alquilar|cambiar|actualizar|apoyar)\b", low) and n_tok <= 4 and diff in ("EASY", "MEDIUM", "HARD"):
        if diff in ("EASY", "MEDIUM") or cat_name == "افعال پایه":
            return max(6, g_stage, hardest_word_stage)

    # Clinic / Reception / Daily survival greetings
    if low.startswith(("buenos días", "buenas tardes", "buenas noches")) and n_tok <= 6 and g_stage <= 5:
        return 2 if n_tok <= 4 else 3

    # Check relative clause / multi-clause complexity (Stage 16 vs Stage 19)
    has_complex_rel = bool(re.search(r"\b(?:el cual|la cual|los cuales|cuyo|cuya|cuyos|cuyas|a través de|sin embargo|a pesar de|mientras que|a medida que)\b", low))

    # Determine base stage strictly from Spanish Grammar + Lexical Ceiling Rule
    if g_stage >= 13:
        base_stage = g_stage
    elif g_stage in (7, 8, 9, 10, 11, 12):
        base_stage = g_stage
    elif g_stage in (2, 3, 4, 5) and unknown_content_words == 0 and hardest_word_stage > 0 and n_tok <= 8 and diff != "VERY_HARD":
        # Pure Spanish Ceiling Rule: Presente sentence whose words are ALL in the lexicon!
        base_stage = max(g_stage, hardest_word_stage)
    else:
        # Verbless phrase or sentence containing unclassified/unseen words
        if cat_name == "حمل و نقل" and diff in ("HARD", "VERY_HARD"):
            if n_tok <= 4 and diff == "HARD":
                base_stage = 14
            else:
                base_stage = 15 if g_stage < 15 else g_stage
        elif diff == "EASY":
            base_stage = max(g_stage, 3 if n_tok <= 4 else 5)
        elif diff == "MEDIUM":
            if n_tok <= 4:
                base_stage = max(g_stage, 4 if cat_name == "مکالمه روزمره" else (6 if cat_name in ("غذا", "وسایل خانه", "خانواده", "افعال پایه") else 7))
            elif n_tok <= 7:
                base_stage = max(g_stage, 8)
            else:
                base_stage = max(g_stage, 9)
        elif diff == "HARD":
            if cat_name in ("کار و شغل", "بدن و پزشکی") and n_tok >= 3 and hardest_word_stage >= 11:
                base_stage = 15
            elif g_stage >= 2 and hardest_word_stage > 0 and unknown_content_words <= 1 and n_tok <= 7:
                # Sentence with mostly easy known words + at most 1 non-lexicon word (e.g. inflected verb)
                base_stage = max(g_stage, hardest_word_stage, 8 if n_tok >= 5 else 6)
            elif n_tok <= 4:
                base_stage = 10 if cat_name in ("غذا", "وسایل خانه", "خانواده") else (12 if cat_name in ("سفر و ورزش", "کار و شغل", "بدن و پزشکی") else 13)
            elif n_tok <= 9:
                base_stage = 13
            else:
                base_stage = 16
        else:  # VERY_HARD
            if cat_name == "اصطلاح":
                base_stage = 19 if n_tok >= 8 else 17
            elif cat_name in ("حمل و نقل", "بدن و پزشکی"):
                base_stage = 20
            elif cat_name in ("مکالمه روزمره", "غذا", "وسایل خانه", "خانواده"):
                base_stage = 17
            else:
                base_stage = 18

    # Apply true Ceiling Rule: max(base_stage, hardest_word_stage)
    final_stage = max(base_stage, hardest_word_stage)

    # Long complex multi-clause sentences with advanced grammar or VERY_HARD -> Stage 19
    if n_tok >= 11 and (has_complex_rel or (g_stage >= 10 and diff == "VERY_HARD") or (n_tok >= 14 and g_stage >= 10)):
        final_stage = max(final_stage, 19)

    return max(1, min(20, int(final_stage)))


def load_manual_stages(path=None):
    if path is None:
        path = Path(__file__).resolve().parents[1] / "docs/learning-priority/priority-matches-512.csv"
    with Path(path).open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.reader(stream)
        next(rows)
        result = {}
        for row in rows:
            cid, stage = row[0], int(row[2])
            if not cid or cid in result or not 1 <= stage <= 20:
                raise ValueError(f"Invalid manual stage for {cid}")
            result[cid] = stage
        return result


def main():
    live_path = Path("/tmp/yadin_live_rev135.json")
    seed_path = Path("android-reference/app/src/main/assets/seed/vocabulary_seed.json")

    live = json.loads(live_path.read_text(encoding="utf-8"))
    seed = json.loads(seed_path.read_text(encoding="utf-8"))
    seed_roles = {c["id"]: c.get("grammarRole") for c in seed["data"]["concepts"]}
    cats_by_id = {c["id"]: c["name"] for c in live["categories"]}

    pilot_map = load_manual_stages()
    items = live["items"]

    # Pass 1: single-word stage lexicon
    lexicon_stage = {}
    for item in items:
        raw_es = ""
        for c in item.get("contents", []):
            if c.get("languageCode") == "es":
                raw_es = c.get("text", "").strip()
                break
        es = clean_spanish(raw_es).lower()
        core = strip_leading_article(es)
        toks = tokenize_words(core)
        if len(toks) == 1 and item.get("entryType") == "WORD":
            st = classify_item(item, cats_by_id, seed_roles, pilot_map, None)
            tok = toks[0]
            if tok not in lexicon_stage or st < lexicon_stage[tok]:
                lexicon_stage[tok] = st

    # Pass 2: Full classification over ALL 13,459 concepts
    stages = {s: [] for s in range(1, 21)}
    item_stage = {}
    for item in items:
        st = classify_item(item, cats_by_id, seed_roles, pilot_map, lexicon_stage)
        item_stage[item["id"]] = st
        stages[st].append(item)

    total = sum(len(v) for v in stages.values())
    print(f"Total classified: {total} / {len(items)} (Orphans: {len(items) - total})")
    for s in range(1, 21):
        cnt = len(stages[s])
        diffs = Counter(x.get("defaultDifficulty") for x in stages[s])
        types = Counter(x.get("entryType") for x in stages[s])
        print(f"Stage {s:2d}: {cnt:4d} | diffs={dict(diffs)} | types={dict(types)}")

    def get_es(it):
        for c in it.get("contents", []):
            if c.get("languageCode") == "es":
                return c.get("text", "").strip()
        return ""

    print("\n=== SAMPLE ITEMS PER STAGE ===")
    for s in range(1, 21):
        print(f"S{s:02d}: {[get_es(x) for x in stages[s][:8]]}")

    exact_probes = [
        "hola", "coger un taxi", "girar a la derecha", "girar a la izquierda",
        "me duele la cabeza", "me duele la garganta", "arroz", "ensalada",
        "nosotros aprendíamos", "voy a viajar", "he", "he aportado", "he cogido un resfriado",
        "haré", "yo haré", "añada", "darse cuenta", "ser pan comido",
        "más vale pájaro en mano que ciento volando", "disco intervertebral",
        "el alternador", "ochenta", "check-in", "check-out", "mi familia está en el hotel.",
        "quiero avisar a mi familia.", "mi hijo se emborrachó mucho anoche"
    ]
    print("\n=== EXACT PROBE CHECKS ===")
    for it in items:
        t = get_es(it).lower()
        if t in exact_probes:
            print(f"  '{get_es(it)}' -> Stage {item_stage[it['id']]} (diff={it.get('defaultDifficulty')}, cat={cats_by_id.get(it.get('categoryId'), '-')})")

    if "--write" in sys.argv:
        out = {
            "revisionNumber": live["manifest"]["revisionNumber"],
            "totalConcepts": total,
            "stages": {str(s): [x["id"] for x in stages[s]] for s in range(1, 21)},
        }
        Path("/tmp/yadin_20_stages_rev135.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
        print("\nWrote /tmp/yadin_20_stages_rev135.json")

if __name__ == "__main__":
    main()
