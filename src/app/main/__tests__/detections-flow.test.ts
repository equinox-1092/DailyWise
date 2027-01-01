import { PAYMENT_APPS } from '@/app/features/detections/domain/parsers/sources';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';
import { draftA, expense, limaNoon, setupApp } from './test-app';

const YAPE = PAYMENT_APPS[0].packageName;
const BANK = PAYMENT_APPS[1].packageName;
const MIN = 60_000;
const NOON = limaNoon('2026-12-16');

const start = async () => {
  const app = setupApp();
  const ana = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(ana.id, draftA);
  await app.detections.enable(ana.id);
  app.advance(60 * MIN);
  const [food] = await app.categoryCatalog.listCategories(ana.id);
  /** `at`: minutos después de activar. */
  const notify = (text: string, at = 1, packageName = YAPE) => app.detections.process({ packageName, title: 'Aviso', text, postedAt: NOON + at * MIN });
  const list = () => app.detections.list(ana.id);
  return { app, ana, profile, food, notify, list };
};
const SPENT = 'Yapeaste S/ 15.00 a Bodega Rosa.';

describe('detectar', () => {
  it('guarda solo lo extraído, nunca el texto', async () => {
    const { app, ana, notify, list } = await start();
    expect(await notify(`${SPENT} Operación secreta 777`)).toBe(true);
    const [{ pending, draft }] = await list();
    expect(pending).toMatchObject({ source: 'YAPE', amountCents: 1_500, type: 'GASTO', counterparty: 'Bodega Rosa', notifiedAt: NOON + MIN });
    expect(draft).toMatchObject({ date: '2026-12-16', paymentMethod: 'YAPE_PLIN', categoryId: null, necessity: null });
    expect(JSON.stringify(await app.db.getAllAsync('SELECT * FROM pending_movements'))).not.toContain('secreta');
    expect(await app.detections.summary(ana.id)).toEqual({ count: 1, totalCents: 1_500 });
  });

  it('ignora lo que no es un pago, otras apps, las apagadas y lo anterior a activarla', async () => {
    const { app, ana, notify } = await start();
    expect(await notify('Promo: gana hasta S/ 100.00')).toBe(false);
    expect(await notify(SPENT, 1, 'com.whatsapp')).toBe(false);
    expect(await notify(SPENT, -1)).toBe(false);
    await app.detections.setApp(ana.id, YAPE, false);
    expect(await notify(SPENT)).toBe(false);
    expect(await notify('Pagaste S/ 15.00 en Tienda.', 1, BANK)).toBe(true);
  });

  it('está desactivada por defecto', async () => {
    const app = setupApp();
    const { id } = await app.auth.register('ana', 'clave1234');
    expect(await app.detections.status(id)).toMatchObject({ enabled: false });
    await app.detections.sync(id);
    expect(app.phone.allowed).toEqual([]);
    expect(await app.detections.process({ packageName: YAPE, title: '', text: SPENT, postedAt: NOON })).toBe(false);
  });

  it('sin sesión no guarda nada y el teléfono deja de leer', async () => {
    const { app, notify, list } = await start();
    expect(app.phone.allowed).toContain(YAPE);
    await app.auth.logout();
    await app.detections.sync(null);
    expect(app.phone.allowed).toEqual([]);
    expect(await notify(SPENT)).toBe(false);
    expect(await list()).toEqual([]);
  });

  it('al abrir la app recupera lo que sigue en la barra, una sola vez y sin revivir lo resuelto', async () => {
    const { app, ana, food, list } = await start();
    const bar = (text: string, at: number) => ({ packageName: YAPE, title: '', text, postedAt: NOON + at * MIN });
    app.phone.active = [bar(SPENT, 1), bar('Yapeaste S/ 7.00 a Kiosko.', 2)];
    expect(await app.detections.catchUp(ana.id)).toBe(2);
    const [kiosk, shop] = await list();
    await app.detections.discard(ana.id, [kiosk.pending.id]);
    await app.detections.confirm(ana.id, shop.pending.id, { ...shop.draft, categoryId: food.id, necessity: 'NECESARIO' });
    expect(await app.detections.catchUp(ana.id)).toBe(0);
    app.phone.granted = false;
    app.phone.active = [bar('Yapeaste S/ 9.00 a Otro.', 3)];
    expect(await app.detections.catchUp(ana.id)).toBe(0);
  });
});

