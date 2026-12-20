package com.manidigit.yadin.domain.algorithm

/**
 * Spanish-only lexicons, irregular tables, technical terms, idioms, and proverbs
 * used by [StageClassifier] for runtime 20-stage classification fallback.
 */
internal object StageClassifierLexicons {

    private val NON_INF_WORDS = setOf(
        "mar", "bar", "par", "sol", "sur", "pan", "sal", "vez", "mes", "dos", "tres",
        "mujer", "taller", "placer", "color", "calor", "dolor", "motor", "señor", "favor",
        "amor", "valor", "actor", "conductor", "profesor", "interior", "exterior", "superior",
        "inferior", "mayor", "menor", "mejor", "peor", "anterior", "posterior", "alquiler",
        "chofer", "líder", "suéter", "ordenador", "azúcar", "dólar", "lugar", "hogar", "altar",
        "collar", "bazar", "radar", "lunar", "solar", "militar", "popular", "familiar",
        "regular", "similar", "particular", "circular", "angular", "muscular", "articular",
        "auricular", "celular", "titular", "ejemplar", "caviar", "estándar", "azar", "néctar",
        "ámbar", "cáncer", "láser", "póster", "mártir", "éter", "cráter", "revólver", "tráiler",
        "anochecer", "atardecer", "amanecer"
    )

    private val KNOWN_INF_EXACT = setOf(
        "ir", "oír", "oir", "reír", "reir", "freír", "freir", "ser", "ver", "dar",
        "poder", "saber", "querer", "deber", "comer", "haber", "tener", "hacer"
    )

    val FUNCTION_WORDS_S1 = setOf(
        "el", "la", "los", "las", "un", "una", "unos", "unas", "lo", "al", "del",
        "yo", "tú", "tu", "él", "ella", "usted", "nosotros", "nosotras", "vosotros",
        "vosotras", "ellos", "ellas", "ustedes", "me", "te", "se", "le", "les", "nos", "os",
        "mi", "mis", "tus", "su", "sus", "nuestro", "nuestra", "nuestros", "nuestras",
        "vuestro", "vuestra", "este", "esta", "estos", "estas", "ese", "esa", "esos", "esas",
        "esto", "eso", "aquel", "aquella", "de", "en", "a", "y", "e", "o", "u", "con",
        "sin", "para", "por", "pero", "porque", "que", "qué", "quién", "quien", "dónde",
        "donde", "cuándo", "cuando", "cómo", "como", "cuánto", "cuánta", "cuántos", "cuál",
        "si", "sí", "no", "ni", "muy", "más", "menos", "ya", "también", "tampoco", "hay",
        "es", "son", "está", "están", "soy", "eres", "somos", "estoy", "estás", "estamos"
    )

    val STAGE1_CORE = setOf(
        "hola", "¡hola!", "adiós", "adios", "hasta luego", "hasta pronto", "hasta mañana",
        "buenos días", "¡buenos días!", "buen día", "buen día / buenos días",
        "buenas tardes", "buenas noches", "por favor", "gracias", "muchas gracias",
        "de nada", "perdón", "perdon", "disculpa", "disculpe", "lo siento", "vale",
        "claro", "claro / clara", "de acuerdo", "sí", "si", "no", "ayuda", "socorro",
        "no entiendo", "no sé", "no se", "¿qué tal?", "que tal", "¿cómo estás?",
        "¿cómo está?", "¿qué pasa?", "¿cuánto?", "¿cuánto cuesta?", "sin problema",
        "no pasa nada", "¡no pasa nada!", "¡por fin!", "¡eso es!", "ya veo",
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
        "cero", "uno", "un / una", "uno / una", "dos", "tres", "cuatro", "cinco", "seis",
        "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince",
        "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "cien",
        "rojo", "roja", "azul", "verde", "amarillo", "amarilla", "negro", "negra",
        "blanco", "blanca", "gris", "naranja", "rosa", "marrón",
        "madre", "mamá", "padre", "papá", "hermano", "hermana", "hermano / hermana",
        "hijo", "hija", "familia", "amigo", "amiga", "amigo / amiga", "persona", "gente",
        "hombre", "mujer", "niño", "niña",
        "agua", "pan", "café", "té", "baño", "casa", "hogar", "calle", "ciudad", "país",
        "comida", "desayuno", "almuerzo", "cena", "el almuerzo / la comida", "leche",
        "vaso", "taza", "mesa", "puerta", "dinero", "precio", "tarjeta", "billete",
        "cuenta", "llave", "teléfono", "móvil", "teléfono / móvil", "tiempo", "día",
        "noche", "tarde", "hora", "minuto", "segundo", "semana", "mes", "año", "fecha",
        "nombre", "apellido", "edad", "dirección", "número", "lugar", "cosa", "trabajo",
        "problema", "pregunta", "respuesta", "hospital", "tienda", "estación",
        "coche", "auto", "el coche / el auto", "autobús", "metro", "tren", "taxi",
        "ser", "estar", "tener", "hacer", "ir", "venir", "querer", "poder", "saber",
        "conocer", "decir", "dar", "ver", "hablar", "comer", "beber", "vivir", "dormir",
        "trabajar", "gustar", "necesitar", "pensar", "creer", "llamar", "llegar", "salir",
        "entrar", "volver", "poner", "tomar", "llevar", "traer", "esperar", "preguntar",
        "responder", "entender", "comprender", "aprender", "empezar", "terminar",
        "ayudar", "mirar", "escuchar", "leer", "escribir", "abrir", "cerrar",
        "subir", "bajar", "comprar", "pagar", "costar", "cambiar", "buscar", "encontrar"
    )

