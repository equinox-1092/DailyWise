# DailyWise

Control de finanzas personales para Perú (S/, dd/mm/aaaa, America/Lima). Funciona 100 % offline: los datos se guardan en SQLite en el celular. Prioridad Android.

Diseño, fórmulas y decisiones: [`docs/arquitectura.md`](docs/arquitectura.md).

## Requisitos

- Node 22.5 o superior (las pruebas usan `node:sqlite`) y pnpm.
- Android SDK + JDK 17, y un celular con depuración USB o un emulador.
- **No funciona en Expo Go.** El hash de contraseñas (Argon2id) usa un módulo nativo, así que hace falta un *development build*.

## Ejecutar

```bash
pnpm install
pnpm android            # compila e instala el development build y abre Metro
```

Build de producción en el dispositivo (para medir rendimiento):

```bash
pnpm android:release    # expo run:android --variant release
```

## Probar

```bash
pnpm test               # dominio + flujo completo contra SQLite real
pnpm typecheck          # TypeScript estricto
pnpm lint               # ESLint, incluida la regla de dependencias entre capas
```

## Medir los requisitos (usabilidad y rendimiento)

1. **Inicio en menos de 2 s** (build release, Android de gama media):
   - `adb shell am force-stop com.dailywise.app`
   - `adb shell am start -W -n com.dailywise.app/.MainActivity` → anota `TotalTime`.
   - `adb logcat -s ReactNativeJS | grep "\[perf\]"` → muestra `inicio usable: N ms` desde el arranque de JS hasta que Inicio tiene datos.
   - Repite 5 veces y usa la mediana.
2. **10 000 movimientos:**
   - Abre Perfil (ícono arriba a la derecha en Inicio) y **mantén presionado** el texto de la versión.
   - Toca "Generar 10 000 movimientos". Se crean con fechas anteriores a tu saldo inicial, así que no cambian tu saldo.
   - Repite la medición del paso 1 y recorre Movimientos y Resumen en meses anteriores con el Perf Monitor (menú de desarrollo). Objetivo: más de 55 fps al desplazar.
3. **Registrar un gasto en 3 toques y menos de 10 s:**
   - Cuenta los toques: + → monto → (categoría si no es la de siempre) → Guardar.
   - Cronometra 10 registros. Objetivo: p95 menor a 10 s.
4. **Respaldo con 10 000 movimientos** (después del paso 2):
   - Perfil → Respaldo → "Guardar respaldo": cronometra hasta que aparece la hoja de compartir y anota el tamaño del archivo.
   - Crea otra cuenta, configúrala y en Perfil → "Restaurar un respaldo" elige ese archivo: cronometra la importación.

## Probar a mano lo que las pruebas no cubren

- **¿Me alcanza?:** Inicio → "¿Me alcanza?". Prueba un monto menor a lo que te queda hoy (verde), uno mayor (ámbar, con el presupuesto de mañana antes y después) y uno enorme (rojo). Verifica en Movimientos que no se registró nada.
- **Exportar:** Resumen → elige un mes con datos → PDF y CSV. Abre el CSV en Excel o Google Sheets del celular y confirma que las tildes, la ñ y los montos se leen bien.
- **Respaldo:** guarda un respaldo, cambia algo, restaura el respaldo y confirma que todo volvió. Prueba también con un archivo que no sea un respaldo: debe decir que no es válido y no cambiar nada.
