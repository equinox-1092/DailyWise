/**
 * Integración: casos de uso + repositorios SQL reales + migraciones, con reloj controlado.
 * Verifica las invariantes del presupuesto de punta a punta (sin doble conteo, día fijo, arrastre).
 */
import { createTestDb } from './sqlite-test-db';
import { draftA, expense, setupApp as setup } from './test-app';

jest.mock('expo-sqlite', () => ({}));

describe('flujo completo con SQLite', () => {
  it('presupuesto fijo en el día, pagos fijos y ahorro sin doble conteo, arrastre al día siguiente', async () => {
    const app = setup();
    const user = await app.auth.register('ana', 'clave1234');
    const profile = await app.onboarding.completeSetup(user.id, draftA);
    const [food] = await app.categoryCatalog.listCategories(user.id);

    // Día 16: (1 900 − 210 − 50) / 14; el alquiler ya pagado no se reserva.
    let home = await app.budget.home(user.id, profile);
    expect(home.budget.pendingFixedCents).toBe(21_000);
    expect(home.budget.budgetCents).toBe(Math.floor((190_000 - 21_000 - 5_000) / 14));
    const day16Budget = home.budget.budgetCents;

    // Un gasto no cambia el presupuesto del día, solo lo restante.
    await app.movements.add(user.id, expense(3_000, food.id));
    home = await app.budget.home(user.id, profile);
    expect(home.budget.budgetCents).toBe(day16Budget);
    expect(home.spentTodayCents).toBe(3_000);
    expect(home.balanceCents).toBe(187_000);

    // Pagar la luz (reservada 120) con 135: solo el exceso de 15 cuenta en el día.
    const payments = await app.fixedPayments.listFixedPayments(user.id);
    const light = payments.find((p) => p.name === 'Luz')!;
    const occ = (await app.fixedPayments.upcomingOccurrences(user.id)).find((o) => o.fixedPaymentId === light.id && !o.paidDate)!;
    await app.movements.payOccurrence(user.id, occ, light, 13_500, 'YAPE_PLIN');
    home = await app.budget.home(user.id, profile);
    expect(home.spentTodayCents).toBe(3_000 + 1_500);
    expect(home.budget.budgetCents).toBe(day16Budget);

    // Día 17: saldo real 1 735, solo queda Internet (90) pendiente, 13 días.
    app.setDay('2026-12-17');
    home = await app.budget.home(user.id, profile);
    expect(home.budget.availableCents).toBe(173_500);
    expect(home.budget.pendingFixedCents).toBe(9_000);
    expect(home.budget.daysToCover).toBe(13);
    expect(home.budget.budgetCents).toBe(Math.floor((173_500 - 9_000 - 5_000) / 13));

    // Entra dinero hoy: cuenta hoy mismo, sin el ahorro que le toca.
    await app.movements.add(user.id, { ...expense(300_000, food.id, '2026-12-17'), type: 'INGRESO', categoryId: null, necessity: null });
    home = await app.budget.home(user.id, profile);
    expect(home.budget.budgetCents).toBe(Math.floor((473_500 - 30_000 - 9_000 - 5_000) / 13));
    const withSalary = home.budget.budgetCents;
    expect(home.savings.pendingNowCents).toBe(30_000);

    // Apartar el ahorro no cambia el presupuesto de mañana (baja disponible y pendiente a la vez).
    const tomorrowBefore = home.tomorrowBudgetCents;
    await app.savings.setAside(user.id, profile, 30_000);
    home = await app.budget.home(user.id, profile);
    expect(home.tomorrowBudgetCents).toBe(tomorrowBefore);
    expect(home.budget.budgetCents).toBe(withSalary);
    expect(home.savings.pendingNowCents).toBe(0);

    app.setDay('2026-12-18');
    home = await app.budget.home(user.id, profile);
    expect(home.budget.availableCents).toBe(173_500 + 300_000 - 30_000);
    expect(home.budget.pendingSavingsCents).toBe(0);
    expect(home.budget.budgetCents).toBe(Math.floor((443_500 - 9_000 - 5_000) / 12));
    expect(home.budget.budgetCents).toBe(tomorrowBefore);
  });

  it('programa los recordatorios de pagos fijos y del sueldo apenas termina la configuración', async () => {
    const app = setup();
    const user = await app.auth.register('rita', 'clave1234');
    await app.onboarding.completeSetup(user.id, draftA);
    const last = app.reminders.at(-1) ?? [];
    const titles = last.map((r) => r.title);
    expect(titles).toEqual(expect.arrayContaining(['Pago fijo: Luz', 'Pago fijo: Internet', '¿Ya cobraste?']));
    // El alquiler de diciembre ya está pagado; el de enero (01/01) sí se recuerda el 31/12.
    expect(last.filter((r) => r.title === 'Pago fijo: Alquiler').map((r) => r.date)).toEqual(['2026-12-31']);
    expect(last.find((r) => r.title === 'Pago fijo: Luz')?.date).toBe('2026-12-17');
  });

  it('eliminar con deshacer también libera y vuelve a marcar el pago fijo', async () => {
    const app = setup();
    const user = await app.auth.register('beto', 'clave1234');
    const profile = await app.onboarding.completeSetup(user.id, draftA);
    await app.budget.home(user.id, profile);
    const internet = (await app.fixedPayments.listFixedPayments(user.id)).find((p) => p.name === 'Internet')!;
    const occ = (await app.fixedPayments.upcomingOccurrences(user.id)).find((o) => o.fixedPaymentId === internet.id)!;
    const paid = await app.movements.payOccurrence(user.id, occ, internet, 9_000, 'DEBITO');

    const removed = await app.movements.remove(user.id, paid.id);
    let o = (await app.fixedPayments.upcomingOccurrences(user.id)).find((x) => x.id === occ.id)!;
    expect(o.paidDate).toBeNull();
    expect((await app.movements.page(user.id, { month: '2026-12', limit: 10 })).items).toHaveLength(0);

    await app.movements.undoRemove(user.id, removed);
    o = (await app.fixedPayments.upcomingOccurrences(user.id)).find((x) => x.id === occ.id)!;
    expect(o.paidMovementId).toBe(paid.id);
    expect((await app.movements.page(user.id, { month: '2026-12', limit: 10 })).items).toHaveLength(1);
  });

  it('paginación por keyset sin duplicados ni huecos, y datos separados por usuario', async () => {
    const app = setup();
    const ana = await app.auth.register('ana', 'clave1234');
    const otro = await app.auth.register('otro', 'clave1234');
    await app.onboarding.completeSetup(ana.id, draftA);
    const [cat] = await app.categoryCatalog.listCategories(ana.id);
    for (let i = 0; i < 120; i += 1) {
      await app.movements.add(ana.id, expense(100 + i, cat.id, `2026-12-${String((i % 16) + 1).padStart(2, '0')}`));
    }
    const seen: number[] = [];
    let after = null;
    do {
      const page = await app.movements.page(ana.id, { month: '2026-12', limit: 50, after });
      seen.push(...page.items.map((m) => m.id));
      after = page.nextCursor;
    } while (after);
    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);

    expect((await app.movements.page(otro.id, { month: '2026-12', limit: 50 })).items).toHaveLength(0);
    const totals = await app.movements.monthTotals(ana.id, '2026-12');
    expect(totals.expenseCents).toBe(120 * 100 + (119 * 120) / 2);
  });

  it('las consultas del inicio y de la lista usan índices (sin recorrer la tabla)', () => {
    const db = createTestDb() as unknown as { explain: (sql: string, ...p: (string | number)[]) => string[] };
    const plans = [
      db.explain(
        "SELECT id FROM movements WHERE user_id = ? AND deleted_at IS NULL AND local_date BETWEEN ? AND ? ORDER BY local_date DESC, id DESC LIMIT 51",
        1, '2026-12-01', '2026-12-31',
      ),
      db.explain(
        "SELECT SUM(amount_cents) FROM movements WHERE user_id = ? AND type = 'INGRESO' AND deleted_at IS NULL AND local_date >= ? AND local_date < ?",
        1, '2026-12-01', '2026-12-17',
      ),
      // Totales por tipo en un rango (mes, semana del resumen).
      db.explain(
        "SELECT type, SUM(amount_cents), SUM(CASE WHEN fixed_occurrence_id IS NOT NULL THEN amount_cents ELSE 0 END) FROM movements WHERE user_id = ? AND deleted_at IS NULL AND local_date BETWEEN ? AND ? GROUP BY type",
        1, '2026-12-14', '2026-12-16',
      ),
      // Gasto por día (presupuesto de hoy y rachas del mes): misma consulta con un rango.
      db.explain(
        "SELECT m.local_date, SUM(m.amount_cents) FROM movements m LEFT JOIN fixed_occurrences o ON o.id = m.fixed_occurrence_id WHERE m.user_id = ? AND m.local_date BETWEEN ? AND ? AND m.deleted_at IS NULL GROUP BY m.local_date ORDER BY m.local_date",
        1, '2026-12-01', '2026-12-31',
      ),
    ];
    for (const plan of plans) {
      expect(plan.join(' ')).toMatch(/USING (COVERING )?INDEX ix_mov/);
      expect(plan.join(' ')).not.toMatch(/SCAN m(ovements)?( |$)/);
    }
  });

  it('¿Me alcanza? no guarda nada: ni movimientos ni el presupuesto de mañana', async () => {
    const app = setup();
    const user = await app.auth.register('eva', 'clave1234');
    const profile = await app.onboarding.completeSetup(user.id, draftA);
    const [food] = await app.categoryCatalog.listCategories(user.id);
    await app.movements.add(user.id, expense(3_000, food.id));
    const home = await app.budget.home(user.id, profile);
    const count = async () => [
      await app.db.getFirstAsync('SELECT COUNT(*) AS n FROM movements'),
      await app.db.getFirstAsync('SELECT COUNT(*) AS n FROM daily_budget_snapshots'),
      await app.db.getFirstAsync('SELECT COUNT(*) AS n FROM savings_entries'),
    ];
    // ensureOccurrences puede crear vencimientos: es idempotente y no cambia ningún monto.
    const before = await count();
    const small = await app.budget.canIAfford(user.id, profile, 1_000);
    expect(small).toMatchObject({ light: 'VERDE', remainingTodayCents: home.remainingCents });
    // Libre: 1 870 − 210 fijos − 50 colchón = 1 610. Con 1 500 aún quedan 8.46 por día; con 1 700 se toca lo reservado.
    expect(await app.budget.canIAfford(user.id, profile, 150_000)).toMatchObject({ light: 'AMARILLO', tomorrowAfterCents: 846 });
    expect(await app.budget.canIAfford(user.id, profile, 170_000)).toMatchObject({ light: 'ROJO', reason: 'TOCA_RESERVADO' });
    expect(await count()).toEqual(before);
    // Mañana su presupuesto se calcula con los datos reales, sin la compra simulada.
    app.setDay('2026-12-17');
    expect((await app.budget.home(user.id, profile)).budget.budgetCents).toBe(small.tomorrowBeforeCents);
  });

    it('autenticación: credenciales incorrectas y usuario repetido', async () => {
    const app = setup();
    await app.auth.register('Carla', 'clave1234');
    await expect(app.auth.login('carla', 'mala1234')).rejects.toMatchObject({ code: 'CREDENCIALES_INVALIDAS' });
    await expect(app.auth.login('nadie', 'clave1234')).rejects.toMatchObject({ code: 'CREDENCIALES_INVALIDAS' });
    await expect(app.auth.register('carla', 'otra12345')).rejects.toMatchObject({ code: 'USUARIO_EXISTE' });
    await expect(app.auth.login('CARLA', 'clave1234')).resolves.toMatchObject({ username: 'carla' });
  });

  it('cambiar el perfil conserva el saldo inicial y recalcula solo el día de hoy', async () => {
    const app = setup();
    const user = await app.auth.register('dani', 'clave1234');
    const profile = await app.onboarding.completeSetup(user.id, draftA);
    await app.budget.home(user.id, profile);
    const changed = await app.onboarding.changeProfile(user.id, profile, {
      incomeType: 'VARIABLE',
      expenseStyle: 'FLUCTUANTES',
      variableIncome: { availableCents: 0, nextEstimatedDate: null, referenceMonthlyCents: null, savingsPercent: 1_500 },
      cushionCents: 0,
    });
    expect(changed.openingBalanceCents).toBe(190_000);
    expect(changed.openingDate).toBe(profile.openingDate);
    const home = await app.budget.home(user.id, changed);
    expect(home.budget.windowReason).toBe('TREINTA_DIAS');
    expect(home.budget.daysToCover).toBe(30);
    expect(app.reminders.length).toBeGreaterThan(0);
  });
});
