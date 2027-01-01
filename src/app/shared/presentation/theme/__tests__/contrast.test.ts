import { dark, light, type Palette } from '../palette';

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

type Pair = [keyof Palette, keyof Palette];
const TEXT: Pair[] = [
  ['text', 'bg'], ['text', 'surface'], ['text', 'surfaceAlt'],
  ['textMuted', 'bg'], ['textMuted', 'surface'], ['textMuted', 'surfaceAlt'], ['primary', 'surfaceAlt'],
  ['primary', 'bg'], ['primary', 'surface'], ['onPrimary', 'primary'], ['onPrimarySoft', 'primarySoft'], ['tabActive', 'primarySoft'],
  ['text', 'sheet'], ['textMuted', 'sheet'], ['primary', 'sheet'], ['bad', 'sheet'],
  ['onAccent', 'accent'], ['onAccentSoft', 'accentSoft'], ['good', 'surface'], ['onGood', 'good'], ['onGoodSoft', 'goodSoft'],
  ['warn', 'surface'], ['onWarnSoft', 'warnSoft'], ['bad', 'bg'], ['bad', 'surface'], ['onBad', 'bad'],
  ['onBadSoft', 'badSoft'], ['bad', 'badSoft'], ['warn', 'sheet'], ['good', 'sheet'], ['text', 'primarySoft'],
  ['onScene', 'scene'], ['sceneMuted', 'scene'], ['sceneLight', 'scene'], ['scene', 'onScene'],
  ['onSceneLight', 'sceneLight'], ['sceneBad', 'scene'], ['onBanner', 'banner'], ['bannerMuted', 'banner'], ['onBanner', 'bannerButton'],
];
/** Contornos de controles e iconos: 3:1. */
const GRAPHIC: Pair[] = [['borderStrong', 'surface'], ['borderStrong', 'bg'], ['borderStrong', 'sheet'], ['primary', 'surfaceAlt']];

describe.each([['claro', light], ['oscuro', dark]] as const)('contraste en modo %s', (_name, p) => {
  it.each(TEXT)('%s sobre %s llega a 4.5:1', (fg, bg) => expect(ratio(p[fg], p[bg])).toBeGreaterThanOrEqual(4.5));
  it.each(GRAPHIC)('%s sobre %s llega a 3:1', (fg, bg) => expect(ratio(p[fg], p[bg])).toBeGreaterThanOrEqual(3));
});