    val STAGE2_LEXICON = setOf(
        "arroz", "fruta", "ensalada", "carne", "pollo", "pescado", "huevo", "queso",
        "sopa", "patata", "tomate", "manzana", "plátano", "azúcar", "sal", "aceite",
        "cerveza", "vino", "zumo", "jugo", "helado", "postre", "chocolate", "mantequilla",
        "verdura", "limón", "cebolla", "ajo", "mandarina", "hamburguesa", "mermelada",
        "pizza", "sándwich", "pastel", "panadería",
        "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo",
        "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa", "mil",
        "medianoche", "mediodía",
        "pronto", "temprano", "todavía", "aún", "luego", "después", "antes", "a veces",
        "casi", "primero", "primero / primera", "último", "último / última", "mismo",
        "mismo / misma", "juntos", "juntas", "de noche",
        "bueno", "buena", "buen", "malo", "mala", "grande", "gran", "pequeño", "pequeña",
        "nuevo", "nueva", "viejo", "vieja", "fácil", "difícil", "mejor", "peor",
        "alto", "alta", "bajo", "baja", "largo", "larga", "corto", "corta",
        "frío", "fría", "caliente", "caro", "cara", "barato", "barata",
        "feliz", "triste", "alegría", "cansado", "cansada", "listo", "lista",
        "ocupado", "ocupada", "libre", "abierto", "abierta", "cerrado", "cerrada",
        "lleno", "llena", "vacío", "vacía", "seguro", "segura", "importante",
        "posible", "imposible", "normal", "raro", "rara", "diferente", "igual", "real",
        "verdadero", "falso", "correcto", "fuerte", "débil", "duro", "blando", "ligero", "pesado",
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
        "ropa", "zapato", "vez", "la vez"
    )

    val STAGE3_LEXICON = setOf(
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
        "silla", "sillón", "sofá", "cama", "almohada", "sábana", "manta", "armario",
        "espejo", "lámpara", "luz", "techo", "ventana", "pared", "pasillo", "balcón",
        "terraza", "garaje", "jardín", "escalera", "ascensor", "ducha", "toalla", "jabón",
        "váter", "grifo", "botella", "caja", "bolsa", "televisión", "ordenador",
        "limpiador", "jarra",
        "faltar", "sobrar", "caer", "acabar", "prometer", "conseguir", "lograr",
        "girar", "doblar", "cruzar", "aparcar", "conducir", "manejar", "respirar",
        "toser", "doler", "curar", "visitar", "invitar"
    )

    val STAGE4_LEXICON = setOf(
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
        "mira", "¡mira!", "ven", "dime", "dígame", "¿dígame?", "espera", "espere",
        "abre", "cierra", "pasa", "oye", "oiga", "venga", "¡venga!", "toma", "tome",
        "dame", "deme", "vamos", "entra", "sal", "tranquilo", "tranquila", "¡tranquilo!",
        "¡tranquila!", "cuidado", "silencio", "perdona", "perdone",
        "llamarse", "levantarse", "ducharse", "acostarse", "lavarse", "vestirse",
        "sentarse", "quedarse", "despertar", "despertarse", "dormirse"
    )

