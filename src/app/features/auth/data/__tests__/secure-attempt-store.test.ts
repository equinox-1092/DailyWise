import { secureAttemptStore } from '../secure-attempt-store';

const mockSaved = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSaved.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockSaved.set(k, v),
  deleteItemAsync: async (k: string) => void mockSaved.delete(k),
}));

beforeEach(() => mockSaved.clear());

it('guarda, lee y borra los fallos de cada usuario por separado', async () => {
  await secureAttemptStore.save('ana', 5);
  await expect(secureAttemptStore.load('ana')).resolves.toBe(5);
  await expect(secureAttemptStore.load('beto')).resolves.toBe(0);
  await secureAttemptStore.clear('ana');
  await expect(secureAttemptStore.load('ana')).resolves.toBe(0);
});

it('un valor ilegible cuenta como sin fallos', async () => {
  mockSaved.set('dailywise.attempts.ana', 'roto');
  await expect(secureAttemptStore.load('ana')).resolves.toBe(0);
});
