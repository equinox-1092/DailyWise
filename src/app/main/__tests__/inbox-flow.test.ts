import { savedExpenseToast } from '@/app/features/movements/presentation/saved-expense-toast';
import { draftA, expense, limaNoon, setupApp } from './test-app';

const HOUR = 60 * 60 * 1000;

const start = async () => {
  const app = setupApp();
  const user = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(user.id, draftA);
  const kinds = async (backup?: number) => (await app.inbox.list(user.id, profile, backup)).map((n) => n.key.split('-')[0]);
  return { app, user, profile, kinds };
};

describe('bandeja de avisos', () => {
  it('muestra el pago ya avisado y lo quita al pagarlo', async () => {
    const { app, user, profile, kinds } = await start();
    expect(await kinds()).toEqual([]); // el 16 aún no suena nada
    app.setDay('2026-12-17');
    const [luz] = await app.inbox.list(user.id, profile);
    expect(luz).toMatchObject({ title: 'Pago fijo: Luz', amountCents: 12_000, at: limaNoon('2026-12-17') - 3 * HOUR });
    app.setDay('2026-12-19');
    expect((await app.inbox.list(user.id, profile))[0].body).toMatch(/^Venció el 18\/12\/2026/);
    await app.fixedPayments.markOccurrenceSettled(user.id, Number(luz.key.split('-')[1]));
    expect(await kinds()).toEqual([]);
  });

  it('avisa del sueldo hasta que se registra', async () => {
    const { app, user, kinds } = await start();
    app.setDay('2026-12-30');
    expect(await kinds()).toContain('sueldo');
    await app.movements.add(user.id, { ...expense(300_000, 0, '2026-12-30'), type: 'INGRESO', categoryId: null, necessity: null });
    expect(await kinds()).not.toContain('sueldo');
  });

  it('recuerda el respaldo a los 7 días, no antes', async () => {
    const { kinds } = await start();
    expect(await kinds(limaNoon('2026-12-10'))).toEqual([]);
    expect(await kinds(limaNoon('2026-12-09'))).toEqual(['respaldo']);
  });
});

describe('aviso tras guardar un gasto', () => {
  const food = { name: 'Comida' };
  const after = (remainingCents: number, nearLimit = false, overCategory = false, fromSurplusCents = 0) => ({ remainingCents, nearLimit, overCategory, fromSurplusCents });
  it.each([
    ['normal', null, 'Gasto guardado', 'S/ 16.00, Comida'],
    ['cerca del límite', after(800, true), 'Cerca del límite de hoy', 'Gasto de S/ 16.00 guardado. Te quedan S/ 8.00.'],
    ['pasado del día', after(-500), 'Te pasaste del límite de hoy', 'Gasto de S/ 16.00 guardado. Te pasaste por S/ 5.00.'],
    ['cruza la categoría', after(900, false, true), 'Superaste el presupuesto de Comida', 'Gasto de S/ 16.00 guardado.'],
    ['sale de lo que sobraba', after(0, true, false, 5_000), 'Gasto guardado', 'S/ 16.00, de lo que te sobraba'],
    ['la categoría ya estaba pasada', after(900), 'Gasto guardado', 'S/ 16.00, Comida'],
  ])('%s', (_name, state, message, detail) => expect(savedExpenseToast(1_600, food, state)).toMatchObject({ message, detail }));
});