    val STAGE5_LEXICON = setOf(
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
        "deber", "soler", "parecer", "parecerse"
    )

    val STAGE6_LEXICON = setOf(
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
        "me parece", "me importa", "me falta", "me sobra", "me molesta"
    )

    val STAGE7_LEXICON = setOf(
        "equipaje", "reserva", "pasaporte", "visado", "vuelo", "embarque", "aduana",
        "retraso", "cancelación", "itinerario", "excursión", "turismo", "turista", "guía",
        "check-in", "check-out",
        "oficina", "reunión", "empresa", "compañía", "negocio", "proyecto", "contrato",
        "sueldo", "salario", "horario", "turno", "descanso", "vacaciones", "festivo",
        "currículum", "entrevista", "puesto", "tarea", "informe", "carpeta", "archivo",
        "documento", "firma", "sello", "agenda", "calendario", "fin de semana",
        "deporte", "fútbol", "baloncesto", "tenis", "natación", "gimnasio", "partido", "equipo",
        "piscina", "estadio", "entrenamiento", "senderismo", "camping", "isla"
    )

    val STAGE8_LEXICON = setOf(
        "amable", "simpático", "simpática", "antipático", "antipática", "educado", "educada",
        "nervioso", "nerviosa", "cómodo", "cómoda", "incómodo", "limpio", "limpia",
        "sucio", "sucia", "rápido", "rápida", "lento", "lenta", "divertido", "divertida",
        "aburrido", "aburrida", "interesante", "peligroso", "peligrosa", "alegre",
        "contento", "contenta", "enfadado", "enfadada", "preocupado", "asustado",
        "sorprendido", "emocionado", "orgulloso", "tímido", "valiente", "generoso", "egoísta",
        "honesto", "sincero", "puntual", "paciente", "impaciente", "perezoso",
        "inteligente", "tonto", "guapo", "guapa", "feo", "fea", "joven", "mayor", "menor",
        "moderno", "antiguo", "útil", "inútil", "necesario", "suficiente", "gratuito", "perfecto"
    )

    val IRREG_PRETERITE = setOf(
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
        "nació", "nacieron", "asistieron"
    )

    val IRREG_IMPERFECT = setOf(
        "era", "eras", "éramos", "erais", "eran",
        "iba", "ibas", "íbamos", "ibais", "iban",
        "veía", "veías", "veíamos", "veíais", "veían"
    )

    val IRREG_FUTURE = setOf(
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
        "valdré", "valdrá", "cabré", "cabrá"
    )

    val IRREG_CONDITIONAL = setOf(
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
        "gustaría", "encantaría", "importaría", "debería", "deberías", "deberíamos", "quisiera"
    )

    val IMPERFECT_SUBJ_WORDS = setOf(
        "fuera", "fueras", "fuéramos", "fueran", "fuese", "fuesen",
        "tuviera", "tuvieras", "tuviéramos", "tuvieran", "tuviese",
        "hiciera", "hicieras", "hiciéramos", "hicieran", "hiciese",
        "pudiera", "pudieras", "pudiéramos", "pudieran", "pudiese",
        "hubiera", "hubieras", "hubiéramos", "hubieran", "hubiese",
        "supiera", "viniera", "dijera", "pusiera", "diera", "viera", "estuviera", "estuviese"
    )

    val SUBJ_PRESENT_IRREG = setOf(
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
        "traiga", "caiga", "haya"
    )

    val FORMAL_IMPERATIVE_WORDS = setOf(
        "añada", "ponga", "gire", "doble", "siga", "tome", "espere", "abra", "cierre",
        "haga", "diga", "tenga", "vaya", "venga", "suba", "baje", "freme", "frene", "pare",
        "señalice", "compruebe", "revise", "mantenga", "reduzca", "respete", "túmbese", "siéntese"
    )

    val RIA_NOUNS = setOf(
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
        "tecnología", "ideología", "biología", "psicología", "sociología", "ecología"
    )

