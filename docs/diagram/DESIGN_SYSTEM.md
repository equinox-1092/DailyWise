---
name: "DailyWise — Sistema de Diseño"
description: "Sistema de diseño minimalista, cálido y de alto contraste para DailyWise, app Android de finanzas personales y rachas de ahorro en soles (S/)."
---

## Overview

**DailyWise** es una aplicación móvil Android de control de finanzas personales diseñada para responder una pregunta diaria con claridad inmediata: *¿cuánto puedo gastar hoy?* Su personalidad combina **calma financiera**, **cercanía cálida** y **motivación positiva** mediante rachas diarias y mensuales de ahorro.

El estilo visual sigue un **minimalismo moderno y cálido**: abundante espacio en blanco, tarjetas blancas con esquinas redondeadas de `16px` y sombras suaves sobre un lienzo gris muy claro (`#F8F9FA`), iconos de línea consistentes y números grandes con `tabular-nums`. Todo el sistema cuenta con su versión equivalente en **modo oscuro** sobre neutros profundos (nunca `#000000`).

---

## Colors

La paleta parte de un verde azulado profundo (`#0F766E`) para acciones principales, barras de progreso y estados activos, acompañado de un naranja cálido (`#F59E0B`) reservado para la racha, la llama del logotipo y destacados de recompensa.

- **Principal (`#0F766E`):** Botones principales, barras de ahorro y pestaña activa.
- **Acento (`#F59E0B`):** Racha diaria/mensual, llama de DailyWise y logros.
- **Estados semánticos:** Siempre se muestran con **color + icono + texto corto**, nunca solo color:
    - **Bien (`#137333`):** Presupuesto diario saludable.
    - **Cuidado (`#B06000`):** Margen diario ajustado.
    - **Crítico (`#B3261E`):** Presupuesto diario agotado o excedido.

```yaml
colors:
  brand-teal: "#0F766E"
  brand-flame: "#F59E0B"
  light:
    primary: "#0F766E"
    on-primary: "#FFFFFF"
    primary-container: "#D9F2EE"
    on-primary-container: "#003733"
    accent: "#F59E0B"
    on-accent: "#2A1700"
    accent-container: "#FFEEDE"
    on-accent-container: "#472A00"
    background: "#F3F6F5"
    surface: "#FFFFFF"
    surface-container: "#E9EFED"
    on-surface: "#14201E"
    on-surface-variant: "#55625F"
    outline: "#7A8784"
    outline-variant: "#DBE3E0"
    success: "#137333"
    on-success: "#FFFFFF"
    success-container: "#E6F4EA"
    on-success-container: "#0D5224"
    warning: "#B06000"
    on-warning: "#FFFFFF"
    warning-container: "#FEF7E0"
    on-warning-container: "#653E00"
    error: "#B3261E"
    on-error: "#FFFFFF"
    error-container: "#FCE8E6"
    on-error-container: "#690005"
  dark:
    primary: "#5DBDB2"
    on-primary: "#00201D"
    primary-container: "#00504A"
    on-primary-container: "#9CF2E8"
    accent: "#FFB95F"
    on-accent: "#2A1700"
    accent-container: "#472A00"
    on-accent-container: "#FFDDB8"
    background: "#0F1413"
    surface: "#19201F"
    surface-container: "#263130"
    on-surface: "#ECF2F0"
    on-surface-variant: "#A3B0AD"
    outline: "#74827F"
    outline-variant: "#2C3735"
    success: "#81C995"
    on-success: "#003919"
    success-container: "#0F381E"
    on-success-container: "#B8F2C6"
    warning: "#FFB95F"
    on-warning: "#2A1700"
    warning-container: "#3B2500"
    on-warning-container: "#FFDDB8"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#410002"
    on-error-container: "#FFDAD6"
```

---

## Typography

Se utiliza **Poppins** para encabezados y cuerpo por su trazo geométrico redondeado, cálido y de alta legibilidad en pantallas móviles Android (`360 × 800`), combinado con **Red Hat Mono** para códigos o referencias numéricas técnicas cuando sea necesario. Todas las cifras monetarias en soles (`S/`) y contadores de racha usan `tabular-nums`.

Los títulos de sección y pantalla tienen un **máximo de 3 palabras**.

```yaml
typography:
  display-lg:
    fontFamily: "Poppins"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 46px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Poppins"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Poppins"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Poppins"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Poppins"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Poppins"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Poppins"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Poppins"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

---

## Layout & Spacing

El diseño está optimizado para **Android vertical (`360 × 800`)** con una cuadrícula fluida de una columna y márgenes laterales generosos de `20px` (o `16px` en tarjetas compactas) sobre una escala estricta de `4px` / `8px`.

- **Estructura fija de app:** Encabezado superior limpio con el logotipo de DailyWise (letra `D` con llama naranja) y acceso rápido a racha; área principal con abundante espacio en blanco; botón flotante `+` siempre visible sobre la barra de navegación inferior de 5 pestañas (`Inicio`, `Movimientos`, `Metas`, `Resumen`, `Perfil`).
- **Botón principal:** Máximo **un botón principal por pantalla**, con altura mínima de `48px`.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 20px
  section: 24px
  page-margin: 20px
```

---

## Elevation & Depth

La jerarquía se construye mediante **contraste suave de superficie y sombras difusas**:
- En **modo claro**, las tarjetas blancas (`#FFFFFF`) descansan sobre el fondo `#F3F6F5` con una sombra ambiente sutil (`0 1px 2px` y `0 6px 20px`, teñidas de teal) y sin bordes pesados.
- En **modo oscuro**, se prescinde de sombras oscuras y la profundidad se expresa escalando capas tonales (`#0F1413` -> `#19201F` -> `#263130`) con bordes sutiles de `1px` en `#2C3735`.
- El botón flotante `+` utiliza una elevación pronunciada pero suave para mantenerse siempre visible sobre el contenido y la barra inferior.

---

## Shapes

Lenguaje de formas suaves y acogedoras:
- **Tarjetas principales y secundarias:** `16px` (`rounded-lg`).
- **Botones principales (`>= 48px`):** `12px` (`rounded-md`) o cápsula (`rounded-full`) según jerarquía; usamos `16px` o `12px` para botones de acción y `9999px` para píldoras de estado y botón flotante `+`.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

---

## Motion & Micro-interaction

Las transiciones son ágiles, cálidas y discretas. Los cambios de estado en pestañas, botones e interruptores responden en `120ms`, mientras que la apertura de hojas o tarjetas de registro desacelera suavemente en `240ms`. Solo se animan `transform`, `opacity` y color, respetando `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

---

## Voice & Content Strategy

- **Tono de voz:** Cercano, claro y alentador, en español neutro/latinoamericano (Perú, moneda en soles `S/`). Evita tecnicismos bancarios.
- **Concisión estricta:** Menos texto, más color, iconos y números grandes. **Títulos de máximo 3 palabras** (ej. `Disponible hoy`, `Racha activa`, `Movimientos recientes`).
- **Estados:** Siempre **color + icono + texto corto** (`Bien`, `Cuidado`, `Crítico`).
- **Acciones:** Verbos directos en infinitivo o imperativo claro (`Registrar gasto`, `Ajustar límite`), nunca `Aceptar` o `Enviar`.
- **Cifras y moneda:** Siempre con prefijo `S/` y dos decimales cuando corresponda (`S/ 45.00`, `S/ 1,240.00`). Nunca usar texto de relleno ni fotografías.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
