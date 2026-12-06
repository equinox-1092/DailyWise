/**
 * Marca de rendimiento: tiempo desde que arranca el JS hasta que Inicio muestra datos.
 * Se imprime también en builds de producción (logcat, etiqueta ReactNativeJS).
 * Medición completa: `adb shell am start -W` (TotalTime) + esta marca.
 */
let jsStart = 0;
let reported = false;

export const markJsStart = () => {
  jsStart = Date.now();
};

export const reportHomeReady = () => {
  if (reported || jsStart === 0) return;
  reported = true;
  console.info(`[perf] inicio usable: ${Date.now() - jsStart} ms desde el arranque de JS`);
};