    val PRETERITE_O_NOUNS = setOf(
        "avión", "camión", "ratón", "limón", "melón", "jamón", "jabón", "balón", "sillón",
        "cajón", "salón", "buzón", "botón", "carbón", "algodón", "corazón", "perdón", "buró",
        "dominó", "bongó", "rococó", "plató", "menú", "champú", "tabú", "bambú", "iglú"
    )

    val NON_PAST_IMPERF_WORDS = setOf(
        "sábana", "cabaña", "calabaza", "caravana", "guayaba", "sílaba",
        "día", "días", "tía", "tías", "mía", "mías", "fría", "frías", "vacía", "vacías",
        "guía", "guías", "vía", "vías", "manía", "bujía", "batería", "avería"
    )

    val TECH_DRIVING_WORDS = listOf(
        "alternador", "catalizador", "radiador", "servomotor", "cigüeñal",
        "árbol de levas", "embrague", "palanca de cambios", "pastilla de freno",
        "disco de freno", "amortiguador", "dirección asistida", "bujía",
        "pistón", "cilindro", "culata", "cárter", "diferencial",
        "neumático", "banda de rodadura", "aquaplaning", "derrape",
        "tacógrafo", "catadióptrico", "luz de gálibo",
        "deslumbramiento", "distancia de detención", "distancia de frenado",
        "distancia de reacción", "tiempo de reacción", "alcoholemia", "etilómetro",
        "inmovilización", "permiso por puntos", "masa máxima autorizada", "remolque",
        "semirremolque", "vehículo articulado", "cuadriciclo", "ciclomotor",
        "trolebús", "calzada", "arcén", "mediana", "bordillo",
        "carril reversible", "carril adicional", "red viaria", "isleta",
        "cebreado", "resalto", "badén", "visibilidad reducida",
        "parte amistoso", "adherencia", "frenada de emergencia", "itv"
    )

    val TECH_MEDICAL_WORDS = listOf(
        "cuádriceps", "deltoides", "rótula", "tímpano",
        "tabique", "encía", "paladar", "frenillo", "juanete", "nudillo",
        "vena", "arteria", "aorta", "vesícula", "glóbulo", "médula",
        "disco intervertebral", "ligamento", "cordón umbilical", "cavidad torácica",
        "pabellón auricular", "fosa nasal", "marcapasos", "quirófano",
        "osteoporosis", "cirrosis", "faringitis", "gastritis", "úlcera",
        "esguince", "antiséptico", "antiácido", "antihistamínico", "antibiótico",
        "analgésico", "anestesia", "cesárea", "biopsia", "electrocardiograma",
        "paro cardíaco", "válvula cardíaca", "insuficiencia renal", "hígado",
        "riñón", "páncreas", "bazo", "tiroides", "tráquea", "laringe",
        "esófago", "duodeno", "próstata", "útero", "ovario",
        "neurona", "coágulo", "embolia", "trombosis",
        "infarto", "antígenos", "patógeno", "contraindicación", "posología",
        "intravenoso", "cardiovascular", "neurológico"
    )

    val PROVERBS_REFRANES = listOf(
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
        "quien siembra vientos", "zapatero a tus zapatos"
    )

    val COLLOCATIONS_STAGE16 = listOf(
        "darse cuenta", "ponerse de acuerdo", "echar una mano", "tener en cuenta",
        "hacer caso", "tomar una decisión", "tener ganas", "valer la pena", "merecer la pena",
        "fijarse en", "convertirse en", "hacerse cargo", "llevar a cabo", "dar un paseo",
        "echar de menos", "estar de acuerdo", "ponerse en contacto", "tener lugar",
        "dar igual", "dar la vuelta", "ir de compras", "sacar provecho",
        "de hecho", "sin embargo", "por lo visto", "a propósito", "por un lado", "por otro lado",
        "en cambio", "respecto a", "con respecto a", "a pesar de", "sin lugar a dudas",
        "por si acaso", "de todas formas", "de todas maneras", "a la vez", "en realidad",
        "es decir", "o sea", "al menos", "por lo menos", "no obstante", "sin duda",
        "acabar de", "dejar de", "volver a", "ponerse a"
    )

