/** Integración de la Fase 2: rachas (diaria y mensual) y metas, contra SQLite real. */
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const start = async () => {
  const app = setupApp();
  const user = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(user.id, draftA); // 16/12/2026
  const [food] = await app.categoryCatalog.listCategories(user.id);
  return { app, userId: user.id, profile, foodId: food.id };
};

describe('rachas', () => {
  it('racha diaria: "Hoy no gasté", protector y corrección de un día del mes en curso', async () => {
    const { app, userId, profile, foodId } = await start();
    await app.budget.home(userId, profile);
    await app.movements.add(userId, expense(3_000, foodId)); // 16: dentro del límite

    app.setDay('2026-12-17');
    expect((await app.streaks.summary(userId, profile)).canConfirmToday).toBe(true);
    await app.streaks.confirmNoSpendToday(userId); // 17: sin movimientos, confirmado

    app.setDay('2026-12-18');
    const big = await app.movements.add(userId, expense(90_000, foodId, '2026-12-18')); // 18: excede
    await expect(app.streaks.confirmNoSpendToday(userId)).rejects.toThrow('GASTO_REGISTRADO');

    app.setDay('2026-12-19');
    let s = await app.streaks.summary(userId, profile);
    expect(s.thisMonth.map((d) => [d.date, d.outcome, d.protected])).toEqual([
      ['2026-12-16', 'CUMPLIDO', false],
      ['2026-12-17', 'CUMPLIDO', false],
      ['2026-12-18', 'EXCEDIDO', true],
    ]);
    expect(s.current).toBe(2); // el día protegido conserva la racha, sin sumar
    expect(s.protectorsLeft).toBe(1);

    // Corregir el monto del 18 (mes en curso) recalcula: el día cumple y el protector vuelve.
    await app.movements.update(userId, big.id, expense(2_000, foodId, '2026-12-18'));
    s = await app.streaks.summary(userId, profile);
    expect(s.current).toBe(3);
    expect(s.protectorsLeft).toBe(2);
    expect(s.best).toBe(3);
  });

  it('al día siguiente se puede decir que ayer no se gastó; un día después, ya no', async () => {
    const { app, userId, profile, foodId } = await start();
    const summary = () => app.streaks.summary(userId, profile);
    const confirm = (date: string) => app.streaks.confirmNoSpendYesterday(userId, profile, date);
    // El día en que empezó no hay ayer.
    expect((await summary()).yesterdayToConfirm).toBeNull();
    await expect(confirm('2026-12-15')).rejects.toThrow('DIA_CERRADO');
    await app.movements.add(userId, expense(1_000, foodId)); // 16: dentro del límite
    app.setDay('2026-12-17');
    expect((await summary()).yesterdayToConfirm).toBeNull(); // ayer ya tiene un gasto
    await expect(confirm('2026-12-16')).rejects.toThrow('GASTO_REGISTRADO');

    app.setDay('2026-12-18');
    expect(await summary()).toMatchObject({ yesterdayToConfirm: '2026-12-17', current: 1, protectorsLeft: 1 });
    await Promise.all([confirm('2026-12-17'), confirm('2026-12-17')]);
    expect(await summary()).toMatchObject({ yesterdayToConfirm: null, current: 2, protectorsLeft: 2 });
    await app.streaks.undoConfirm(userId, '2026-12-17');
    expect(await summary()).toMatchObject({ yesterdayToConfirm: '2026-12-17', current: 1 });
    // Si después anota un gasto de ese día, se juzga con el gasto.
    await confirm('2026-12-17');
    await app.movements.add(userId, expense(90_000, foodId, '2026-12-17'));
    expect((await summary()).thisMonth.at(-1)?.outcome).toBe('EXCEDIDO');

    app.setDay('2026-12-20');
    await expect(confirm('2026-12-18')).rejects.toThrow('DIA_CERRADO');
    expect((await summary()).yesterdayToConfirm).toBe('2026-12-19');
  });

  it('el 1 se puede confirmar el último día del mes anterior; con el reloj atrasado, nada', async () => {
    const { app, userId, profile, foodId } = await start();
    app.setDay('2026-12-30');
    await app.movements.add(userId, expense(500, foodId, '2026-12-30'));
    app.setDay('2027-01-01');
    await app.streaks.confirmNoSpendYesterday(userId, profile, '2026-12-31');
    expect((await app.streaks.summary(userId, profile)).current).toBe(2);
    app.setDay('2026-12-29');
    expect((await app.streaks.summary(userId, profile)).yesterdayToConfirm).toBeNull();
    await expect(app.streaks.confirmNoSpendYesterday(userId, profile, '2026-12-28')).rejects.toThrow('FECHA_ATRASADA');
  });

  it('un día en que no se abrió la app recibe su presupuesto al anotarlo al día siguiente; más tarde ya no lo rescata', async () => {
    const { app, userId, profile, foodId } = await start();
    app.setDay('2026-12-18');
    await app.movements.add(userId, expense(1_000, foodId, '2026-12-17'));
    app.setDay('2026-12-21');
    await app.movements.add(userId, expense(1_000, foodId, '2026-12-18'));
    const s = await app.streaks.summary(userId, profile);
    expect(s.thisMonth.find((d) => d.date === '2026-12-17')?.outcome).toBe('CUMPLIDO');
    expect(s.thisMonth.find((d) => d.date === '2026-12-18')?.outcome).toBe('SIN_REGISTRO');
    expect(await app.db.getFirstAsync('SELECT budget_cents FROM daily_budget_snapshots WHERE local_date = ?', '2026-12-17')).not.toBeNull();
  });

  it('cambio de mes: el mes se cierra y queda fijo; la racha mensual exige ingresos y la meta completa', async () => {
    const { app, userId, profile, foodId } = await start();
    // Enero: cobra el sueldo y aparta la meta completa (10 % de S/ 3 000).
    app.setDay('2027-01-02');
    await app.movements.add(userId, { ...expense(300_000, foodId, '2027-01-02'), type: 'INGRESO', categoryId: null, necessity: null });
    const food = await app.movements.add(userId, expense(1_000, foodId, '2027-01-02'));
    app.setDay('2027-01-03');
    await app.savings.setAside(userId, profile, 30_000);

    app.setDay('2027-02-03');
    let s = await app.streaks.summary(userId, profile);
    expect(s.monthly).toEqual({ current: 1, best: 1, lastMonth: '2027-01', lastOutcome: 'CUMPLIDO' });
    const dailyAfterJanuary = s.current;

    // Editar un día de un mes cerrado no cambia las rachas.
    await app.movements.remove(userId, food.id);
    s = await app.streaks.summary(userId, profile);
    expect(s.monthly.current).toBe(1);
    expect(s.current).toBe(dailyAfterJanuary);

    // Febrero sin ingresos: no cuenta como cumplido y corta la racha mensual.
    app.setDay('2027-03-03');
    s = await app.streaks.summary(userId, profile);
    expect(s.monthly).toEqual({ current: 0, best: 1, lastMonth: '2027-02', lastOutcome: 'SIN_INGRESOS' });
  });

  it('diciembre (configurado a mitad de mes) no se exige para la racha mensual', async () => {
    const { app, userId, profile } = await start();
    app.setDay('2027-01-05');
    const s = await app.streaks.summary(userId, profile);
    expect(s.monthly).toEqual({ current: 0, best: 0, lastMonth: '2026-12', lastOutcome: null });
  });
});

