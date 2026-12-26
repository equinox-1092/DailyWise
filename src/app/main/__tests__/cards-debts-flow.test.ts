/** Tarjetas, deudas, fotos de recibos y los días del widget, contra SQLite real. */
import { DatabaseSync } from 'node:sqlite';
import { MAX_BACKUP_BYTES } from '@/app/features/backup/domain/backup-format';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const start = async () => {
  const app = setupApp();
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, draftA);
  const food = (await app.categoryCatalog.listCategories(id))[0].id;
  /** Compra con tarjeta. */
  const buy = (amountCents: number, cardId: number, installments = 1, date = '2026-12-16') =>
    app.movements.add(id, { ...expense(amountCents, food, date), paymentMethod: 'CREDITO', cardId, installments });
  /** Saldo y reserva como los ve el presupuesto del día siguiente. */
  const tomorrow = async (day = '2026-12-17') => {
    app.setDay(day);
    return (await app.budget.home(id, profile)).budget;
  };
  return { app, id, profile, food, buy, tomorrow };
};
const visa = { name: 'Visa', closingDay: 20, dueDay: 5, openingCents: 0 };
const addCard = async (app: ReturnType<typeof setupApp>, id: number, draft = visa) => {
  await app.cards.save(id, null, draft);
  return (await app.cards.active(id)).at(-1)!.id;
};

describe('tarjetas', () => {
  it('la compra no baja el saldo; el pago sí, y no es otro gasto', async () => {
    const { app, id, profile, buy, tomorrow } = await start();
    const card = await addCard(app, id);
    const before = (await app.budget.home(id, profile)).budget.availableCents;
    await buy(30_000, card, 3);
    // En el límite de hoy cuenta una cuota; en el mes, la compra completa.
    expect((await app.budget.home(id, profile)).spentTodayCents).toBe(10_000);
    expect((await app.movements.monthTotals(id, '2026-12')).expenseCents).toBe(30_000);
    expect((await tomorrow()).availableCents).toBe(before);

    const payment = await app.cards.pay(id, card, 10_000);
    expect((await app.cards.list(id))[0]).toMatchObject({ debtCents: 20_000, next: { dueDate: '2027-02-05', pendingCents: 10_000 } });
    expect((await tomorrow('2026-12-18')).availableCents).toBe(before - 10_000);
    expect((await app.movements.monthTotals(id, '2026-12')).expenseCents).toBe(30_000);

    await app.cards.removePayment(id, payment);
    expect((await tomorrow('2026-12-19')).availableCents).toBe(before);
  });

  it('reserva solo lo que vence antes del próximo cobro', async () => {
    const { app, id, buy, tomorrow } = await start();
    const soon = await addCard(app, id, { name: 'Pronto', closingDay: 18, dueDay: 28, openingCents: 7_000 });
    const later = await addCard(app, id);
    const base = (await tomorrow()).pendingFixedCents; // luz, internet y lo que ya debía
    expect(base).toBe(12_000 + 9_000 + 7_000);
    await buy(5_000, soon, 1, '2026-12-17');
    await buy(4_000, later, 1, '2026-12-17');
    expect((await tomorrow('2026-12-18')).pendingFixedCents).toBe(base + 5_000);
  });

  it('rechaza cuotas inválidas, tarjetas ajenas, pagar de más y eliminar con deuda', async () => {
    const { app, id, food, buy } = await start();
    const card = await addCard(app, id);
    for (const n of [0, 61, 1.5]) await expect(buy(10_000, card, n)).rejects.toMatchObject({ code: 'CUOTAS_INVALIDAS' });
    await expect(buy(2, card, 3)).rejects.toMatchObject({ code: 'CUOTAS_INVALIDAS' });
    await expect(app.cards.save(id, null, { ...visa, name: ' visa ' })).rejects.toMatchObject({ code: 'NOMBRE_DUPLICADO' });
    await expect(app.cards.save(id, null, { ...visa, name: 'X', dueDay: 32 })).rejects.toMatchObject({ code: 'DIA_INVALIDO' });
    for (const name of ['4111 1111 1111 1111', 'Visa 1234', 'Visa ٤١١١']) {
      await expect(app.cards.save(id, null, { ...visa, name })).rejects.toMatchObject({ code: 'NOMBRE_CON_NUMEROS' });
    }
    const bea = await app.auth.register('bea', 'clave1234');
    await expect(app.movements.add(bea.id, { ...expense(100, food), paymentMethod: 'CREDITO', cardId: card })).rejects.toThrow();
    await expect(app.cards.pay(bea.id, card, 100)).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });

    const bought = await buy(1_000, card);
    await expect(app.cards.pay(id, card, 1_001)).rejects.toMatchObject({ code: 'PAGO_MAYOR_DEUDA' });
    await expect(app.cards.remove(id, card)).rejects.toMatchObject({ code: 'TARJETA_CON_DEUDA' });
    await app.cards.pay(id, card, 1_000);
    await app.cards.remove(id, card);
    expect(await app.cards.list(id)).toEqual([]);
    // Un gasto viejo conserva su tarjeta al editarlo, pero no se puede usar en uno nuevo.
    await app.movements.update(id, bought.id, { ...bought, description: 'Cena' });
    expect((await app.movements.get(id, bought.id)).cardId).toBe(card);
    await expect(buy(1_000, card)).rejects.toMatchObject({ code: 'OPCION_INVALIDA' });
  });

  it('cambiar el método o el tipo quita la tarjeta; el siguiente gasto propone la última usada', async () => {
    const { app, id, buy } = await start();
    const card = await addCard(app, id);
    const m = await buy(3_000, card, 3);
    expect(await app.movements.defaults(id)).toMatchObject({ paymentMethod: 'CREDITO', cardId: card });
    await app.movements.update(id, m.id, { ...m, paymentMethod: 'EFECTIVO' });
    expect(await app.movements.get(id, m.id)).toMatchObject({ cardId: null, installments: 1 });
    expect((await app.cards.list(id))[0].debtCents).toBe(0);
  });

  it('un pago fijo con tarjeta deja de estar pendiente y pasa a la tarjeta', async () => {
    const { app, id, profile } = await start();
    const card = await addCard(app, id);
    await app.budget.home(id, profile);
    const luz = (await app.fixedPayments.listFixedPayments(id)).find((p) => p.name === 'Luz')!;
    const due = (await app.fixedPayments.upcomingOccurrences(id)).find((o) => o.fixedPaymentId === luz.id)!;
    await app.movements.payOccurrence(id, due, luz, 12_000, 'CREDITO', card);
    expect((await app.cards.list(id))[0].debtCents).toBe(12_000);
    expect((await app.budget.home(id, profile)).spentTodayCents).toBe(0);
  });
});