    val IDIOMS_SLANG_STAGE17 = listOf(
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
        "ponerse las pilas", "tirar la toalla", "tomarse el pelo", "dar en el clavo"
    )

    val CORE_INFINITIVE_STAGES: Map<String, Int> = buildMap {
        listOf(
            "ser", "estar", "tener", "hacer", "ir", "venir", "querer", "poder", "saber",
            "conocer", "decir", "dar", "ver", "hablar", "comer", "beber", "vivir", "dormir",
            "trabajar", "gustar", "necesitar", "pensar", "creer", "llamar", "llegar", "salir",
            "entrar", "volver", "poner", "tomar", "llevar", "traer", "esperar", "preguntar",
            "responder", "entender", "comprender", "aprender", "empezar", "terminar",
            "ayudar", "mirar", "escuchar", "leer", "escribir", "abrir", "cerrar",
            "subir", "bajar", "comprar", "pagar", "costar", "cambiar", "buscar", "encontrar"
        ).forEach { put(it, 1) }
        listOf(
            "pasar", "quedar", "recordar", "olvidar", "seguir", "dejar", "sentir", "sentirse",
            "intentar", "probar", "funcionar", "servir", "romper", "explicar", "mover", "moverse",
            "parar", "continuar", "comenzar", "perder", "ganar", "usar", "utilizar",
            "preferir", "elegir", "decidir", "avisar", "contestar", "cuidar", "descansar",
            "limpiar", "preparar", "cocinar", "viajar", "pasear", "caminar", "andar",
            "correr", "saltar", "enseñar", "estudiar", "reír", "llorar", "gritar"
        ).forEach { put(it, 2) }
        listOf(
            "faltar", "sobrar", "caer", "acabar", "prometer", "conseguir", "lograr",
            "girar", "doblar", "cruzar", "aparcar", "conducir", "manejar", "frenar",
            "respirar", "toser", "doler", "curar", "sanar", "visitar", "invitar"
        ).forEach { put(it, 3) }
        listOf(
            "llamarse", "levantarse", "ducharse", "acostarse", "lavarse", "vestirse",
            "sentarse", "quedarse", "despertarse", "dormirse", "peinarse", "afeitarse",
            "maquillarse", "quitarse", "ponerse", "reírse", "enfadarse", "alegrarse", "preocuparse"
        ).forEach { put(it, 4) }
    }

    val SUBJ_TRIGGERS = listOf(
        "ojalá", "para que", "antes de que", "sin que",
        "a menos que", "a fin de que", "con tal de que",
        "espero que", "quiero que", "necesito que", "pido que",
        "dudo que", "no creo que", "no pienso que",
        "es importante que", "es necesario que", "es mejor que",
        "es posible que", "puede que", "me alegro de que",
        "siento que", "te recomiendo que", "te aconsejo que"
    )

    val IMPERF_SUBJ_NOUN_EXCL = setOf(
        "para", "cara", "clara", "rara", "cuchara", "lámpara", "cámara", "manera",
        "primera", "tercera", "carretera", "acera", "madera", "bandera",
        "frontera", "escalera", "nevera", "lavadora", "silla", "mesa", "casa"
    )

    val COMPLEX_REL_MARKERS = listOf(
        "el cual", "la cual", "los cuales", "cuyo", "cuya", "cuyos", "cuyas",
        "a través de", "sin embargo", "a pesar de", "mientras que", "a medida que"
    )

    private val ES_WORD_TOKEN_REGEX = Regex("[a-záéíóúüñ]+")

    internal data class IndexedPhraseList(
        val byAnchorToken: Map<String, List<String>>,
        val fallbackPhrases: List<String>
    )

    private fun buildWholePhraseIndex(phrases: List<String>): IndexedPhraseList {
        val map = HashMap<String, MutableList<String>>(phrases.size * 2)
        val fallback = ArrayList<String>()
        for (phrase in phrases) {
            // Longest pure-letter token inside phrase maximizes selectivity and is guaranteed
            // to appear as an exact RE_WORDS token whenever containsWholePhrase(low, phrase) matches.
            val anchor = ES_WORD_TOKEN_REGEX.findAll(phrase)
                .map { it.value }
                .maxByOrNull { it.length }
            if (anchor != null) {
                map.getOrPut(anchor) { ArrayList(2) }.add(phrase)
            } else {
                fallback.add(phrase)
            }
        }
        return IndexedPhraseList(map, fallback)
    }