describe('metas', () => {
  it('aportar aparta el dinero sin contarlo en el ahorro del mes; retirar y eliminar lo devuelven', async () => {
    const { app, userId, profile } = await start();
    const spendableBefore = await app.savings.spendable(userId, profile);
    await app.goals.save(userId, null, { name: 'Laptop', targetCents: 200_000 });
    const [goal] = await app.goals.list(userId);

    await app.goals.contribute(userId, profile, goal.id, 50_000);
    await expect(app.goals.contribute(userId, profile, goal.id, spendableBefore)).rejects.toThrow('SALDO_INSUFICIENTE');
    let [view] = await app.goals.list(userId);
    expect(view.savedCents).toBe(50_000);
    expect(view.progress).toBe(0.25);
    expect(view.estimate.kind).toBe('FECHA');
    expect(await app.savings.spendable(userId, profile)).toBe(spendableBefore - 50_000);
    expect((await app.budget.savingsStatus(userId, profile, '2026-12-16')).setAsideThisMonthCents).toBe(0);

    // El presupuesto de mañana ya no cuenta ese dinero.
    app.setDay('2026-12-17');
    const budget = await app.budget.todayBudget(userId, profile);
    expect(budget.availableCents).toBe(190_000 - 50_000);

    await app.goals.withdraw(userId, goal.id, 10_000);
    await expect(app.goals.withdraw(userId, goal.id, 50_000)).rejects.toThrow('SALDO_INSUFICIENTE');
    [view] = await app.goals.list(userId);
    expect(view.savedCents).toBe(40_000);

    const removed = await app.goals.remove(userId, goal.id);
    expect(await app.goals.list(userId)).toEqual([]);
    expect(await app.savings.spendable(userId, profile)).toBe(spendableBefore);
    await app.goals.undoRemove(userId, removed);
    expect((await app.goals.list(userId))[0].savedCents).toBe(40_000);
  });

  it('no permite dos metas con el mismo nombre', async () => {
    const { app, userId } = await start();
    await app.goals.save(userId, null, { name: 'Viaje', targetCents: 100_000 });
    await expect(app.goals.save(userId, null, { name: 'viaje', targetCents: 50_000 })).rejects.toThrow('NOMBRE_DUPLICADO');
  });
});
