# DailyWise: diseño previo a la implementación

Estado: **aprobado. Fases 1, 2 y 3 implementadas** (ver secciones 9, 10 y 11).

App móvil de finanzas personales para Perú: soles (S/), fechas dd/mm/aaaa, zona America/Lima.
Funciona 100 % offline, guarda todo en SQLite local, no usa IA y prioriza Android.

---

## 0. Punto de partida del repositorio

- Plantilla `create-expo` con **Expo SDK 58**, React Native 0.88, React 19.3, TypeScript 6 y expo-router.
  - Tiene activados **React Compiler** y **typedRoutes**.
- Se usa **pnpm** (hay `pnpm-lock.yaml`). Los módulos nativos se instalan con `npx expo install`, que elige la versión compatible con el SDK.
- Los archivos de ejemplo de la plantilla (`explore.tsx`, `app-tabs`, `web-badge`, etc.) se eliminan en la Fase 1.
- **Web queda fuera de alcance.** `web.output: "server"` no aplica y expo-sqlite en web necesita configuración extra.

---

## 1. Estructura de carpetas

Organizada por **contexto** (bounded context). Cada contexto tiene sus capas de Clean Architecture.

```
src/app/
├─ features/                    # un contexto por carpeta
│  ├─ <contexto>/
│  │  ├─ domain/                # TypeScript puro: entidades, reglas, interfaces de repositorio
│  │  ├─ application/           # casos de uso (make<Contexto>(deps)) y sus puertos (*Deps)
│  │  ├─ data/                  # SQLite y adaptadores nativos que implementan los puertos
│  │  └─ presentation/          # pantallas y componentes del contexto
│  ├─ auth/                     # usuario, Argon2id, sesión en secure-store, ingresar/registro
│  ├─ categories/               # categorías y presupuesto mensual
│  ├─ fixed-payments/           # pagos fijos y vencimientos
│  ├─ movements/                # ingresos y gastos, registrar, lista paginada, pagar un vencimiento
│  ├─ budget/                   # perfil financiero, presupuesto diario, ahorro, semáforo
│  ├─ onboarding/               # tutorial, configuración inicial, cambio de perfil, recordatorios
│  ├─ streaks/                  # (Fase 2) racha diaria, protectores, racha mensual
│  ├─ goals/                    # (Fase 2) metas con aportes y fecha estimada
│  ├─ insights/                 # (Fase 3) resumen semanal y consejos por reglas
│  ├─ backup/                   # (Fase 3) respaldo JSON, exportar PDF/CSV, compartir
│  └─ dashboard/                # solo presentación: Inicio, Resumen, Perfil, barra de pestañas
├─ shared/                      # lo que usan todos y no pertenece a un contexto
│  ├─ domain/                   # money, calendar (Lima), errors, tipo del semáforo
│  ├─ application/ports.ts      # Clock, UnitOfWork
│  ├─ data/sqlite/              # apertura, WAL, migraciones
│  └─ presentation/             # tema, componentes base, formato S/ y dd/mm/aaaa
├─ main/                        # raíz de composición (lo más externo)
│  ├─ services.ts               # AppDeps + createServices: arma los casos de uso de todos los contextos
│  ├─ container.ts              # implementaciones concretas (SQLite, Argon2id, notificaciones)
│  └─ session/                  # estado de sesión (zustand), contexto React, avisos y ayudas de primera vez
└─ routes/                      # rutas de expo-router (archivos finos que reexportan pantallas)
```

**Por qué `main/` y `routes/` no están en `features/` ni en `shared/`:**
- expo-router trata como ruta todo archivo de su carpeta raíz, así que sus rutas viven aparte (`root: src/app/routes` en `app.json`).
- La raíz de composición importa todos los contextos. En `shared/` crearía una dependencia de shared hacia los contextos.

**Regla de dependencias (la verifica ESLint, `eslint.config.js`):**
- Dentro de un contexto: `domain ← application ← data / presentation`.
- `shared` no importa ningún contexto.
- Entre contextos, solo estas dependencias (grafo sin ciclos):

| Contexto | Puede importar |
|---|---|
| auth, categories, fixed-payments | (ninguno) |
| movements | categories, fixed-payments |
| budget | movements, fixed-payments |
| onboarding | budget, categories, fixed-payments |
| streaks, goals | budget |
| insights | movements, categories |
| backup | budget, categories, fixed-payments, movements, goals, streaks |
| dashboard | todos |

- Las pantallas reciben los casos de uso con `useContainer()`, no por import, así que una pantalla puede usar otro contexto sin crear una dependencia de código.
- Cuando un caso de uso necesita lógica de otro contexto, la recibe como función en sus `*Deps`. Por ejemplo, rachas recibe `budgetFor` y metas recibe `spendable`.

**Inyección de dependencias:** sin librería. `createServices(deps)` construye cada contexto con solo los puertos que declara.

**Abstracciones que NO se crean:** no hay Presenter/Interactor con interfaces de entrada y salida, ni eventos de dominio. Los casos de uso son funciones `async` que reciben DTOs planos.

---

