/**
 * Cola para lo que nadie está esperando (widget, recordatorios, limpieza, pantallas tapadas): de una en una y solo cuando
 * la app está libre, para no quitarle tiempo a lo que se ve. `whenIdle` avisa cuándo.
 */
export const makeBackgroundQueue = (whenIdle: (run: () => void) => void) => {
  const waiting = new Map<unknown, () => Promise<unknown>>();
  let busy = false;

  const next = () => {
    busy = waiting.size > 0;
    if (!busy) return;
    whenIdle(async () => {
      for (const [key, task] of waiting) {
        waiting.delete(key);
        // Si falla, se intenta otra vez cuando se vuelva a pedir.
        await task().catch(() => undefined);
        break;
      }
      next();
    });
  };

  /** Pedir otra vez la misma `key` antes de que empiece reemplaza a la anterior. Devuelve cómo cancelarla. */
  return (key: unknown, task: () => Promise<unknown>): (() => void) => {
    waiting.delete(key);
    waiting.set(key, task);
    if (!busy) next();
    return () => {
      if (waiting.get(key) === task) waiting.delete(key);
    };
  };
};
