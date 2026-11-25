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
   - Evalúa 22 reglas locales sobre una copia inerte del DOM (`<template>`).
   - Genera índice estimado WCAG 2.2, desglose por discapacidad, hallazgos con evidencia, comparativa **Antes / Después** en código, plan de mejoras priorizado, impresión/PDF, descarga en `.html` y copia al portapapeles.

## Uso local

Abre `index.html` directamente en Microsoft Edge o Google Chrome (no requiere servidor ni conexión externa).