## 2. Modelo de datos (SQLite)

Reglas que aplican a todas las tablas:
- Todo monto es `INTEGER` en **céntimos**.
- Toda fecha de negocio es `TEXT 'YYYY-MM-DD'` en hora de Lima.
- Toda tabla tiene `user_id`, y cada repositorio recibe el `userId` de la sesión. Un usuario no puede leer datos de otro.
- Las migraciones se controlan con `PRAGMA user_version`.
- Al abrir la base se ejecuta `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;`.

| Tabla | Columnas clave | Índices y notas |
|---|---|---|
| `users` | id, username (UNIQUE NOCASE), password_hash, salt, iterations, algo, created_at | Nunca se exporta |
| `user_settings` | user_id PK, income_type (`FIJO`/`VARIABLE`), expense_style (`FIJOS`/`FLUCTUANTES`), income_amount_cents, pay_frequency (`SEMANAL`/`QUINCENAL`/`MENSUAL`), next_pay_date, next_estimated_income_date, reference_income_cents, savings_mode (`PORCENTAJE`/`MONTO`), savings_value (puntos básicos o céntimos), cushion_cents, theme, tutorial_seen_at, setup_completed_at | 1 fila por usuario |
| `setup_progress` | user_id PK, step, draft_json, updated_at | Permite retomar la configuración |
| `categories` | id, user_id, name, icon, color, monthly_budget_cents, sort_order, archived_at | UNIQUE(user_id, name) |
| `movements` | id, user_id, type (`INGRESO`/`GASTO`), amount_cents CHECK > 0, local_date, category_id, description, payment_method (`EFECTIVO`/`YAPE_PLIN`/`DEBITO`/`CREDITO`), necessity (`NECESARIO`/`OPCIONAL`/`INNECESARIO`, NULL si es ingreso), notes, fixed_occurrence_id NULL, created_at, updated_at, deleted_at | Índices **parciales** `WHERE deleted_at IS NULL`: (user_id, local_date DESC, id DESC) para la lista y la paginación; (user_id, type, local_date) para los totales; (user_id, category_id, local_date) para el presupuesto por categoría |
| `fixed_payments` | id, user_id, name, amount_cents, category_id, frequency, due_day, remind_days_before, active | |
| `fixed_payment_occurrences` | id, user_id, fixed_payment_id, due_date, amount_cents, paid_movement_id NULL, paid_date NULL, paid_outside_app (bool) | UNIQUE(fixed_payment_id, due_date); índice (user_id, due_date) |
| `savings_entries` | id, user_id, local_date, amount_cents (+ aparta / − retira), goal_id NULL (NULL = ahorro del mes), source_movement_id NULL | índice (user_id, local_date). Aquí van el ahorro apartado y los aportes a metas |
| `goals` | id, user_id, name, target_cents, created_on, archived_at | Fase 2. Lo ahorrado se suma desde `savings_entries` (índice `ix_sav_goal`) |
| `daily_budget_snapshots` | PK(user_id, local_date), budget_cents, shortfall_cents, available_cents, pending_savings_cents, pending_fixed_cents, cushion_cents, days_to_cover, computed_at | `WITHOUT ROWID`. **Así se logra que el presupuesto no cambie durante el día.** También sirve para el botón "?" |
| `day_confirmations` | PK(user_id, local_date), created_at | "Hoy no gasté" (solo del día de hoy) |
| `month_closures` | PK(user_id, month 'YYYY-MM'), daily_streak_end, daily_best_end, savings_outcome, monthly_streak_end, monthly_best_end, closed_at | Fase 2. Una vez escrito, no se modifica. No hay tabla por día: el mes en curso se recalcula |
| `help_seen` | PK(user_id, key), seen_at | Para mostrar cada ayuda contextual una sola vez |

**Eliminar con deshacer:** se usa borrado lógico (`deleted_at`) y un aviso de 5 s con el botón "Deshacer". Al iniciar la app se purgan los registros borrados hace más de 24 h. Gracias a los índices parciales, las filas borradas no afectan las consultas.

---

## 3. Fórmulas e invariantes

### Definiciones (en céntimos)

```
saldo            = saldo_inicial + Σ ingresos − Σ gastos                       (dinero real)
apartado         = Σ savings_entries (ahorro del mes + metas, todo lo acumulado)
disponible       = saldo − apartado
ahorro_pendiente = max(0, meta_ahorro_mes − apartado_este_mes_sin_metas)
fijos_pendientes = Σ ocurrencias NO pagadas con due_date ≤ fin_ventana  (incluye las vencidas)
numerador        = disponible − ahorro_pendiente − fijos_pendientes − colchón
presupuesto_hoy  = numerador ≥ 0 ? floor(numerador / días_a_cubrir) : 0
falta            = numerador < 0 ? −numerador : 0         (es el faltante TOTAL, no por día)
```

### Invariantes

