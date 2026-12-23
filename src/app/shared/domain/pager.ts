export interface Page<T, C> {
  items: T[];
  nextCursor: C | null;
}

/**
 * Páginas de una sola consulta. Al cambiar de filtro se cierra y se crea otro: lo que llegue tarde ya no cuenta.
 * Si una página falla, `next()` la vuelve a pedir desde el mismo punto.
 */
export const makePager = <T, C>(
  load: (after: C | null) => Promise<Page<T, C>>,
  on: { page: (items: T[], first: boolean) => void; fail: () => void },
) => {
  let cursor: C | null = null;
  let started = false;
  let busy = false;
  let closed = false;
  return {
    async next(): Promise<void> {
      if (busy || closed || (started && cursor === null)) return;
      busy = true;
      try {
        const page = await load(cursor);
        if (closed) return;
        const first = !started;
        started = true;
        cursor = page.nextCursor;
        on.page(page.items, first);
      } catch {
        if (!closed) on.fail();
      } finally {
        busy = false;
      }
    },
    close: () => {
      closed = true;
    },
  };
};

export type Pager = ReturnType<typeof makePager>;
