/** Los respaldos y reportes no se quedan en la caché, y el archivo elegido se borra tras leerlo. */
import { expoFileSharer, purgeTempFiles } from '../expo-file-sharer';

type Entry = { content: string; lastModified: number };
const mockFiles = new Map<string, Entry>();
let mockAsset = { uri: '', size: 0 };

jest.mock('expo-file-system', () => {
  const ROOT = 'file:///cache';
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get name() {
      return this.uri.split('/').at(-1);
    }
    get lastModified() {
      return mockFiles.get(this.uri)?.lastModified ?? null;
    }
    get size() {
      return mockFiles.get(this.uri)?.content.length ?? 0;
    }
    create() {
      mockFiles.set(this.uri, { content: '', lastModified: Date.now() });
    }
    async write(content: string) {
      mockFiles.set(this.uri, { content, lastModified: Date.now() });
    }
    async text() {
      return mockFiles.get(this.uri)!.content;
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  }
  class Directory {
    uri: string;
    // Sin `readonly` en el parámetro: Babel lo toma por una variable de fuera del mock y no corre el archivo.
    constructor(uri: string) {
      this.uri = uri;
    }
    get name() {
      return this.uri.split('/').at(-1);
    }
    delete() {
      for (const uri of [...mockFiles.keys()]) if (uri.startsWith(`${this.uri}/`)) mockFiles.delete(uri);
    }
    list() {
      const names = new Set([...mockFiles.keys()].map((uri) => uri.slice(this.uri.length + 1)));
      const dirs = new Set([...names].filter((n) => n.includes('/')).map((n) => n.split('/')[0]));
      return [...[...dirs].map((n) => new Directory(`${this.uri}/${n}`)), ...[...names].filter((n) => !n.includes('/')).map((n) => new File(`${this.uri}/${n}`))];
    }
  }
  return { File, Directory, Paths: { cache: new Directory(ROOT) } };
});
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async () => undefined }));
jest.mock('expo-print', () => ({}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: async () => ({ canceled: false, assets: [mockAsset] }) }));

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const put = (path: string, content = 'x', age = 0) => mockFiles.set(`file:///cache/${path}`, { content, lastModified: Date.now() - age });
const paths = () => [...mockFiles.keys()].map((uri) => uri.replace('file:///cache/', '')).sort();

beforeEach(() => mockFiles.clear());

it('borra exportaciones viejas y copias sueltas; conserva la recién compartida y lo ajeno', () => {
  put('dailywise-respaldo-2026-12-01.json', 'x', 2 * HOUR);
  put('dailywise-2026-12.csv', 'x', 5 * MINUTE);
  put('otra-biblioteca.tmp', 'x', 48 * HOUR);
  put('DocumentPicker/a.json');
  put('Print/b.pdf');
  purgeTempFiles();
  expect(paths()).toEqual(['dailywise-2026-12.csv', 'otra-biblioteca.tmp']);
});

it('compartir limpia lo anterior, deja tiempo a la otra app para leerlo y después lo borra solo', async () => {
  jest.useFakeTimers();
  try {
    put('dailywise-2026-11.csv', 'x', 2 * HOUR);
    await expoFileSharer().shareText('dailywise-2026-12.csv', 'text/csv', 'datos');
    jest.advanceTimersByTime(9 * MINUTE);
    expect(paths()).toEqual(['dailywise-2026-12.csv']);
    jest.advanceTimersByTime(2 * MINUTE);
    expect(paths()).toEqual([]);
  } finally {
    jest.useRealTimers();
  }
});

it('el archivo elegido se lee y su copia se borra', async () => {
  put('DocumentPicker/a.json', '{}');
  mockAsset = { uri: 'file:///cache/DocumentPicker/a.json', size: 2 };
  await expect(expoFileSharer().pickText(10)).resolves.toBe('{}');
  expect(paths()).toEqual([]);
});

it('un tamaño declarado falso no salta el tope, y la copia se borra igual', async () => {
  put('DocumentPicker/a.json', 'x'.repeat(11));
  mockAsset = { uri: 'file:///cache/DocumentPicker/a.json', size: 1 };
  await expect(expoFileSharer().pickText(10)).rejects.toMatchObject({ code: 'ARCHIVO_MUY_GRANDE' });
  expect(paths()).toEqual([]);
});