1. **El presupuesto se calcula como si fueran las 00:00.**
   - Se usan los movimientos con `local_date < hoy`.
   - Las ocurrencias pagadas hoy cuentan como pendientes en ese cálculo.
   - El resultado se guarda en `daily_budget_snapshots` la primera vez que se abre la app en el día.
   - Si la app se abre a las 18:00 y ya se registraron gastos, el resultado es el mismo que a las 00:00.
   - Si faltan días (la app no se abrió), sus snapshots se calculan al volver a abrirla.
2. **Un ingreso recibido hoy no cambia el presupuesto de hoy.** Se refleja mañana. La pantalla avisa: "Desde mañana: ~S/ X por día".
3. **El pago de un fijo reservado no cuenta en el gasto del día y no se cuenta dos veces.**
   - Al pagarlo bajan `saldo` y `fijos_pendientes` en el mismo monto, así que el numerador no cambia.
   - `gasto_del_día = Σ gastos de hoy sin fixed_occurrence_id + Σ max(0, pagado − reservado)` de los fijos pagados hoy.
   - Si se pagó más de lo reservado, el exceso sí cuenta como gasto del día.
4. **El ahorro no se cuenta dos veces.** Apartar S/ X baja `disponible` y `ahorro_pendiente` en X. Lo mismo ocurre con los aportes a metas, que salen de `disponible`.
5. **El saldo no usado pasa a los días siguientes sin código especial:** el snapshot de mañana se calcula con el saldo real.
6. **Redondeo:** se usa `floor` al céntimo. La suma de los presupuestos diarios nunca supera el dinero disponible.
7. **`días_a_cubrir` incluye hoy:**
   - Ingreso fijo: desde hoy hasta el día anterior al próximo cobro.
   - Ingreso variable: hasta el día anterior al próximo cobro estimado, o hasta fin de mes si no hay estimado.
   - Siempre es ≥ 1.
8. **`fin_ventana` de los fijos pendientes:**
   - Ingreso fijo: el día anterior al próximo cobro (lo que vence después se paga con el siguiente sueldo).
   - Ingreso variable: siempre **fin de mes**, aunque haya un cobro estimado antes, porque ese cobro no está garantizado.
9. **Meta de ahorro:**
   - Ingreso fijo: se guarda en % o en S/ y el otro valor se calcula.
     - El equivalente mensual del sueldo es: mensual ×1, quincenal ×2, semanal ×52/12.
   - Ingreso variable: es un % de cada ingreso recibido, así que `meta_mes = floor(Σ ingresos_mes × %)`. Al registrar un ingreso, la app propone "Apartar S/ X" ya calculado, que se confirma con 1 toque.
10. **Cambio de perfil:** es la única excepción que recalcula el snapshot de hoy. Se aplica desde hoy, no toca días ni meses cerrados y no borra el historial.

### Ejemplos numéricos (las 4 combinaciones)

**A. Ingreso fijo y gastos fijos.** Sueldo S/ 3,000 mensual, cobro el 30/12. Hoy es 16/12.
- `días` = del 16 al 29 = **14**.
- Saldo S/ 2,000.00 y apartado S/ 100.00, así que el disponible es **1,900.00**.
- Meta 10 % = 300.00. Ya se apartaron 100.00, así que el ahorro pendiente es **200.00**.
- Fijos pendientes hasta el 29/12: luz 120.00 + internet 90.00 = **210.00**. El alquiler vence el 01/01, después del cobro, así que no se cuenta.
- Colchón **50.00**.
- Cálculo: (1,900 − 200 − 210 − 50) / 14 = 1,440 / 14 = 102.857 → **S/ 102.85 por día**.

**B. Ingreso fijo y gastos fluctuantes.** Quincenal S/ 1,200, próximo cobro el 31/12. Hoy es 20/12.
- `días` = **11**.
- Disponible 900.00.
- Meta S/ 150 ya apartada, así que el ahorro pendiente es 0.
- Fijo pendiente: celular 49.90.
- Colchón sugerido: 5 % de 2,400 = 120.00.
- Cálculo: (900 − 0 − 49.90 − 120) / 11 = 730.10 / 11 = 66.372 → **S/ 66.37**.

**C. Ingreso variable y gastos fijos.** Freelance, sin cobro estimado. Hoy es 10/12, así que `días` = del 10 al 31 = **22**.
- Disponible 1,300.00.
- Ingresos del mes 2,000.00 × 15 % = meta 300.00. Ya se apartaron 200.00, así que el ahorro pendiente es 100.00.
- Fijos hasta fin de mes: alquiler 600.00 + internet 90.00 = 690.00.
- Colchón 150.00.
- Cálculo: (1,300 − 100 − 690 − 150) / 22 = 360 / 22 = 16.363 → **S/ 16.36**.

**D. Ingreso variable, gastos fluctuantes y caso negativo.** Hoy es 12/12 y el cobro estimado es el 18/12, así que `días` = **6**.
- Disponible 400.00, ahorro pendiente 60.00, fijos 350.00, colchón 100.00.
- Cálculo: 400 − 60 − 350 − 100 = −110.
- Se muestra **S/ 0.00** y "Te faltan S/ 110.00 para cubrir tus compromisos".
- Propuestas de ajuste:
  - Bajar el colchón a 0 reduce lo que falta a S/ 10.00.
  - Posponer el ahorro de este mes.

