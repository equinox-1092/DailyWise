import { en } from './en';

export type Lang = 'es' | 'en';

let current: Lang = 'es';
export const setLang = (lang: Lang) => {
  current = lang;
};
export const getLang = (): Lang => current;

/**
 * El español es el texto fuente y la clave: `t('Te quedan {n}', { n })`.
 * No es reactivo a propósito: al cambiar el idioma, la raíz vuelve a montar las pantallas (routes/_layout).
 */
export const t = (text: string, vars?: Record<string, string | number>): string => {
  const out = current === 'en' ? (en[text] ?? text) : text;
  return vars ? out.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all)) : out;
};

/** Marca un texto guardado en una constante para que la prueba exija su traducción. Se traduce con t() al mostrarlo. */
export const msg = <S extends string>(text: S): S => text;
