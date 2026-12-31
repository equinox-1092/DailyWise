/** Cuenta, respaldo con contraseña, recordatorios elegidos, semana por día y calendario de rachas contra SQLite real. */
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const withProfile = async () => {
  const app = setupApp();
  const ana = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(ana.id, draftA);
  const [food, transport] = await app.categoryCatalog.listCategories(ana.id);
  return { app, ana, profile, food, transport };
};

const tables = (app: ReturnType<typeof setupApp>) =>
  app.db.getAllAsync<{ name: string }>("SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c ON c.name = 'user_id' WHERE m.type = 'table'");

describe('cuenta', () => {
  it('cambia la contraseña solo con la actual y con una nueva válida', async () => {
    const { app, ana } = await withProfile();
    await expect(app.auth.changePassword(ana, 'otra1234', 'nueva1234')).rejects.toMatchObject({ code: 'CONTRASENA_ACTUAL' });
    await expect(app.auth.changePassword(ana, 'clave1234', 'corta')).rejects.toMatchObject({ code: 'CONTRASENA_DEBIL' });
    await app.auth.changePassword(ana, 'clave1234', 'nueva1234');
    await expect(app.auth.login('ana', 'clave1234')).rejects.toMatchObject({ code: 'CREDENCIALES_INVALIDAS' });
    await expect(app.auth.login('ana', 'nueva1234')).resolves.toEqual(ana);
  });

  it('mantener la sesión dice lo que de verdad pasará al abrir', async () => {
    const { app, ana } = await withProfile();
    await app.auth.keepSession(ana.id);
    expect(await app.auth.sessionKept(ana.id)).toBe(true);
    await app.auth.logout();
    expect(await app.auth.sessionKept(ana.id)).toBe(false);
  });

  it('borrar la cuenta no deja filas suyas en ninguna tabla y no toca a otros', async () => {
    const { app, ana, profile, food } = await withProfile();
    const beto = await app.auth.register('beto', 'clave1234');
    const betoProfile = await app.onboarding.completeSetup(beto.id, draftA);
    await app.budget.home(ana.id, profile);
    await app.movements.add(ana.id, expense(3_000, food.id));
    const payment = (await app.fixedPayments.listFixedPayments(ana.id)).find((p) => p.name === 'Luz')!;
    const occ = (await app.fixedPayments.upcomingOccurrences(ana.id)).find((o) => o.fixedPaymentId === payment.id && !o.paidDate)!;
    await app.movements.payOccurrence(ana.id, occ, payment, 12_000, 'DEBITO');
    await app.goals.save(ana.id, null, { name: 'Laptop', targetCents: 250_000 });
    await app.onboarding.markHelpSeen(ana.id, 'inicio');
    const before = await app.backup.build(beto.id);

    await app.auth.deleteAccount(ana.id);

    const names = (await tables(app)).map((x) => x.name);
    expect(names).toContain('movements');
    for (const name of names) {
      expect([name, await app.db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${name} WHERE user_id = ?`, ana.id)]).toEqual([name, { n: 0 }]);
    }
    await expect(app.auth.login('ana', 'clave1234')).rejects.toMatchObject({ code: 'CREDENCIALES_INVALIDAS' });
    expect(await app.backup.build(beto.id)).toEqual(before);
    expect((await app.budget.home(beto.id, betoProfile)).balanceCents).toBe(190_000);
  });
});

describe('respaldo con contraseña', () => {
  it('no lleva datos legibles, exige la contraseña correcta y restaura igual', async () => {
    const { app, ana, profile, food } = await withProfile();
    await app.movements.add(ana.id, { ...expense(3_000, food.id), description: 'Almuerzo' });
    await expect(app.backup.shareBackup(ana.id, 'corta')).rejects.toMatchObject({ code: 'CONTRASENA_DEBIL' });
    await app.backup.shareBackup(ana.id, 'secreto99');
    const file = app.shared.at(-1)!.content;
    expect(file).not.toContain('Almuerzo');
    app.pick(file);
    await expect(app.backup.pickBackup()).resolves.toEqual({ text: file, encrypted: true });
    await expect(app.backup.restore(ana.id, file, 'equivocada')).rejects.toMatchObject({ code: 'RESPALDO_CLAVE' });
    const beto = await app.auth.register('beto', 'clave1234');
    await expect(app.backup.restore(beto.id, file, 'secreto99')).resolves.toEqual(profile);
    expect((await app.backup.build(beto.id)).movements.map((m) => m.description)).toContain('Almuerzo');
  });
});

describe('recordatorios', () => {
  it('solo programa los que el usuario eligió', async () => {
    const { app, ana } = await withProfile();
    const kinds = () => [...new Set(app.reminders.at(-1)!.map((r) => r.key.split('-')[0]))].sort();
    expect(kinds()).toEqual(['pago', 'sueldo']);
    Object.assign(app.choices, { gastos: true, pagos: false, sueldo: false, resumen: true });
    await app.onboarding.refreshReminders(ana.id);
    expect(kinds()).toEqual(['gastos', 'resumen']);
    const weekly = app.reminders.at(-1)!.filter((r) => r.key.startsWith('resumen'));
    expect(weekly[0]).toMatchObject({ date: '2026-12-20', hour: 19 }); // domingo
  });

  it('no pregunta por los gastos de hoy si ya se registró uno o se marcó "Hoy no gasté"', async () => {
    const { app, ana, food } = await withProfile();
    Object.assign(app.choices, { gastos: true });
    const firstDaily = async () => {
      await app.onboarding.refreshReminders(ana.id);
      return app.reminders.at(-1)!.find((r) => r.key.startsWith('gastos'))?.date;
    };
    expect(await firstDaily()).toBe('2026-12-16');
    await app.streaks.confirmNoSpendToday(ana.id);
    expect(await firstDaily()).toBe('2026-12-17');
    await app.streaks.undoConfirm(ana.id, app.budget.today());
    expect(await firstDaily()).toBe('2026-12-16');
    await app.movements.add(ana.id, expense(1_000, food.id));
    expect(await firstDaily()).toBe('2026-12-17');
  });
});

describe('datos para las pantallas nuevas', () => {
  it('la semana por día no cuenta pagos fijos y alinea con la anterior', async () => {
    const { app, ana, food } = await withProfile();
    await app.movements.add(ana.id, expense(1_000, food.id, '2026-12-09'));
    await app.movements.add(ana.id, expense(2_000, food.id, '2026-12-16'));
    await app.movements.add(ana.id, expense(500, food.id, '2026-12-16'));
    const { days } = await app.insights.thisWeek(ana.id);
    expect(days).toHaveLength(7);
    expect(days[0].date).toBe('2026-12-14');
    expect(days[2]).toEqual({ date: '2026-12-16', currentCents: 2_500, previousCents: 1_000 });
  });

  it('filtra movimientos por categoría', async () => {
    const { app, ana, food, transport } = await withProfile();
    await app.movements.add(ana.id, expense(1_000, food.id));
    await app.movements.add(ana.id, expense(2_000, transport.id));
    const page = await app.movements.page(ana.id, { month: '2026-12', categoryId: transport.id, limit: 10 });
    expect(page.items.map((m) => m.amountCents)).toEqual([2_000]);
  });

  it('el calendario de un mes cerrado coincide con la racha con que se cerró', async () => {
    const { app, ana, profile, food } = await withProfile();
    await app.budget.home(ana.id, profile);
    await app.movements.add(ana.id, expense(1_000, food.id));
    app.setDay('2027-01-03');
    await app.streaks.summary(ana.id, profile);
    const days = await app.streaks.monthDays(ana.id, profile, '2026-12');
    expect(days[0]).toMatchObject({ date: '2026-12-16', outcome: 'CUMPLIDO', streak: 1 });
    expect(days.at(-1)!.date).toBe('2026-12-31');
    const closure = await app.db.getFirstAsync<{ e: number }>('SELECT daily_streak_end AS e FROM month_closures WHERE user_id = ?', ana.id);
    expect(days.at(-1)!.streak).toBe(closure!.e);
  });
});