**Arrastre del saldo en dos días.** Disponible 1,500, ahorro pendiente 200, fijos 450, colchón 100, `días` 15.
- Día 1: 750 / 15 = **S/ 50.00**. Se gastan S/ 30.00, así que se cumple el día.
- Día 2: (1,470 − 200 − 450 − 100) / 14 = 720 / 14 = **S/ 51.42**. Los S/ 20 que sobraron se repartieron entre los días restantes.
- En el día 2 se paga la luz, reservada en 120.00:
  - El saldo pasa a 1,350 y los fijos a 330. El numerador sigue en 720.
  - El gasto del día 2 es 0.
  - Día 3: 720 / 13 = **S/ 55.38**.
- Si la luz hubiera costado 135.00, los **15.00 de exceso** contarían como gasto del día 2.

### Semáforo (propuesta de umbrales)

Pantalla de inicio. Siempre se muestra color + icono + texto:
- **Rojo** ("Crítico"):
  - el gasto de hoy supera el presupuesto, o
  - falta > 0, o
  - lo Innecesario del mes es más del **20 %** del gasto del mes.
- **Amarillo** ("Excesivo"): el gasto de hoy está entre el **80 % y el 100 %** del presupuesto, o lo Innecesario está entre el 10 % y el 20 %.
- **Verde** ("Vas bien"): en cualquier otro caso.

Por categoría: verde ≤ 80 % del presupuesto mensual, amarillo entre 80 % y 100 %, rojo > 100 %.

### Rachas (Fase 2)

- **Racha diaria.** El día *d* se evalúa cuando termina:
  - Con movimientos: cumple si `gasto_del_día(d) ≤ presupuesto fijado de d`. El gasto se mide igual que en el presupuesto (de un pago fijo reservado solo cuenta el exceso). Un día con solo un ingreso cumple.
  - Sin movimientos: solo cumple si el usuario tocó "Hoy no gasté" **ese mismo día**. No se puede confirmar un día pasado, ni un día con gastos.
  - Hoy no se evalúa hasta que termina: la racha mostrada llega hasta ayer.
- **Protectores.** Máximo 2 por mes, se reinician cada mes y se usan **automáticamente** en orden de fecha. El día protegido cuenta como cumplido. Un protector solo se usa si hay racha que salvar (con racha 0 no se gasta). Ejemplo aprobado:
  - Presupuestos 50.00 / 51.42 / 55.38, gastos 30 / 60 / 0 y el día 3 sin confirmar.
  - Día 1 cumple (1). Día 2 se pasa: protector 1 (2). Día 3 sin registro: protector 2 (3). Un cuarto fallo ese mes deja la racha en 0.
- **Día en que no se abrió la app.** Si después recibe un gasto con fecha pasada, su presupuesto se calcula y se fija una sola vez, con los datos anteriores a ese día. No se calculan presupuestos de días sin movimientos: así abrir la app tras varios días no tarda.
- **Racha mensual.** Al abrir la app en un mes nuevo se cierran los meses pendientes (`month_closures`). El mes cumple si `ingresos_mes > 0` y `apartado_mes ≥ meta_mes`.
  - Ingreso fijo: se exige la meta completa del mes, no la proporcional a lo cobrado.
  - Un mes sin ingresos no cumple y corta la racha.
  - Si configuraste a mitad de mes, ese mes no se exige: la racha mensual empieza el primer mes completo.
  - Los aportes a metas no cuentan para la meta de ahorro del mes, para no contar dos veces.
- **Editar días pasados.**
  - Del mes en curso: la racha se recalcula completa desde el día 1 del mes, así los protectores se reasignan en orden.
  - De un mes cerrado: no cambia nada. El cierre es definitivo.
  - Se compara contra el presupuesto fijado de cada día, que no se recalcula porque es lo que el usuario vio.
  - Costo: 3 consultas por rango (gasto por día, presupuestos, confirmaciones), con índices.

### Metas (Fase 2)

- Un aporte es una fila de `savings_entries` con `goal_id`. Solo se puede aportar lo que se puede apartar (saldo − lo ya apartado).
- El dinero aportado deja de estar disponible desde el presupuesto de mañana, porque el de hoy ya está fijo.
- Retirar o eliminar la meta devuelve el dinero al disponible. Eliminar se puede deshacer.
- **Fecha estimada:** `hoy + (falta / ritmo)`, donde el ritmo es lo aportado (neto) en los últimos 90 días, dividido entre los días transcurridos desde el primer aporte, con un mínimo de 30 días. Ejemplo: S/ 100 hoy para una meta de S/ 1,000 da S/ 100 cada 30 días, así que faltan 270 días. Sin aportes, o con retiros que anulan el ritmo, no se muestra fecha.

---

## 4. Drivers: decisión, efecto y forma de medirlo

### Usabilidad