it('un aviso de seguridad se descarta sin dejar rastro en la base de datos ni en los registros', async () => {
  const { app, ana, notify } = await start();
  const dump = async () => {
    const tables = await app.db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
    return JSON.stringify(await Promise.all(tables.map(({ name }) => app.db.getAllAsync(`SELECT * FROM "${name}"`))));
  };
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => undefined));
  const before = await dump();
  const texts = [
    'Tu código de verificación es 483920.',
    'Nuevo inicio de sesión desde un dispositivo nuevo.',
    'Alerta de seguridad: cambiaste tu contraseña.',
    'Yapeaste S/ 15.00 a Bodega Rosa. Código 777',
    'Yapeaste S/ 15.00 a Bodega Rosa. 483920',
  ];
  for (const text of texts) expect(await notify(text)).toBe(false);
  app.phone.active = texts.map((text) => ({ packageName: YAPE, title: '', text, postedAt: NOON + MIN }));
  expect(await app.detections.catchUp(ana.id)).toBe(0);
  expect(await dump()).toBe(before);
  logs.forEach((log) => {
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('duplicados', () => {
  it('el mismo aviso otra vez se ignora; el mismo monto minutos después se marca', async () => {
    const { notify, list } = await start();
    await notify(SPENT, 1);
    expect(await notify(SPENT, 1)).toBe(false);
    expect(await notify(SPENT, 1.9)).toBe(false);
    expect(await notify(SPENT, 6)).toBe(true);
    expect((await list()).map((i) => i.pending.possibleDuplicate)).toEqual([true, false]);
  });

  it('marca el mismo pago avisado por Yape y por el banco, no un ingreso del mismo monto ni uno de más de 10 minutos', async () => {
    const { notify, list } = await start();
    await notify(SPENT, 1);
    await notify('Recibiste S/ 15.00 de Ana Prueba.', 2);
    await notify('Consumo por S/ 15.00 en Bodega.', 3, BANK);
    await notify(SPENT, 14);
    expect((await list()).map((i) => i.pending.possibleDuplicate)).toEqual([false, true, false, false]);
  });

  it('avisa de un movimiento manual con el mismo monto y fecha', async () => {
    const { app, ana, food, notify, list } = await start();
    await notify(SPENT);
    const [{ draft }] = await list();
    const ready = { ...draft, categoryId: food.id, necessity: 'NECESARIO' as const };
    expect(await app.detections.similar(ana.id, ready)).toBeNull();
    const manual = await app.movements.add(ana.id, expense(1_500, food.id));
    expect(await app.detections.similar(ana.id, ready)).toMatchObject({ id: manual.id });
    expect(await app.detections.similar(ana.id, draft)).toBeNull(); // incompleto
  });
});

describe('confirmar y descartar', () => {
  it('un pendiente no cambia presupuesto, totales ni racha; confirmado cuenta como uno manual', async () => {
    const { app, ana, profile, food, notify, list } = await start();
    const numbers = async () => ({
      home: await app.budget.home(ana.id, profile),
      month: await app.movements.monthTotals(ana.id, '2026-12'),
      streak: await app.streaks.summary(ana.id, profile),
      goals: await app.goals.list(ana.id),
    });
    const before = await numbers();
    await notify(SPENT);
    expect(await numbers()).toEqual(before);

    const [{ pending, draft }] = await list();
    const { movement, undo } = await app.detections.confirm(ana.id, pending.id, { ...draft, categoryId: food.id, necessity: 'OPCIONAL' });
    expect(movement).toMatchObject({ type: 'GASTO', amountCents: 1_500, description: '', place: 'Bodega Rosa', paymentMethod: 'YAPE_PLIN' });
    expect((await app.movements.monthTotals(ana.id, '2026-12')).expenseCents).toBe(before.month.expenseCents + 1_500);
    expect(await list()).toEqual([]);
    expect(await app.db.getAllAsync('SELECT counterparty, reason, status FROM pending_movements')).toEqual([{ counterparty: null, reason: null, status: 'CONFIRMADO' }]);

    await undo();
    expect((await numbers()).month).toEqual(before.month);
    const [again] = await list();
    expect(again.pending.counterparty).toBe('Bodega Rosa');
    // Tras deshacer, confirmar crea un movimiento nuevo: no devuelve el eliminado.
    const second = await app.detections.confirm(ana.id, pending.id, { ...draft, categoryId: food.id, necessity: 'OPCIONAL' });
    expect(second.movement.id).not.toBe(movement.id);
    expect((await app.movements.monthTotals(ana.id, '2026-12')).expenseCents).toBe(before.month.expenseCents + 1_500);
  });

  it('usa las mismas validaciones que un registro manual y conserva el pendiente si fallan', async () => {
    const { app, ana, food, notify, list } = await start();
    await notify(SPENT);
    const [{ pending, draft }] = await list();
    const ready = { ...draft, categoryId: food.id, necessity: 'NECESARIO' as const };
    const confirm = (patch: object) => app.detections.confirm(ana.id, pending.id, { ...ready, ...patch });
    await expect(confirm({ categoryId: null })).rejects.toMatchObject({ code: 'FALTAN_DATOS' });
    await expect(confirm({ type: null })).rejects.toMatchObject({ code: 'FALTAN_DATOS' });
    await expect(confirm({ categoryId: 9_999 })).rejects.toMatchObject({ code: 'CATEGORIA_NO_DISPONIBLE' });
    await expect(confirm({ amountCents: 100_000_001 })).rejects.toMatchObject({ code: 'MONTO_MUY_ALTO' });
    await expect(confirm({ date: '2026-12-17' })).rejects.toMatchObject({ code: 'FECHA_FUTURA' });
    await expect(confirm({ notes: 'x'.repeat(501) })).rejects.toMatchObject({ code: 'TEXTO_MUY_LARGO' });
    expect(await list()).toHaveLength(1);
  });

  it('confirmar dos veces a la vez, o tras cerrarse la app a medias, crea un solo movimiento', async () => {
    const { app, ana, food, notify, list } = await start();
    await notify(SPENT);
    const [{ pending, draft }] = await list();
    const ready = { ...draft, categoryId: food.id, necessity: 'NECESARIO' as const };
    await Promise.allSettled([app.detections.confirm(ana.id, pending.id, ready), app.detections.confirm(ana.id, pending.id, ready)]);
    // La app murió entre guardar el movimiento y cerrar el pendiente.
    await app.db.runAsync("UPDATE pending_movements SET status = 'PENDIENTE', resolved_at = NULL");
    await app.detections.confirm(ana.id, pending.id, ready);
    expect((await app.movements.page(ana.id, { month: '2026-12', limit: 10 })).items).toHaveLength(1);
  });

  it('sugiere lo elegido la última vez con la misma contraparte, salvo categorías archivadas', async () => {
    const { app, ana, food, notify, list } = await start();
    await app.movements.add(ana.id, { ...expense(900, food.id), description: 'bodega rosa', necessity: 'OPCIONAL', paymentMethod: 'DEBITO' });
    await notify(SPENT);
    expect((await list())[0].draft).toMatchObject({ categoryId: food.id, necessity: 'OPCIONAL', paymentMethod: 'DEBITO' });
    await app.categoryCatalog.setCategoryArchived(ana.id, food.id, true);
    expect((await list())[0].draft.categoryId).toBeNull();
  });

  it('un ingreso se confirma sin categoría ni necesidad', async () => {
    const { app, ana, notify, list } = await start();
    await notify('Recibiste S/ 20.00 de Luis Ejemplo.');
    const [{ pending, draft }] = await list();
    expect((await app.detections.confirm(ana.id, pending.id, draft)).movement).toMatchObject({ type: 'INGRESO', categoryId: null, necessity: null });
  });

  it('descarta varios y los recupera al deshacer', async () => {
    const { app, ana, notify, list } = await start();
    await notify(SPENT, 1);
    await notify('Yapeaste S/ 7.00 a Kiosko.', 2);
    const before = await list();
    const { undo } = await app.detections.discard(ana.id, before.map((i) => i.pending.id));
    expect(await list()).toEqual([]);
    await undo();
    expect((await list()).map((i) => i.pending.counterparty)).toEqual(['Kiosko', 'Bodega Rosa']);
    await expect(app.detections.discard(ana.id, [999])).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
  });

  it('marca los de más de 30 días y olvida la huella de los resueltos', async () => {
    const { app, ana, notify, list } = await start();
    await notify(SPENT, 1);
    await notify('Yapeaste S/ 7.00 a Kiosko.', 2);
    await app.detections.discard(ana.id, [(await list())[0].pending.id]);
    app.setDay('2027-01-20');
    expect((await list()).map((i) => i.old)).toEqual([true]);
    await app.detections.purge();
    expect(await app.db.getAllAsync('SELECT status FROM pending_movements')).toEqual([{ status: 'PENDIENTE' }]);
  });

  it('aparece en Avisos hasta que se resuelve', async () => {
    const { app, ana, profile, notify, list } = await start();
    await notify(SPENT);
    const [{ pending }] = await list();
    const keys = async () => (await app.inbox.list(ana.id, profile)).map((n) => n.key);
    expect(await keys()).toEqual([`detectado-${pending.id}`]);
    await app.detections.discard(ana.id, [pending.id]);
    expect(await keys()).toEqual([]);
  });
});

describe('aislamiento y borrado', () => {
  it('un usuario no ve ni toca los pendientes de otro', async () => {
    const { app, food, notify, list } = await start();
    await notify(SPENT);
    const [{ pending, draft }] = await list();
    const eva = await app.auth.register('eva', 'clave1234');
    expect(await app.detections.list(eva.id)).toEqual([]);
    expect(await app.detections.summary(eva.id)).toEqual({ count: 0, totalCents: 0 });
    const ready = { ...draft, categoryId: food.id, necessity: 'NECESARIO' as const };
    await expect(app.detections.confirm(eva.id, pending.id, ready)).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
    await expect(app.detections.discard(eva.id, [pending.id])).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
    expect(await notify(SPENT, 3)).toBe(false); // la sesión es de eva, que no la activó
    expect(await list()).toHaveLength(1);
  });

  it('desactivar conserva o borra según se pida; borrar la cuenta borra todo', async () => {
    const { app, ana, notify, list } = await start();
    await notify(SPENT);
    await app.detections.disable(ana.id, false);
    expect(await list()).toHaveLength(1);
    expect(await notify(SPENT, 5)).toBe(false);
    await app.detections.disable(ana.id, true);
    expect(await app.db.getAllAsync('SELECT * FROM pending_movements')).toEqual([]);
    await app.detections.enable(ana.id);
    await app.auth.deleteAccount(ana.id);
    expect(await app.db.getAllAsync('SELECT * FROM detection_settings')).toEqual([]);
  });

  it('los pendientes no van en el respaldo', async () => {
    const { app, ana, notify } = await start();
    await notify(SPENT);
    await app.backup.shareBackup(ana.id);
    expect(app.shared[0].content).not.toContain('Bodega Rosa');
  });

  it('un texto con SQL se guarda como texto', async () => {
    const { notify, list } = await start();
    await notify("Yapeaste S/ 5.00 a x'); DROP TABLE movements");
    expect((await list())[0].pending.counterparty).toBe("x')");
  });
});

it('la migración 006 conserva los datos y la base rechaza pendientes inválidos', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  MIGRATIONS.slice(0, 5).forEach((m) => db.exec(m));
  db.exec("INSERT INTO users VALUES (1, 'ana', 'h', 's', 1, 'a', 1); INSERT INTO movements (id, user_id, type, amount_cents, local_date, payment_method, created_at) VALUES (3, 1, 'INGRESO', 500, '2026-01-05', 'EFECTIVO', 1)");
  MIGRATIONS.slice(5).forEach((m) => db.exec(m));
  expect(db.prepare('SELECT id FROM movements').all()).toHaveLength(1);

  const valid = { user_id: 1, source: 'YAPE', type: null as string | null, amount_cents: 100 as number | string, notified_at: 1, fingerprint: 'a'.repeat(64), status: 'PENDIENTE', counterparty: null as string | null };
  const insert = (patch: Partial<typeof valid>) => {
    const row = { ...valid, ...patch };
    db.prepare(`INSERT INTO pending_movements (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => '?').join()})`).run(...Object.values(row));
  };
  insert({});
  for (const bad of [{ user_id: 2 }, { source: 'OTRO' }, { type: 'X' }, { amount_cents: 0 }, { amount_cents: 1.5 }, { amount_cents: 'x' }, { amount_cents: 100_000_001 }, { fingerprint: 'a' }, { status: 'CONFIRMADO' }, { counterparty: '' }, { counterparty: 'x'.repeat(61) }, {}]) {
    expect(() => insert({ notified_at: 2, ...bad, ...(Object.keys(bad).length === 0 && { notified_at: 1 }) })).toThrow();
  }
});