describe('deudas', () => {
  const loan = { direction: 'ME_DEBEN' as const, person: 'Luis', amountCents: 20_000, dueDate: '2026-12-22', movesCash: true };

  it('prestar y cobrar mueven el saldo sin ser gasto ni ingreso', async () => {
    const { app, id, profile, tomorrow } = await start();
    const before = (await app.budget.home(id, profile)).budget.availableCents;
    await app.debts.save(id, null, loan);
    const [debt] = await app.debts.list(id);
    expect((await app.budget.home(id, profile)).spentTodayCents).toBe(0);
    expect((await tomorrow()).availableCents).toBe(before - 20_000);
    await expect(app.debts.pay(id, debt.id, 20_001)).rejects.toMatchObject({ code: 'PAGO_MAYOR_DEUDA' });
    await app.debts.pay(id, debt.id, 5_000);
    await expect(app.debts.save(id, debt.id, { ...loan, amountCents: 4_999 })).rejects.toMatchObject({ code: 'MONTO_MENOR_PAGADO' });
    expect((await tomorrow('2026-12-18')).availableCents).toBe(before - 15_000);
    expect(await app.movements.monthTotals(id, '2026-12')).toMatchObject({ expenseCents: 0, incomeCents: 0 });

    // Cerrarla no devuelve el dinero; eliminarla, sí.
    await app.debts.close(id, debt.id);
    expect((await app.debts.list(id))[0].pendingCents).toBe(0);
    expect((await tomorrow('2026-12-19')).availableCents).toBe(before - 15_000);
    await app.debts.remove(id, debt.id);
    expect((await tomorrow('2026-12-20')).availableCents).toBe(before);
    await app.debts.undoRemove(id, debt.id);
    expect((await tomorrow('2026-12-21')).availableCents).toBe(before - 15_000);
  });

  it('lo que debo y vence pronto se reserva; lo que me deben, no; "de antes" no mueve el saldo', async () => {
    const { app, id, profile, tomorrow } = await start();
    const { availableCents: before } = (await app.budget.home(id, profile)).budget;
    await app.debts.save(id, null, loan);
    await app.debts.save(id, null, { ...loan, direction: 'DEBO', amountCents: 6_000, movesCash: false });
    await app.debts.save(id, null, { ...loan, direction: 'DEBO', amountCents: 9_000, dueDate: '2027-03-01' });
    expect(await tomorrow()).toMatchObject({ availableCents: before - 20_000 + 9_000, pendingFixedCents: 21_000 + 6_000 });
  });

  it('una borrada se purga después de un día, con sus pagos', async () => {
    const { app, id } = await start();
    await app.debts.save(id, null, loan);
    const [debt] = await app.debts.list(id);
    await app.debts.pay(id, debt.id, 100);
    await app.debts.remove(id, debt.id);
    app.setDay('2026-12-18');
    await app.debts.purgeDeleted();
    expect(await app.db.getAllAsync('SELECT id FROM debt_payments')).toEqual([]);
  });
});