| Decisión | Efecto en el driver | Cómo medir |
|---|---|---|
| Botón "+" fijo en todas las pestañas, que abre Registrar con el teclado numérico propio ya activo | Toque 1 y monto inmediato | Contar toques en la prueba manual o en un flujo de Maestro |
| Valores por defecto: GASTO, hoy, la categoría y el método de pago usados la última vez, necesidad "Necesario" | Se puede guardar con 2 toques (+ y Guardar). Si cambia la categoría, son 3 | Cronometrar 10 registros: p95 < 10 s |
| Las categorías son chips grandes con icono (todas visibles, sin desplegables) | Elegir categoría toma 1 toque | Igual |
| Tokens de diseño: área táctil ≥ 48 dp, contraste AA, claro/oscuro según el sistema | Accesibilidad | Inspector de accesibilidad de Android; revisar los tokens |
| Estados con color + icono + texto. Errores de dominio con código y su mensaje en español | Se entienden sin depender del color | Revisión visual |
| Borrado lógico con aviso "Deshacer" de 5 s | Deshacer al eliminar | Prueba de caso de uso |

### Rendimiento

| Decisión | Efecto en el driver | Cómo medir |
|---|---|---|
| Inicio = 3 consultas indexadas (snapshot, gasto de hoy, saldo con `SUM`) en paralelo; sin fuentes externas; el splash se oculta al tener los datos | Inicio < 2 s | Build release: `adb shell am start -W -n <pkg>/.MainActivity` (TotalTime) y una marca propia "inicio→datos listos" en logcat |
| Las pestañas se cargan de forma diferida (lazy) y el resto de pantallas se importa al abrirlas | Menos JS al arrancar | Igual |
| `@shopify/flash-list` con paginación por *keyset* `(local_date, id) < (?, ?)` de 50 filas (no OFFSET) | Fluidez con 10 000 movimientos | Monitor de rendimiento de Android / Perf Monitor de RN: sin caídas por debajo de 55 fps al desplazar |
| Totales y agrupaciones con `SUM`/`GROUP BY` en SQL, nunca en JS | Igual | `EXPLAIN QUERY PLAN`: debe usar el índice (sin `SCAN movements`); prueba que mida tiempos con 10 000 filas |
| API asíncrona de expo-sqlite, transacciones para escrituras en lote | No bloquea la UI | Igual |
| React Compiler activo + zustand con selectores + Context DI estático | Sin renders innecesarios | React DevTools Profiler: registrar un gasto renderiza solo Inicio y la lista |
| Script `seed` (solo en desarrollo, desde Perfil → Desarrollador) que inserta 10 000 movimientos en una transacción | Permite reproducir el escenario | Medir los valores de arriba con esos datos |

---

## 5. Supuestos

1. Tarjeta de **crédito**: el gasto se cuenta el día de la compra. No se modela la deuda de la tarjeta.
2. **No hay recuperación de contraseña**, porque la app no tiene servidor. Se avisa al crear la cuenta. El respaldo JSON permite restaurar los datos en una cuenta nueva.
3. Usuario = nombre de usuario + contraseña (sin correo). Varias cuentas por dispositivo, con datos separados por `user_id`.
4. La base **no se cifra**. El login protege del acceso casual, no de un teléfono rooteado. SQLCipher, que expo-sqlite soporta, puede agregarse después.
5. Zona horaria: Perú es UTC−5 fijo y sin horario de verano desde 1994. La fecha local se calcula con un desfase constante, sin depender de `Intl` en Hermes, así que es determinista en las pruebas.
6. Formato de moneda `S/ 1,234.50` (es-PE). Fechas `dd/mm/aaaa`. Se implementa a mano y con pruebas.
7. "Dinero disponible hoy" (ingreso variable) **es** el saldo actual. En ese perfil no se vuelve a preguntar el saldo al cierre de la configuración.
8. Si un fijo se marca como "ya pagado este periodo" en la configuración, la ocurrencia queda `paid_outside_app`, sin movimiento, porque el saldo ya lo refleja.
9. Si se archiva una categoría con movimientos, estos se conservan. Para movimientos nuevos se sugiere "Otros".
10. Valores sugeridos y de dónde salen:
    - Colchón: 5 % del ingreso mensual (fijo) o 10 % del promedio de referencia (variable). Sin promedio: S/ 50.
    - Presupuesto por categoría: reparto del dinero libre (ingreso − fijos − ahorro): Comida 35 %, Transporte 15 %, Servicios 10 %, Salud 8 %, Educación 8 %, Ropa 7 %, Juegos 7 %, Otros 10 %.
    - Todos se pueden editar.
11. "No estoy seguro":
    - Ingreso: "¿En los últimos 3 meses recibiste casi el mismo monto en la misma fecha?"
    - Gastos: "¿Más de la mitad de lo que gastas son pagos que se repiten con el mismo monto?"
12. Recordatorios con `expo-notifications`, solo locales. En Android 13+ se pide permiso la primera vez que se crea un pago fijo, no al iniciar la app.
13. Si el sueldo (ingreso fijo) no se registra en la fecha de cobro, la ventana pasa al siguiente cobro y la app recuerda registrarlo, con el monto ya completado (1 toque).
14. Librerías:
    - expo-sqlite, expo-secure-store, expo-notifications, expo-print, expo-sharing, expo-file-system, expo-document-picker
    - @shopify/flash-list, zustand, zod (validación de formularios e importación JSON), date-fns
    - jest-expo para las pruebas

