import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setLang, t } from '..';
import { en } from '../en';

const SRC = join(__dirname, '../../..');
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'i18n' ? [] : sources(path);
    return /\.tsx?$/.test(e.name) ? [path] : [];
  });

/** Textos literales dentro de t(...) y msg(...). */
const CALL = /\b(?:t|msg)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const keys = new Set(
  sources(SRC).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(CALL)].map((m) => (m[1] ?? m[2]).replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c)))),
);
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => setLang('es'));

it('todo texto de la interfaz tiene traducción', () => {
  expect([...keys].filter((k) => !(k in en))).toEqual([]);
});

it('no quedan traducciones sin uso', () => {
  expect(Object.keys(en).filter((k) => !keys.has(k))).toEqual([]);
});

it('las traducciones conservan las variables', () => {
  expect(Object.entries(en).filter(([k, v]) => vars(k).join() !== vars(v).join())).toEqual([]);
});

it('reemplaza variables y vuelve al español si falta la traducción', () => {
  expect(t('Hola {n}', { n: 3 })).toBe('Hola 3');
  setLang('en');
  expect(t('texto sin traducir')).toBe('texto sin traducir');
});