    private fun buildSubstringProverbIndex(phrases: List<String>): IndexedPhraseList {
        val map = HashMap<String, MutableList<String>>(phrases.size * 2)
        val fallback = ArrayList<String>()
        for (phrase in phrases) {
            val firstSpace = phrase.indexOf(' ')
            val lastSpace = phrase.lastIndexOf(' ')
            val interior = if (firstSpace >= 0 && lastSpace > firstSpace) {
                phrase.substring(firstSpace + 1, lastSpace)
            } else {
                ""
            }
            // Any pure-letter token surrounded by spaces inside the proverb is guaranteed
            // to appear as an exact RE_WORDS token whenever `phrase in low` is true.
            val anchor = ES_WORD_TOKEN_REGEX.findAll(interior)
                .map { it.value }
                .maxByOrNull { it.length }
            if (anchor != null) {
                map.getOrPut(anchor) { ArrayList(2) }.add(phrase)
            } else {
                fallback.add(phrase)
            }
        }
        return IndexedPhraseList(map, fallback)
    }

    internal val TECH_DRIVING_INDEX: IndexedPhraseList by lazy { buildWholePhraseIndex(TECH_DRIVING_WORDS) }
    internal val TECH_MEDICAL_INDEX: IndexedPhraseList by lazy { buildWholePhraseIndex(TECH_MEDICAL_WORDS) }
    internal val PROVERBS_INDEX: IndexedPhraseList by lazy { buildSubstringProverbIndex(PROVERBS_REFRANES) }
    internal val COLLOCATIONS_16_INDEX: IndexedPhraseList by lazy { buildWholePhraseIndex(COLLOCATIONS_STAGE16) }
    internal val IDIOMS_17_INDEX: IndexedPhraseList by lazy { buildWholePhraseIndex(IDIOMS_SLANG_STAGE17) }
    internal val SUBJ_TRIGGERS_INDEX: IndexedPhraseList by lazy { buildWholePhraseIndex(SUBJ_TRIGGERS) }
    internal val COMPLEX_REL_INDEX: IndexedPhraseList by lazy { buildWholePhraseIndex(COMPLEX_REL_MARKERS) }

    val WORD_STAGE_LEXICON: Map<String, Int> by lazy {
        val map = HashMap<String, Int>(1024)
        fun seed(words: Set<String>, stage: Int) {
            for (raw in words) {
                val toks = StageClassifier.tokenizeWords(StageClassifier.stripLeadingArticle(raw))
                if (toks.size == 1) {
                    val tok = toks[0]
                    val prev = map[tok]
                    if (prev == null || stage < prev) {
                        map[tok] = stage
                    }
                }
            }
        }
        seed(STAGE1_CORE, 1)
        seed(STAGE2_LEXICON, 2)
        seed(STAGE3_LEXICON, 3)
        seed(STAGE4_LEXICON, 4)
        seed(STAGE5_LEXICON, 5)
        seed(STAGE6_LEXICON, 6)
        seed(STAGE7_LEXICON, 7)
        seed(STAGE8_LEXICON, 8)
        for ((verb, stage) in CORE_INFINITIVE_STAGES) {
            val prev = map[verb]
            if (prev == null || stage < prev) {
                map[verb] = stage
            }
        }
        map
    }

    fun isSpanishInfinitive(word: String): Boolean {
        val w = StageClassifier.normalizeToken(word)
        if (w.length < 2 || w in NON_INF_WORDS) return false
        if (w in KNOWN_INF_EXACT) return true
        if (w.endsWith("arse") || w.endsWith("erse") || w.endsWith("irse") ||
            w.endsWith("árse") || w.endsWith("érse") || w.endsWith("írse")
        ) {
            return w.length >= 5
        }
        val endsInf = w.endsWith("ar") || w.endsWith("er") || w.endsWith("ir") || w.endsWith("eír")
        if (!endsInf) return false
        val excluded = w.endsWith("dor") || w.endsWith("tor") || w.endsWith("sor") ||
            w.endsWith("ior") || w.endsWith("ular") || w.endsWith("ilar")
        return !excluded && w.length >= 4
    }
}
