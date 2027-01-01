import { forgetUser, setPrefs, usePrefs } from '../prefs';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));

it('al borrar una cuenta se olvida lo suyo, y solo lo suyo: la siguiente puede recibir su número', () => {
  setPrefs({ lastBackup: { 1: 10, 2: 20 }, readNotices: { 1: ['pago-1'], 2: ['pago-2'] }, streakSeen: { 1: 5, 2: 6 }, medalSeen: { 1: '2026-11', 2: '2026-12' }, photo: { 1: 'a.webp', 2: 'b.webp' }, mainGoal: { 1: 7, 2: 9 } });
  forgetUser(1);
  expect(usePrefs.getState()).toMatchObject({ lastBackup: { 2: 20 }, readNotices: { 2: ['pago-2'] }, streakSeen: { 2: 6 }, medalSeen: { 2: '2026-12' }, photo: { 2: 'b.webp' }, mainGoal: { 2: 9 } });
  expect(usePrefs.getState().readNotices[1]).toBeUndefined();
  expect(usePrefs.getState().streakSeen[1]).toBeUndefined();
  expect(usePrefs.getState().medalSeen[1]).toBeUndefined();
  expect(usePrefs.getState().photo[1]).toBeUndefined();
  expect(usePrefs.getState().mainGoal[1]).toBeUndefined();
});
