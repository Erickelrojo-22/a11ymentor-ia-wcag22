# A11yMentor IA — Evaluación de Accesibilidad Web (WCAG 2.2)

Prototipo web académico para la evaluación de accesibilidad en formularios y páginas HTML aplicando la metodología **WCAG-EM** y las pautas **WCAG 2.2** (niveles A, AA y AAA), con enfoque por tipo de discapacidad (**Visual, Auditiva, Motriz, Cognitiva, Habla y Vestibular**).

## Autores

- **Moreira Bailón Erick Alexander**
- **Ortiz García Carlos Luis**

Asignatura: Usabilidad y Accesibilidad · Ingeniería de Software (Sexto Nivel)

## Funcionalidades implementadas

1. **Identificación de usuario en el margen derecho**:
   - Indicador y acceso rápido de **Usuario** en el margen derecho de la cabecera y tarjeta de usuario activo en el área de trabajo.
   - Registra un nombre o alias y elige entre auditar por URL y revisar HTML. El perfil es compartido en la misma pestaña durante la sesión. Los apoyos personales se eligen de forma opcional (Visual, Auditiva, Motriz, Cognitiva, Habla/Voz, Vestibular/Fotosensible).
2. **Menú flotante de accesibilidad (opciones generales)**:
   - Botón flotante fijo en pantalla (`position: fixed`) desde el registro y en los dos modos de evaluación, accesible con teclado (`Tab`, `Enter`, `Escape`).
   - Escala de texto de **50 % a 200 %** (`50 %`, `100 %`, `150 %`, `200 %`).
   - Opciones generales: Contraste reforzado (AAA), Modo oscuro, Espaciado de lectura (WCAG 1.4.12), Tipografía legible, Foco reforzado (WCAG 2.4.13), Controles ≥ 44 × 44 px (WCAG 2.5.5), Reducir movimiento (WCAG 2.3.3), Guía de lectura horizontal y Avisos textuales sin audio.
3. **Carga de códigos de formularios**:
   - Editor para pegar o editar código HTML directamente.
   - Carga de archivos `.html` / `.htm` locales (hasta 2 MB).
4. **Selección de tipos de discapacidad**:
   - Selección individual o múltiple para el análisis IA (**Visual**, **Auditiva**, **Motriz**, y más: **Cognitiva**, **Habla / Voz**, **Vestibular / Fotosensible**).
5. **Reglas WCAG 2.2 y recomendaciones de IA**:
   - Evalúa 22 reglas locales sobre una copia separada del documento HTML.
   - Presenta alertas, comprobaciones estructurales que superaron la regla y puntos de revisión manual. Incluye hallazgos con evidencia, recomendaciones, impresión/PDF, descarga en HTML y copia al portapapeles.
   - El informe identifica la ubicación, el selector y el fragmento detectado. En la versión publicada, «Generar recomendaciones con IA» añade correcciones para los hallazgos priorizados.

## Uso local

Abre `index.html` directamente en Microsoft Edge o Google Chrome (no requiere servidor ni conexión externa).

## Auditoría por URL

La página `auditoria.html` solicita a la API un análisis de hasta tres páginas públicas HTTPS del mismo dominio. Chromium renderiza la página y axe-core ejecuta sus reglas WCAG 2.2 A y AA. El informe incluye el perfil de pantalla, resultados técnicos y un campo para registrar evidencia manual. Se pueden comparar dos versiones o repetir la misma URL. La referencia se guarda en el navegador.

- **Uso profesional:** registra tu perfil, elige «Auditar por URL», ingresa las URL públicas de un mismo dominio y selecciona «Analizar páginas». Abre «Opciones de evaluación» si necesitas cambiar el tamaño de pantalla o revisar las secciones desplegables nativas abiertas. Al terminar, puedes documentar la revisión manual, imprimir el informe o guardar una referencia para comparar las mismas páginas después de corregirlas.
- **Ubicación de un hallazgo:** el informe indica la página, los contenedores y el elemento detectado. «Ver hallazgo en pantalla» muestra un recorte del estado auditado con el elemento marcado, incluso si la página carece de ancla. «Ir al elemento» o «Ir a la zona del elemento» se muestran cuando hay un enlace directo. Los hallazgos generales, ocultos o sin captura conservan la ubicación textual y la evidencia disponible. Las capturas se limitan por página y permanecen en el informe de la sesión.
- **IA:** OpenAI genera recomendaciones para hasta ocho hallazgos por informe cuando se configura `OPENAI_API_KEY` en Render. Al proveedor se envían IDs internos, reglas y datos técnicos como tipo de elemento, región y medición de contraste cuando corresponda. Los selectores, fragmentos y URL se conservan en el informe. El diagnóstico técnico sigue disponible si falta la clave o falla el proveedor.
- **Alcance:** acepta páginas públicas HTTPS con IPv4 pública, hasta cuatro redirecciones del documento principal y recursos HTTPS como estilos, scripts, imágenes y fuentes de CDNs públicos. Aplica límites de tiempo, concurrencia, tamaño y cantidad de recursos. Los recursos excluidos se indican en el informe. Las páginas con inicio de sesión o bloqueos a la automatización pueden quedar fuera del alcance.
- **Red:** el navegador, con sandbox y salida directa bloqueada, recibe los recursos a través del descargador. Para cada destino, el descargador resuelve las direcciones, rechaza redes privadas y reservadas y fija la conexión a una IP comprobada. Las redirecciones del documento se validan en cada salto.

### API en Render

El Blueprint `render.yaml` define un Web Service Docker a partir de `audit-api/`. El sitio estático existente se publica por separado. El frontend apunta a `https://a11ymentor-audit-api.onrender.com`. Si Render asigna otra URL, actualiza el origen en `app.js` y `auditoria.js`, y en las políticas CSP de `index.html` y `auditoria.html`.

| Variable | Uso |
| --- | --- |
| `OPENAI_API_KEY` | Secreto de Render para habilitar las recomendaciones. |
| `OPENAI_MODEL` | Modelo opcional con soporte de salidas estructuradas. Por defecto se usa `gpt-6-luna`. |
| `AUDIT_ALLOWED_HOSTS` | Restricción opcional, separada por comas, para los documentos principales y sus redirecciones. Vacío admite dominios públicos HTTPS. |
| `AUDIT_FRONTEND_ORIGINS` | Orígenes adicionales autorizados para usar la API, separados por comas. |

El entorno de ejecución debe permitir la protección de procesos de Chromium. Si el navegador no puede iniciar con ella, la API devuelve un error y conserva el sitio estático. El servidor no necesita credenciales de los sitios auditados.

### Pruebas del servicio

En `audit-api/`, ejecuta `npm ci`, `npx playwright install chromium` y `npm test`. En Linux agrega `--with-deps` al comando de instalación si faltan bibliotecas del navegador.
