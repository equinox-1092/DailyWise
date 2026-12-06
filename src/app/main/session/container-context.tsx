import { createContext, type ReactNode, use, useCallback, useEffect, useState } from 'react';
import type { Container } from '@/app/main/container';
import { useAppStore } from './app-store';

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

interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  reload: () => void;
}

/**
 * Carga asíncrona simple. Vuelve a cargar cuando cambian `deps` o tras cualquier escritura
 * (dataVersion). Ignora respuestas que llegan tarde.
 */
export const useAsync = <T,>(load: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> => {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [tick, setTick] = useState(0);
  // Mientras recarga se siguen mostrando los datos anteriores (sin parpadeo).
  const [state, setState] = useState<{ data: T | undefined; error: unknown }>({ data: undefined, error: null });

  useEffect(() => {
    let alive = true;
    load().then(
      (data) => alive && setState({ data, error: null }),
      (error: unknown) => alive && setState((s) => ({ ...s, error })),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, dataVersion, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
};