it('avisa de tarjetas y deudas la víspera, sin el monto en el texto', async () => {
  const { app, id, buy } = await start();
  await buy(3_300, await addCard(app, id, { ...visa, dueDay: 27 }));
  await app.debts.save(id, null, { direction: 'ME_DEBEN', person: 'Luis', amountCents: 20_000, dueDate: '2026-12-22', movesCash: true });
  await app.onboarding.refreshReminders(id);
  const sent = app.reminders.at(-1)!.filter((r) => /^(tarjeta|deuda)-/.test(r.key));
  expect(sent.map((r) => [r.date, r.title, r.amountCents]).sort()).toEqual([
    ['2026-12-21', 'Cobrar a Luis', 20_000],
    ['2026-12-26', 'Tarjeta: Visa', 3_300],
  ]);
  expect(sent.some((r) => /\d\.\d\d/.test(r.title + r.body))).toBe(false);
});

it('el widget recibe hoy con lo gastado y los días siguientes sin guardarlos', async () => {
  const { app, id, profile, food } = await start();
  const home = await app.budget.home(id, profile);
  await app.movements.add(id, expense(1_000, food));
  const days = await app.budget.forecast(id, profile, 7);
  expect(days.map((d) => d.date)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']);
  expect(days[0].cents).toBe(home.budget.budgetCents - 1_000);
  const saved = await app.db.getAllAsync('SELECT * FROM daily_budget_snapshots WHERE user_id = ?', id);
  expect(saved).toHaveLength(1);
  app.setDay('2026-12-17');
  expect((await app.budget.home(id, profile)).budget.budgetCents).toBe(days[1].cents);
});

describe('fotos de recibos', () => {
  const jpeg = (text: string) => `/9j/${text}`;

  it('se borran solo cuando ya no las usa ningún movimiento', async () => {
    const { app, id, food } = await start();
    app.photos.set('a.jpg', jpeg('AAAA')).set('b.jpg', jpeg('BBBB'));
    const m = await app.movements.add(id, { ...expense(1_000, food), receipt: 'a.jpg' });
    await app.movements.sweepReceipts();
    expect([...app.photos.keys()]).toEqual(['a.jpg']);
    // Repetir no copia la foto; borrar se puede deshacer, así que la foto espera a la purga.
    expect((await app.movements.repeat(id, m.id, 'r')).receipt).toBeNull();
    await app.movements.remove(id, m.id);
    await app.movements.purgeDeleted();
    expect(app.photos.size).toBe(1);
    app.setDay('2026-12-18');
    await app.movements.purgeDeleted();
    expect(app.photos.size).toBe(0);
  });

  it('borrar la cuenta borra sus fotos y no las de otra', async () => {
    const { app, id, food } = await start();
    app.photos.set('a.jpg', jpeg('AAAA')).set('b.jpg', jpeg('BBBB'));
    await app.movements.add(id, { ...expense(1_000, food), receipt: 'a.jpg' });
    const bea = await app.auth.register('bea', 'clave1234');
    await app.onboarding.completeSetup(bea.id, draftA);
    const own = (await app.categoryCatalog.listCategories(bea.id))[0].id;
    await app.movements.add(bea.id, { ...expense(1_000, own), receipt: 'b.jpg' });
    await app.auth.deleteAccount(id);
    expect([...app.photos.keys()]).toEqual(['b.jpg']);
  });

  it('van en el respaldo si se piden, con tarjetas y deudas, y vuelven en otro teléfono', async () => {
    const { app, id, food, buy } = await start();
    const card = await addCard(app, id, { ...visa, openingCents: 500 });
    app.photos.set('a.jpg', jpeg('AAAA'));
    const m = await buy(3_000, card, 3);
    await app.movements.update(id, m.id, { ...m, receipt: 'a.jpg' });
    await app.movements.add(id, expense(700, food));
    await app.cards.pay(id, card, 400);
    await app.debts.save(id, null, { direction: 'DEBO', person: 'Rosa', amountCents: 8_000, dueDate: null, movesCash: true });
    await app.debts.pay(id, (await app.debts.list(id))[0].id, 1_000);
    expect(await app.backup.photoCount(id)).toBe(1);
    await app.backup.shareBackup(id);
    await app.backup.shareBackup(id, 'secreta123', true);
    const [without, withPhotos] = app.shared.map((f) => f.content);

    const strip = ({ id: _id, payments, ...rest }: { id: number; payments: { date: string; amountCents: number }[] }) => ({
      ...rest,
      payments: payments.map(({ date, amountCents }) => ({ date, amountCents })),
    });
    const other = setupApp();
    const user = await other.auth.register('ana', 'clave1234');
    other.pick(withPhotos);
    const picked = await other.backup.pickBackup();
    await other.backup.restore(user.id, picked!.text, 'secreta123');
    expect((await other.cards.list(user.id)).map(strip)).toEqual((await app.cards.list(id)).map(strip));
    expect((await other.debts.list(user.id)).map(strip)).toEqual((await app.debts.list(id)).map(strip));
    const photo = (await other.movements.page(user.id, { month: '2026-12', after: null, limit: 9 })).items.find((x) => x.receipt)!;
    expect(other.photos.get(photo.receipt!)).toBe(jpeg('AAAA'));

    // Restaurar otra vez no deja las fotos anteriores sueltas; sin fotos, el gasto queda sin ella.
    await other.backup.restore(user.id, picked!.text, 'secreta123');
    expect(other.photos.size).toBe(1);
    other.pick(without);
    await other.backup.restore(user.id, (await other.backup.pickBackup())!.text);
    expect(other.photos.size).toBe(0);
    expect(await other.backup.photoCount(user.id)).toBe(0);
  });

  it('un respaldo lleva fotos nuevas en WebP y antiguas en JPEG', async () => {
    const { app, id, food } = await start();
    app.photos.set('a.jpg', jpeg('AAAA')).set('b.webp', 'UklGRBBB');
    await app.movements.add(id, { ...expense(1_000, food), receipt: 'a.jpg' });
    await app.movements.add(id, { ...expense(2_000, food), receipt: 'b.webp' });
    await app.backup.shareBackup(id, undefined, true);
    const other = setupApp();
    const user = await other.auth.register('ana', 'clave1234');
    other.pick(app.shared[0].content);
    await other.backup.restore(user.id, (await other.backup.pickBackup())!.text);
    expect([...other.photos.values()].sort()).toEqual([jpeg('AAAA'), 'UklGRBBB']);
  });

  it('si pesan demasiado lo dice, en vez de dejar fotos fuera', async () => {
    const { app, id, food } = await start();
    app.photos.set('a.jpg', jpeg('A'.repeat(MAX_BACKUP_BYTES)));
    await app.movements.add(id, { ...expense(1_000, food), receipt: 'a.jpg' });
    await expect(app.backup.shareBackup(id, undefined, true)).rejects.toMatchObject({ code: 'RESPALDO_FOTOS' });
    await app.backup.shareBackup(id);
    expect(app.shared).toHaveLength(1);
  });

  it('un respaldo de la versión anterior se restaura sin tarjetas ni deudas', async () => {
    const { app, id, food } = await start();
    await app.movements.add(id, { ...expense(1_000, food), paymentMethod: 'CREDITO' });
    await app.backup.shareBackup(id);
    const old = JSON.parse(app.shared[0].content);
    for (const key of ['creditCards', 'cardPayments', 'debts', 'debtPayments', 'photos']) delete old[key];
    for (const m of old.movements) for (const key of ['cardId', 'installments', 'receipt']) delete m[key];
    old.schemaVersion = 7;
    app.pick(JSON.stringify(old));
    await app.backup.restore(id, (await app.backup.pickBackup())!.text);
    expect((await app.movements.page(id, { month: '2026-12', after: null, limit: 9 })).items[0]).toMatchObject({ paymentMethod: 'CREDITO', cardId: null, installments: 1 });
  });
});

it('la migración 008 conserva los gastos a crédito anteriores como inmediatos', () => {
  const db = new DatabaseSync(':memory:');
  MIGRATIONS.slice(0, 7).forEach((m) => db.exec(m));
  db.exec("INSERT INTO users (id, username, password_hash, salt, iterations, algorithm, created_at) VALUES (1, 'ana', 'h', 's', 1, 'x', 0)");
  db.exec("INSERT INTO movements (user_id, type, amount_cents, local_date, description, payment_method, notes, created_at) VALUES (1, 'INGRESO', 500, '2026-12-01', '', 'CREDITO', '', 0)");
  db.exec(MIGRATIONS[7]);
  expect({ ...db.prepare('SELECT card_id, installments, receipt FROM movements').get() }).toEqual({ card_id: null, installments: 1, receipt: null });
});
