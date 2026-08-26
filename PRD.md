1. DESCRIPCIÓN DEL SISTEMA
   NexxusDeck es una aplicación Full-Stack diseñada para automatizar y centralizar el flujo de trabajo de creación de proxies de Magic: The Gathering (MTG). Actúa como un Workflow Manager, eliminando el trabajo manual de escribir prompts repetitivos. La aplicación ingiere listas de mazos, aplica algoritmos de aleatoriedad estructurada para generar prompts únicos en formato Danbooru (resolviendo la "pereza" de los modelos de lenguaje), envía trabajos en cola a la API local de Forge (Stable Diffusion), y gestiona la revisión y exportación de imágenes para Proxyshop.

2. STACK TECNOLÓGICO
   Base de Datos: PostgreSQL (Relacional, ideal para manejar las listas de tags, reglas de exclusión y estados de los mazos).

Backend: Node.js (Recomendado: NestJS con TypeScript y TypeORM/Prisma). Encargado de la lógica del "Sandbox", el cortafuegos de contradicciones y la comunicación con la API de Forge.

Frontend: React / Next.js (TypeScript). Interfaz gráfica para importar mazos, visualizar la cola de generación y el panel de control de calidad (aprobación/rechazo de imágenes).

3. ARQUITECTURA DE BASE DE DATOS (PostgreSQL - Entidades Clave)
   El sistema necesita un diseño de base de datos robusto para el motor "Sandbox":

Tablas de Mazo (Decks & Cards):

Deck: id, name, theme (ej: "Arabian Belly Dancers").

Card: id, deck_id, name, type (creature, basic_land, token, spell), is_dfc (booleano, indica si tiene cara A y B), status (pending, generated, approved).

Tablas del Sandbox (Tags & Categories):

Categorías: Tops, Bottoms, Poses, Ángulos, Expresiones, Razas (Merfolk, Goblin, etc.), Accesorios.

La app debe hacer selecciones aleatorias puras (True Randomness vía SQL ORDER BY RANDOM()) desde estas tablas para construir el esqueleto del prompt.

Tabla de Reglas (Contradiction Firewall):

Tabla que relacione tags incompatibles. Ej: Si se selecciona el tag from behind (ID 10), se bloquean los tags de la categoría Chest Exposure (IDs 20, 21, 22).

4. LÓGICA DE LA APLICACIÓN Y FLUJO DE USUARIO (User Journey)
   Paso 1: Ingesta del Mazo (Deck Manager)
   Input: El usuario pega una lista de texto (formato Moxfield).

Lógica Node.js: El backend parsea el texto. Identifica el nombre de la carta, la cantidad, si es un Token, y si es una carta de doble cara (DFC).

Edge Case DFC: Si es DFC, el sistema divide automáticamente el registro en dos filas en la BD: Nombre de Carta [A] y Nombre de Carta [B].

Paso 2: Motor de Prompts y Ensamblaje (El Sandbox)
Por cada carta en la base de datos, el backend ensambla un prompt único mediante la siguiente lógica:

Fijos: Concatena un prefijo y sufijo fijo (ej: (cowboy shot:1.2), 1girl...).

Aleatoriedad (True Random): Consulta a PostgreSQL para obtener 1 Ángulo, 1 Pose de Acción, 1 Outfit, 1 Expresión.

Cortafuegos de Contradicciones (Lógica Crítica en Node.js):

Regla 1: Solo 1 tag de exposición (cleavage, underboob, sideboob).

Regla 2 (Física): Si el ángulo es from behind o over the shoulder, se prohíbe incluir cleavage o bare stomach.

Regla 3 (Piso): Quedan eliminadas de la BD las poses de suelo (crawling, dogeza) para no romper el encuadre cowboy shot.

Regla 4 (Baneo de Tags): Jamás enviar no bra, no panties, ni tags de texto (kanji, english text, watermark).

Inyección de Diccionario MTG: El sistema lee el nombre de la carta o sus atributos y fuerza tags de raza:

Merfolk: Inyecta blue skin, fin ears, scaled legs (Bloquea colas de pez).

Goblin: Inyecta shortstack, green skin.

Tierras Básicas: Fuerza la paleta de color (Swamp = morado/negro, Mountain = rojo/rocoso, sin chicas disfrazadas de montañas).

Paso 3: Orquestador y Cola de Trabajo (Forge API Integration)
Cola de Tareas (Job Queue): Node.js envía peticiones HTTP de forma secuencial a la API REST local de Forge (Stable Diffusion).

Payload: El JSON incluye el Prompt ensamblado, Negative Prompt, Modelo (Illustrious base), Steps, CFG Scale y Seed aleatoria.

Recepción: El backend recibe la imagen en Base64, la guarda en almacenamiento local y actualiza el status de la carta a generated.

Paso 4: Control de Calidad y Exportación (Proxyshop Pipeline)
UI de Revisión: El frontend muestra un panel estilo grilla con las cartas generadas.

El usuario puede hacer clic en "Rechazar". El backend automáticamente solicita una nueva generación a Forge para esa carta específica, variando la semilla o generando un nuevo prompt aleatorio.

Exportación: Al aprobar el mazo, Node.js empaqueta las imágenes.

Lógica de Nomenclatura Crítica: El archivo se renombra con el formato exacto requerido por Proxyshop (Ej: 001 - Nombre de la Carta.png).

Los Tokens y las cartas DFC (A y B) se numeran al final del mazo obligatoriamente.

5. REQUERIMIENTOS DE DESARROLLO PARA ANTIGRAVITY
   Fase 1: Inicializar el proyecto Node.js con el framework seleccionado, configurar la conexión a PostgreSQL y diseñar las migraciones/entidades de la Base de Datos.

Fase 2: Crear el parser para leer las listas de Moxfield y popular la tabla Cards.

Fase 3: Desarrollar el servicio PromptGeneratorService que contenga el motor de Sandbox y los IF/ELSE del Cortafuegos de Contradicciones.

Fase 4: Crear el cliente HTTP en Node.js que se conecte a [http://127.0.0.1:7860/sdapi/v1/txt2img](http://127.0.0.1:7860/sdapi/v1/txt2img) (API estándar de Forge/A1111) para gestionar la cola de renderizado.

Fase 5: Levantar el frontend en React para visualizar las tareas y aprobar las imágenes.