---

## 6. Plan por fases

- **Fase 1:**
  - Autenticación, tutorial, configuración (las 4 combinaciones, con avance guardado), Inicio (presupuesto, "?", semáforo, saldo).
  - Registrar/editar/eliminar con deshacer, Movimientos (FlashList paginada), categorías con presupuesto, pagos fijos con recordatorio, meta de ahorro sincronizada, historial por mes, Perfil.
  - Script `seed` y pruebas del dominio.
- **Fase 2:** rachas diaria y mensual, protectores, "Hoy no gasté", recálculo al editar, metas con aportes y fecha estimada, ayudas de esas funciones.
- **Fase 3:** "¿Me alcanza?", resumen semanal, consejos por reglas, PDF/CSV + compartir, respaldo e importación JSON validada.

Pruebas del dominio (jest):
- presupuesto diario (las 4 combinaciones, negativo, redondeo, arrastre, fijo pagado con exceso, ingreso recibido hoy)
- días a cubrir (fin de mes, 28/29 de febrero, cobro estimado, cambio de mes y de año)
- sincronización de la meta en % ↔ S/
- semáforo
- plan de configuración por combinación
- rachas y protectores (Fase 2)

---

## 7. Decisiones aprobadas

1. Contraseñas: **Argon2id** (RFC 9106), la primera recomendación de OWASP y más resistente que PBKDF2. Parámetros mínimos de OWASP: 19 MiB de memoria, 2 pasadas, paralelismo 1, salt aleatorio de 16 bytes y comparación en tiempo constante. Usa `react-native-quick-crypto` (nativo, fuera del hilo de JS), así que requiere un *development build*: no funciona en Expo Go. Los parámetros se guardan con cada hash para poder subirlos después.
2. Un ingreso recibido hoy se refleja desde mañana. La app muestra una nota al guardarlo.
3. Con ingreso fijo, los días a cubrir van hasta el próximo cobro. El usuario elige sus días de cobro: mensual (un día), quincenal (dos días, por ejemplo "15 y fin de mes" o "1 y 15") o semanal (un día de la semana). El día 31 significa "fin de mes".
4. Se aprueban los umbrales del semáforo.
5. Los protectores se usan automáticamente.
6. Los aportes a metas **no** cuentan para la meta de ahorro mensual.
7. Al editar un día pasado se recalcula la racha diaria contra el presupuesto guardado. Los meses cerrados no se modifican.
8. Se permite retirar dinero del ahorro o de una meta, con un `savings_entries` negativo.

### Refinamientos encontrados al implementar
- (Fase 2) Un protector solo se usa si hay racha que salvar: con racha 0 un día no cumplido no inicia una racha.

- **Ahorro con ingreso fijo:** se reserva de forma proporcional a lo cobrado en el mes. Reservar toda la meta el día 1, antes del sueldo, dejaría el presupuesto en 0.
  - Ingreso fijo: `ahorro_debido = min(meta, floor(meta × ingresos_mes / ingreso_mensual_esperado))`
  - Ingreso variable: `ahorro_debido = floor(ingresos_mes × %)`
  - En ambos casos: `ahorro_pendiente = max(0, ahorro_debido − apartado_mes)`
  - La racha mensual (ingreso fijo) se cumple si `apartado_mes ≥ meta`.
- **El día de cobro inicia el periodo nuevo:** el próximo cobro es el primer día de cobro **posterior** a hoy. Como el sueldo cuenta desde mañana, el presupuesto del día de cobro es bajo y la app pide registrar el sueldo.
- **Movimientos anteriores a la configuración:** el saldo solo suma los movimientos con fecha ≥ la del saldo inicial, porque ese saldo ya los incluye. Los anteriores aparecen en el historial.

## 8. Dudas resueltas (texto original)

1. **Hash de contraseñas y Expo Go.**
   - expo-crypto no tiene PBKDF2.
   - **Opción a:** PBKDF2 en JS puro (`@noble/hashes`). Funciona en Expo Go, pero con las 600 000 iteraciones que recomienda OWASP probablemente tarda varios segundos en un Android de gama media en Hermes (lo mediré). Habría que bajar las iteraciones.
   - **Opción b (recomendada):** `react-native-quick-crypto`, que es nativa y rápida. Requiere un *development build* (`expo-dev-client`) en lugar de Expo Go. Ese build hace falta de todos modos para medir el arranque en release.
