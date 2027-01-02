// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

/**
 * Clean Architecture por contexto (src/app/features/<contexto>/<capa>):
 * - cada capa solo importa hacia adentro (domain ← application ← data / presentation);
 * - un contexto solo importa los contextos de su fila en FEATURE_DEPS (grafo sin ciclos);
 * - shared no conoce ningún contexto; main y routes (lo más externo) pueden importar todo.
 */
const FEATURE_DEPS = {
  auth: [],
  accounts: [],
  categories: [],
  'fixed-payments': ['categories'],
  cards: ['accounts'],
  debts: ['accounts'],
  movements: ['accounts', 'categories', 'fixed-payments', 'cards'],
  detections: ['movements', 'categories'],
  scan: ['movements', 'categories', 'detections'],
  budget: ['accounts', 'movements', 'fixed-payments'],
  onboarding: ['budget', 'categories', 'fixed-payments'],
  streaks: ['budget'],
  goals: ['budget'],
  insights: ['movements', 'categories'],
  backup: ['accounts', 'budget', 'categories', 'fixed-payments', 'movements', 'goals', 'streaks', 'cards', 'debts'],
  dashboard: ['accounts', 'auth', 'budget', 'categories', 'fixed-payments', 'movements', 'onboarding', 'streaks', 'goals', 'insights', 'backup', 'detections', 'cards', 'debts'],
};

const FRAMEWORKS = ['react', 'react-native', 'expo-*', '@expo/*', 'expo-router', 'react-native-*', '@shopify/*', 'zustand'];
const featureLayer = (layer) => [`@/app/features/*/${layer}/**`, `../${layer}/**`, `../../${layer}/**`];

/** Qué no puede importar cada capa (además de los contextos no permitidos). */
const LAYER_FORBIDDEN = {
  domain: {
    groups: [...featureLayer('application'), ...featureLayer('data'), ...featureLayer('presentation'),
      '@/app/main/**', '@/app/routes/**', '@/app/shared/data/**', '@/app/shared/presentation/**', ...FRAMEWORKS],
    message: 'domain es TypeScript puro: no importa otras capas ni frameworks.',
  },
  application: {
    groups: [...featureLayer('data'), ...featureLayer('presentation'),
      '@/app/main/**', '@/app/routes/**', '@/app/shared/data/**', '@/app/shared/presentation/**', ...FRAMEWORKS],
    message: 'application solo depende de domain y de sus puertos.',
  },
  data: {
    groups: [...featureLayer('presentation'), '@/app/main/**', '@/app/routes/**', '@/app/shared/presentation/**'],
    message: 'data implementa puertos; no conoce la UI.',
  },
  presentation: {
    groups: [...featureLayer('data'), '@/app/shared/data/**', '@/app/routes/**'],
    message: 'presentation usa casos de uso (vía el contenedor), nunca data directamente.',
  },
};

const restrict = (files, patterns) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns }] },
});

const featureRules = Object.entries(FEATURE_DEPS).flatMap(([feature, allowed]) => {
  const others = Object.keys(FEATURE_DEPS).filter((f) => f !== feature && !allowed.includes(f));
  const contextRule = others.length
    ? [{ group: others.map((f) => `@/app/features/${f}/**`), message: `${feature} no puede depender de estos contextos (ver FEATURE_DEPS).` }]
    : [];
  return Object.entries(LAYER_FORBIDDEN).map(([layer, { groups, message }]) =>
    restrict([`src/app/features/${feature}/${layer}/**`], [{ group: groups, message }, ...contextRule]),
  );
});

const SHARED_RULE = { group: ['@/app/features/**', '@/app/main/**', '@/app/routes/**'], message: 'shared no conoce contextos ni la app.' };

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'android/*', 'ios/*'] },
  ...featureRules,
  restrict(['src/app/shared/**'], [SHARED_RULE]),
  restrict(['src/app/shared/domain/**'], [
    SHARED_RULE,
    { group: ['@/app/shared/application/**', '@/app/shared/data/**', '@/app/shared/presentation/**', ...FRAMEWORKS], message: 'domain es TypeScript puro.' },
  ]),
  restrict(['src/app/shared/application/**'], [
    SHARED_RULE,
    { group: ['@/app/shared/data/**', '@/app/shared/presentation/**', ...FRAMEWORKS], message: 'application solo depende de domain.' },
  ]),
]);
