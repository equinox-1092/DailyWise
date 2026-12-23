import { makePager } from '../pager';

const setup = (load: (after: number | null) => Promise<{ items: string[]; nextCursor: number | null }>) => {
  const pages: [string[], boolean][] = [];
  const fail = jest.fn();
  return { pages, fail, pager: makePager(load, { page: (items, first) => void pages.push([items, first]), fail }) };
};

describe('paginador', () => {
  it('si una página falla, se puede volver a pedir desde el mismo punto', async () => {
    let broken = true;
    const { pager, pages, fail } = setup(async (after) => {
      if (after === null) return { items: ['a'], nextCursor: 1 };
      if (broken) throw new Error('disco');
      return { items: ['b'], nextCursor: null };
    });
    await pager.next();
    await pager.next();
    expect(fail).toHaveBeenCalledTimes(1);
    broken = false;
    await pager.next();
    await pager.next(); // ya no hay más
    expect(pages).toEqual([[['a'], true], [['b'], false]]);
  });

  it('no pide dos veces a la vez, y cerrado ignora lo que llega tarde', async () => {
    let finish = () => {};
    const load = jest.fn(() => new Promise<{ items: string[]; nextCursor: null }>((ok) => (finish = () => ok({ items: ['viejo'], nextCursor: null }))));
    const { pager, pages } = setup(load);
    const first = pager.next();
    await pager.next();
    expect(load).toHaveBeenCalledTimes(1);
    pager.close();
    finish();
    await first;
    expect(pages).toEqual([]);
  });
});