2. **Ingreso a mitad del día.** ¿Confirmas que no cambia el presupuesto de hoy y solo se refleja desde mañana (invariante 2)?
3. **Días a cubrir con ingreso fijo.** ¿Hasta el próximo cobro (propuesta) o siempre hasta fin de mes?
4. **Umbrales del semáforo.** ¿Aceptas los de la sección 3 (80 %, 100 % y 20 % de Innecesario)?
5. **Protectores.** ¿Se usan automáticamente (propuesta) o el usuario decide usarlos?
6. **Aportes a metas.** ¿Cuentan para la meta de ahorro mensual y la racha mensual? Propongo que **no**: la meta mensual es el ahorro general y las metas con nombre se miden aparte.
7. **Editar días pasados.** ¿Aceptas recalcular las rachas diarias desde el día editado, comparando contra el presupuesto guardado de cada día, sin tocar meses cerrados?
8. **Uso del ahorro apartado.** ¿Se puede retirar dinero del ahorro o de una meta para que vuelva a estar disponible? Propongo que sí, con un movimiento negativo en `savings_entries`.

## 9. Fase 1: estado de la implementación

### Diferencias respecto al diseño original
- **El perfil se guarda como JSON** en `user_settings.profile_json`, en lugar de una columna por campo. Ninguna consulta filtra por esos campos, así que no hace falta normalizarlos.
- La tabla de vencimientos se llama `fixed_occurrences`.
- "Pagado fuera de la app" se representa como `paid_date` con `paid_movement_id = NULL`. Esos vencimientos no se reservan nunca, porque no tocan el saldo.
- Las rachas (`day_confirmations`, `month_closures`) y las metas (`goals`) llegan con la migración 002 (Fase 2). No se guarda una fila por día: el mes en curso se recalcula y los meses cerrados guardan solo su resultado.
- La regla de dependencias entre capas la verifica ESLint con `no-restricted-imports` (`eslint.config.js`).

### Cómo se verifica
| Qué | Dónde |
|---|---|
| Reglas del dominio: presupuesto (4 combinaciones, negativo, redondeo, arrastre), ventana de días, cobros mensual/quincenal/semanal, febrero y cambio de año, ahorro, semáforo, configuración (4 combinaciones y validación) | `src/app/shared/domain/__tests__`, `src/app/features/*/domain/__tests__` |
| Flujo completo con SQLite real (migraciones + SQL de los repositorios + casos de uso):<br>• presupuesto fijo durante el día<br>• pago fijo con exceso<br>• sueldo recibido hoy<br>• ahorro sin doble conteo<br>• arrastre de saldo<br>• deshacer<br>• paginación por keyset<br>• aislamiento por usuario<br>• uso de índices (`EXPLAIN QUERY PLAN`) | `src/app/main/__tests__/budget-flow.test.ts` (usa `node:sqlite`) |

### Recordatorios
- Al programar los recordatorios se crean primero los vencimientos de los próximos 45 días, así que existen desde que termina la configuración.
- Se reprograman al terminar o cambiar el perfil, al abrir la app y 1 s después de cualquier cambio de datos (pagar o saldar un vencimiento, crear o eliminar un pago fijo, eliminar o restaurar un gasto…). Lo hace la ruta raíz escuchando `dataVersion`, así las pantallas no tienen que acordarse.
- El permiso de notificaciones (Android 13+) se pide al cerrar la configuración solo si hay ingreso fijo o pagos fijos, y también al crear un pago fijo. El canal de Android se crea también en Android < 13.

## 10. Fase 2: estado de la implementación

- **Tablas nuevas (migración 002):** `goals`, `day_confirmations`, `month_closures`, y el índice `ix_sav_goal`.
- **Pantallas:**
  - Inicio: tarjeta de racha con los días del mes (color + ícono + texto), protectores que quedan, "Hoy no gasté" con deshacer, racha mensual y un "?" con las reglas.
  - Metas: nueva pestaña. Perfil pasa al ícono de la esquina de Inicio.
- **Pruebas:**
  - `features/streaks/domain/__tests__`: racha diaria, tope de protectores y reinicio mensual, cambio de mes, mes sin ingresos, recalcular tras editar un día pasado.
  - `features/goals/domain/__tests__`: validación, progreso y fecha estimada.
  - `main/__tests__/streaks-goals-flow.test.ts`: lo mismo de punta a punta contra SQLite, incluido el cierre de mes fijo y que las metas no cuentan dos veces.

## 11. Fase 3: estado de la implementación

### "¿Me alcanza?" (Inicio → botón debajo del presupuesto)
- Simula una compra hecha hoy. **No guarda nada**: ni un movimiento ni el presupuesto de mañana (se calcula como el aviso de "mañana" que ya existía, sin fijarlo).
- Veredicto (`budget/domain/affordability.ts`):
  - **Verde:** cabe en lo que te queda hoy.
  - **Ámbar:** no cabe hoy, pero mañana sigue habiendo presupuesto sin tocar lo reservado. Muestra el presupuesto de mañana antes y después.
  - **Rojo:** usaría dinero reservado (ahorro pendiente, pagos fijos, colchón) o cuesta más que todo lo disponible.
  - **Rojo, "mañana ya está en 0":** si sin la compra mañana ya no hay presupuesto (víspera del cobro), el texto no culpa a la compra. Lo que cabe en lo que queda hoy sigue en verde.
