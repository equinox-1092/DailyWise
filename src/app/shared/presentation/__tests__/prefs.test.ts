import { forgetUser, setPrefs, usePrefs } from '../prefs';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));

it('al borrar una cuenta se olvida lo suyo, y solo lo suyo: la siguiente puede recibir su número', () => {
  setPrefs({ lastBackup: { 1: 10, 2: 20 }, readNotices: { 1: ['pago-1'], 2: ['pago-2'] }, streakSeen: { 1: 5, 2: 6 }, photo: { 1: 'a.webp', 2: 'b.webp' } });
  forgetUser(1);
  expect(usePrefs.getState()).toMatchObject({ lastBackup: { 2: 20 }, readNotices: { 2: ['pago-2'] }, streakSeen: { 2: 6 }, photo: { 2: 'b.webp' } });
  expect(usePrefs.getState().readNotices[1]).toBeUndefined();
  expect(usePrefs.getState().streakSeen[1]).toBeUndefined();
  expect(usePrefs.getState().photo[1]).toBeUndefined();
});
