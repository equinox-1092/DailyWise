import { type DbFiles, ENCRYPTED, type KeyStore, openSafely, PLAIN } from '../encrypted-file';

type Disk = Map<string, { data: string; key: string | null }>;
type Open = { name: string };
type Step = 'exportTo' | 'openEncrypted' | 'fingerprint' | 'setReady' | 'createKey';

/** Teléfono de mentira: `breaks` hace fallar un paso, como si la app se cerrara ahí. */
const phone = (disk: Disk, vault: { key: string | null; ready: boolean }) => {
  const state = { breaks: null as Step | null, supported: true };
  const step = (name: Step) => {
    if (state.breaks === name) throw new Error(name);
  };
  const files: DbFiles<Open> = {
    supported: async () => state.supported,
    exists: (name) => disk.has(name),
    openPlain: async (name) => {
      if (!disk.has(name)) disk.set(name, { data: '', key: null });
      return { name };
    },
    openEncrypted: async (name, key) => {
      step('openEncrypted');
      if (disk.get(name)?.key !== key) throw new Error('clave');
      return { name };
    },
    close: async () => undefined,
    exportTo: async (db, name, key) => {
      disk.set(name, { data: 'a medias', key });
      step('exportTo');
      disk.set(name, { data: disk.get(db.name)!.data, key });
    },
    fingerprint: async (db) => {
      step('fingerprint');
      return disk.get(db.name)!.data;
    },
    remove: async (name) => void disk.delete(name),
  };
  const keys: KeyStore = {
    loadKey: async () => vault.key,
    createKey: async () => {
      step('createKey');
      return (vault.key = 'k1');
    },
    isReady: async () => vault.ready,
    setReady: async (ready) => {
      step('setReady');
      vault.ready = ready;
    },
  };
  return { state, start: () => openSafely(files, keys), disk, vault };
};
const used = () => phone(new Map([[PLAIN, { data: 'mis gastos', key: null }]]), { key: null, ready: false });
const dataOf = (p: ReturnType<typeof phone>, db: Open) => p.disk.get(db.name)?.data;

it('pasa los datos al archivo cifrado y borra el original recién en el siguiente arranque', async () => {
  const p = used();
  const first = await p.start();
  expect([first.name, dataOf(p, first)]).toEqual([ENCRYPTED, 'mis gastos']);
  expect(p.disk.has(PLAIN)).toBe(true);
  const second = await p.start();
  expect([second.name, dataOf(p, second)]).toEqual([ENCRYPTED, 'mis gastos']);
  expect(p.disk.has(PLAIN)).toBe(false);
});

it.each<Step>(['createKey', 'exportTo', 'openEncrypted', 'fingerprint', 'setReady'])('si falla en "%s" sigue con los datos de siempre, y la próxima vez lo logra', async (step) => {
  const p = used();
  p.state.breaks = step;
  const db = await p.start();
  expect([db.name, dataOf(p, db)]).toEqual([PLAIN, 'mis gastos']);
  p.state.breaks = null;
  const next = await p.start();
  expect([next.name, dataOf(p, next)]).toEqual([ENCRYPTED, 'mis gastos']);
});

it('un fallo pasajero al abrir la copia no vuelve al original: perdería lo anotado después', async () => {
  const p = used();
  const db = await p.start();
  p.disk.set(db.name, { data: 'mis gastos y uno más', key: 'k1' });
  p.state.breaks = 'openEncrypted';
  await expect(p.start()).rejects.toThrow();
  p.state.breaks = null;
  expect(dataOf(p, await p.start())).toBe('mis gastos y uno más');
});

it('si se perdió la clave y el original sigue ahí, vuelve al original', async () => {
  const p = used();
  await p.start();
  p.vault.key = null;
  const db = await p.start();
  expect(dataOf(p, db)).toBe('mis gastos');
});

it('con la clave perdida y sin original, avisa y no borra ni crea nada encima', async () => {
  const p = used();
  await p.start();
  await p.start();
  p.vault.key = null;
  await expect(p.start()).rejects.toThrow();
  p.vault.ready = false;
  await expect(p.start()).rejects.toThrow();
  expect(p.disk.get(ENCRYPTED)?.data).toBe('mis gastos');
  expect(p.disk.has(PLAIN)).toBe(false);
});

it('si solo se perdió la señal, abre la cifrada', async () => {
  const p = used();
  await p.start();
  await p.start();
  p.vault.ready = false;
  expect(dataOf(p, await p.start())).toBe('mis gastos');
});

it('sin cifrado en la compilación, usa el archivo de siempre; una app nueva nace cifrada', async () => {
  const old = used();
  old.state.supported = false;
  expect((await old.start()).name).toBe(PLAIN);
  const fresh = phone(new Map(), { key: null, ready: false });
  expect((await fresh.start()).name).toBe(ENCRYPTED);
});
