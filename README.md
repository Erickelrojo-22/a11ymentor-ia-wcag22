# A11yMentor IA — Evaluación de Accesibilidad Web (WCAG 2.2)

Prototipo web académico para la evaluación de accesibilidad en formularios y páginas HTML aplicando la metodología **WCAG-EM** y las pautas **WCAG 2.2** (niveles A, AA y AAA), con enfoque por tipo de discapacidad (**Visual, Auditiva, Motriz, Cognitiva, Habla y Vestibular**).

## Autores

- **Moreira Bailón Erick Alexander**
- **Ortiz García Carlos Luis**

Asignatura: Usabilidad y Accesibilidad · Ingeniería de Software (Sexto Nivel)

## Funcionalidades implementadas

1. **Identificación de usuario en el margen derecho**:
   - Indicador y acceso rápido de **Usuario** en el margen derecho de la cabecera y tarjeta de usuario activo en el área de trabajo.
   - Registro con perfil personal opcional (Visual, Auditiva, Motriz, Cognitiva, Habla/Voz, Vestibular/Fotosensible).
2. **Menú flotante de accesibilidad (opciones generales)**:
   - Botón flotante fijo en pantalla (`position: fixed`) accesible en todo momento con teclado (`Tab`, `Enter`, `Escape`).
   - Escala de texto de **50 % a 200 %** (`50 %`, `100 %`, `150 %`, `200 %`).
   - Opciones generales: Contraste reforzado (AAA), Modo oscuro, Espaciado de lectura (WCAG 1.4.12), Tipografía legible, Foco reforzado (WCAG 2.4.13), Controles ≥ 44 × 44 px (WCAG 2.5.5), Reducir movimiento (WCAG 2.3.3), Guía de lectura horizontal y Avisos textuales sin audio.
3. **Carga de códigos de formularios**:
   - Editor para pegar o editar código HTML directamente.
   - Carga de archivos `.html` / `.htm` locales (hasta 2 MB) y 3 ejemplos integrados (contacto con errores, matrícula con barreras Visual/Auditiva/Motriz y formulario accesible).
4. **Selección de tipos de discapacidad**:
   - Selección individual o múltiple para el análisis IA (**Visual**, **Auditiva**, **Motriz**, y más: **Cognitiva**, **Habla / Voz**, **Vestibular / Fotosensible**).
5. **Motor IA basado en reglas WCAG 2.2 y generación de informes con mejoras**:
   - Evalúa 22 reglas locales sobre una copia separada del documento HTML.
   - Presenta alertas, comprobaciones estructurales que superaron la regla y puntos de revisión manual. Incluye hallazgos con evidencia, recomendaciones, impresión/PDF, descarga en HTML y copia al portapapeles.

## Uso local

Abre `index.html` directamente en Microsoft Edge o Google Chrome (no requiere servidor ni conexión externa).

## Auditoría por URL

La página `auditoria.html` solicita a la API un análisis de hasta tres páginas públicas del mismo dominio aprobado. Chromium renderiza los recursos de ese origen y axe-core ejecuta sus reglas WCAG 2.2 A y AA. El informe incluye el perfil de pantalla, resultados técnicos y un campo para registrar evidencia manual. Se pueden comparar dos versiones o repetir la misma URL. La referencia se guarda en el navegador.

- **Prueba de principio a fin:** usa «Ejemplo con barreras», ejecuta el análisis y guarda el resultado como referencia. Ejecuta «Ejemplo corregido», y luego «Ejemplo con formulario y error» para probar la evaluación de varias páginas. La versión inicial contiene bajo contraste y un botón sin nombre. En el ejemplo corregido también puedes repetir la auditoría con la sección de ayuda abierta eligiendo «Abrir secciones desplegables nativas».
- **IA:** la API de OpenAI genera recomendaciones por hallazgo cuando se configura `OPENAI_API_KEY` en Render. La clave se queda en el servidor. Al proveedor se envían IDs internos, regla, criterio, tipo de elemento y mediciones numéricas. El diagnóstico técnico sigue disponible si falta la clave o falla el proveedor.
- **Alcance del piloto:** se limita a hosts HTTPS previamente aprobados, recursos del mismo origen, un máximo de tres URL por informe, sin autenticación de sitios y con límites de tiempo/concurrencia. Los recursos externos, redirecciones o recursos que exceden esos límites se informan como cobertura parcial. Para revisar otros estados, usa las URL que los exponen y registra también pruebas manuales.

### API en Render

El Blueprint `render.yaml` define un Web Service Docker a partir de `audit-api/`. El sitio estático existente se publica por separado. El frontend apunta a `https://a11ymentor-audit-api.onrender.com`. Si Render asigna otra URL, actualiza el origen en `auditoria.js` y en la política CSP de `auditoria.html`.

| Variable | Uso |
| --- | --- |
| `OPENAI_API_KEY` | Secreto de Render para habilitar el modelo. |
| `OPENAI_MODEL` | Modelo con Structured Outputs. Predeterminado `gpt-4.1-mini`. |
| `AUDIT_ALLOWED_HOSTS` | Nombres de host previamente autorizados, separados por comas. El dominio de la demostración está incluido. |
| `AUDIT_FRONTEND_ORIGINS` | Orígenes adicionales autorizados para usar la API, separados por comas. |

El entorno de ejecución debe permitir la protección de procesos de Chromium. Si el navegador no puede iniciar con ella, la API devuelve un error y conserva el sitio estático. El servidor no necesita credenciales de los sitios auditados.

### Pruebas del servicio

En `audit-api/`, ejecuta `npm ci`, `npx playwright install chromium` y `npm test`. En Linux agrega `--with-deps` al comando de instalación si faltan bibliotecas del navegador.
