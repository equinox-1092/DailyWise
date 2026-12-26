import { useIsFocused } from 'expo-router';
import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState } from 'react';
import type { Container } from '@/app/main/container';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { useAppStore } from './app-store';
import { background } from './background';

const ContainerContext = createContext<Container | null>(null);

/** El valor nunca cambia tras crearse: no provoca renders. */
export const ContainerProvider = ({ value, children }: { value: Container; children: ReactNode }) => (
  <ContainerContext value={value}>{children}</ContainerContext>
);

export const useContainer = (): Container => {
  const c = use(ContainerContext);
  if (!c) throw new Error('ContainerProvider ausente');
  return c;
};

/**
 * Fecha de hoy para dibujar. El compilador de React recordaría `budget.today()` mientras la pantalla siga abierta;
 * así se vuelve a leer en cada dibujo y al volver a la app (invalidate).
 */
export const useToday = (): LocalDate => {
  const { budget } = useContainer();
  return useAppStore(() => budget.today());
};

/**
 * Cómo empezar una carga según se vea o no la pantalla. Un cambio recarga todas las pestañas abiertas: la que se ve, ya; las
 * tapadas esperan en la cola, o a que se vuelva a ellas. Devuelve cómo cancelarla.
 */
export const useLoadWhenSeen = () => {
  const focused = useIsFocused();
  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (focused) waiting.current?.();
  }, [focused]);
  return (work: () => Promise<unknown>): (() => void) => {
    const start = () => {
      waiting.current = null;
      return work();
    };
    if (focused) {
      void start();
      return () => undefined;
    }
    const cancel = background(start, start);
    waiting.current = () => {
      cancel();
      void start();
    };
    return () => {
      cancel();
      waiting.current = null;
    };
  };
};

interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  reload: () => void;
}

/**
 * Carga asíncrona simple. Vuelve a cargar cuando cambian `deps` o tras cualquier escritura
 * (dataVersion). Ignora respuestas que llegan tarde. Con la pantalla tapada espera: ver useLoadWhenSeen.
 */
export const useAsync = <T,>(load: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> => {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [tick, setTick] = useState(0);
  const loadWhenSeen = useLoadWhenSeen();
  // Mientras recarga se siguen mostrando los datos anteriores (sin parpadeo).
  const [state, setState] = useState<{ data: T | undefined; error: unknown }>({ data: undefined, error: null });

  useEffect(() => {
    let alive = true;
    const cancel = loadWhenSeen(() =>
      load().then(
        (data) => alive && setState({ data, error: null }),
        (error: unknown) => alive && setState((s) => ({ ...s, error })),
      ),
    );
    return () => {
      alive = false;
      cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, dataVersion, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
};
