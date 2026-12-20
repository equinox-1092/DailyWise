import { secureAttemptStore } from '../secure-attempt-store';

const mockSaved = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSaved.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockSaved.set(k, v),
  deleteItemAsync: async (k: string) => void mockSaved.delete(k),
}));

beforeEach(() => mockSaved.clear());

it('guarda, lee y borra los intentos de cada usuario por separado', async () => {
  await secureAttemptStore.save('ana', { fails: 5, at: 1_700_000_000_000 });
  await expect(secureAttemptStore.load('ana')).resolves.toEqual({ fails: 5, at: 1_700_000_000_000 });
  await expect(secureAttemptStore.load('beto')).resolves.toBeNull();
  await secureAttemptStore.clear('ana');
  await expect(secureAttemptStore.load('ana')).resolves.toBeNull();
});

it('un valor ilegible cuenta como sin intentos', async () => {
  mockSaved.set('dailywise.attempts.ana', 'roto');
  await expect(secureAttemptStore.load('ana')).resolves.toBeNull();
});