- Ejemplo: libre S/ 1,610 para 13 días. S/ 1,500 da ámbar (mañana baja de S/ 123.84 a S/ 8.46); S/ 1,700 da rojo.
- Desde el resultado, "Registrar este gasto" abre Registrar con el monto ya escrito.

### Resumen semanal y consejos (pestaña Resumen)
- La semana va de lunes a hoy y se compara con **los mismos días** de la semana pasada (un miércoles compara lun–mié con lun–mié). Comparar una semana a medias con una completa engaña.
- Se compara el **gasto del día a día**: los gastos que pagan un pago fijo (alquiler, luz) se muestran aparte y no cuentan para "sube"/"baja", porque caen en una semana y no en la otra. En el ritmo de una categoría, el pago fijo ya pagado se suma tal cual y solo se proyecta el resto.
- Consejos (`insights/domain/advice.ts`): máximo 3, en este orden fijo, y cada uno cita las cifras del usuario. Sin datos, ninguno.
  1. **Ritmo de una categoría:** a partir del día 7 del mes, si al ritmo actual una categoría con presupuesto lo superará por S/ 20 o más (y aún no lo superó: eso ya lo muestra su semáforo).
  2. **La semana sube:** al menos S/ 20 y 25 % más que la semana pasada a la misma altura; cita la categoría que más subió.
  3. **Innecesario de la semana:** al menos S/ 20 y 20 % del gasto de la semana.
  4. **La semana baja:** al menos S/ 20 menos que la semana pasada.
- Los totales salen de `totalsBetween(desde, hasta)`, que reemplaza a `monthTotals` en el repositorio (el caso de uso `monthTotals` sigue igual) y usa los índices parciales.

### Exportar (Resumen → mes elegido)
- **PDF:** reporte del mes (totales, gasto por categoría con presupuesto, movimientos). Se arma como HTML y `expo-print` lo convierte. Todo texto del usuario se escapa.
- **CSV:** una fila por movimiento. BOM UTF-8 (para que Excel muestre ñ y tildes), fechas dd/mm/aaaa, montos `1234.50` sin separador de miles, textos entre comillas y celdas que empiezan con `= + - @` neutralizadas para que no se ejecuten como fórmula. Separador: coma.
- Ambos se escriben en la caché con un nombre claro (`dailywise-2026-12.pdf`) y se abre la hoja de compartir. Cerrar la hoja no es un error.
- Los movimientos se leen por páginas de 500 con el mismo keyset de la lista.

### Respaldo e importación JSON (Perfil → Respaldo)
- **Contenido:** perfil, categorías (también archivadas), pagos fijos (también inactivos), vencimientos, movimientos, metas (también eliminadas, porque sus aportes las referencian), ahorro, presupuestos fijados por día, confirmaciones "Hoy no gasté", meses cerrados y ayudas vistas.
- **Nunca incluye:** contraseña, sal, sesión, ni una configuración a medias. Los movimientos eliminados pendientes de deshacer tampoco; un pago fijo pagado con uno de ellos se respalda como pendiente.
- **Validación antes de tocar nada** (`backup/domain/backup-format.ts`, zod estricto):
  - tamaño máximo 20 MB, leído del selector antes de abrir el archivo;
  - formato y versión conocidos, y una base que no sea más nueva que la app;
  - montos enteros en céntimos dentro del tope, fechas reales, textos con los mismos límites que la app, enums y campos desconocidos;
  - el perfil completo (tipo de ingreso coherente, días de cobro según la frecuencia, ahorro ≤ 100 %);
  - referencias entre tablas: categoría, vencimiento, pago fijo, meta, y movimiento que pagó un vencimiento. Sin ids, fechas ni nombres de categoría repetidos.
- **Importar reemplaza** todos los datos del usuario en una sola transacción. Se confirma antes en palabras simples y se ofrece guardar primero un respaldo de lo actual.
- Los ids del archivo son internos: al importar se crean ids nuevos (los ids son globales entre usuarios del mismo celular).
- Si falla cualquier validación: mensaje "Ese archivo no es un respaldo válido…" con el detalle, y no cambia nada.
- **Al guardar** también se valida con el mismo esquema: un respaldo que no se podría restaurar no se entrega (mensaje distinto, porque no se importó nada).

### Pruebas
- `budget/domain/__tests__/affordability.test.ts`: los tres colores y los bordes (justo en 0, ya pasado hoy, más que lo disponible).
- `insights/domain/__tests__`: semanas (lunes, cruce de año) y cada regla de consejo, con sus mínimos y el tope de 3.
- `backup/presentation/__tests__/reports.test.ts`: CSV (BOM, formato, comillas, fórmulas) y escape del HTML del PDF.
- `main/__tests__/backup-flow.test.ts`: ida y vuelta a otro usuario (mismos datos, presupuesto, rachas y metas), los 4 tipos de perfil (quincenal, semanal, cambiado a variable, variable con promedio), importar dos veces no duplica, y 14 archivos dañados que se rechazan sin cambiar nada.
- `main/__tests__/budget-flow.test.ts`: "¿Me alcanza?" no escribe en la base, y la consulta de totales por rango usa índices.
