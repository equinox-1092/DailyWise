/** De la foto de una boleta al borrador, y del borrador al movimiento, contra SQLite real. */
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const photo = (...rows: string[]) => ({
  width: 900,
  height: 1200,
  lines: rows.map((text, i) => ({ text, x: 40, y: i * 30, width: 400, height: 20, angle: 0 })),
});
const LUNCH = photo('BODEGA ROSITA', 'R.U.C. 20512345678', 'Fecha: 01/12/2026', 'TOTAL S/ 14.00');

const withProfile = async () => {
  const app = setupApp();
  const ana = await app.auth.register('ana', 'clave1234');
  await app.onboarding.completeSetup(ana.id, draftA);
  const [food, transport] = await app.categoryCatalog.listCategories(ana.id);
  return { app, ana, food, transport };
};
const never = () => undefined;

it('en un lugar conocido repite la categoría y el método de la última vez, y no guarda nada solo', async () => {
  const { app, ana, transport } = await withProfile();
  app.phone.photoText = LUNCH;
  const first = await app.scan.take(ana.id, 'camara', never);
  const place = first!.scan!.draft.description;
  expect(first!.scan).toMatchObject({ known: false, doubts: ['categoria', 'metodo'], draft: { type: 'GASTO', amountCents: 1_400, date: '2026-12-01', receipt: 'escaneada.webp' } });
  expect((await app.movements.monthTotals(ana.id, '2026-12')).expenseCents).toBe(0);

  await app.movements.add(ana.id, { ...expense(900, transport.id), description: place, paymentMethod: 'YAPE_PLIN', necessity: 'OPCIONAL' });
  const again = await app.scan.take(ana.id, 'camara', never);
  expect(again!.scan).toMatchObject({ known: true, doubts: ['metodo'], draft: { categoryId: transport.id, paymentMethod: 'YAPE_PLIN', necessity: 'OPCIONAL' } });
});

it('avisa de uno igual ya anotado y el borrador se guarda como cualquier gasto', async () => {
  const { app, ana } = await withProfile();
  app.phone.photoText = LUNCH;
  const { draft } = (await app.scan.take(ana.id, 'galeria', never))!.scan!;
  expect(await app.scan.similar(ana.id, draft)).toBeNull();
  await app.movements.add(ana.id, draft);
  expect(await app.scan.similar(ana.id, draft)).toMatchObject({ amountCents: 1_400, receipt: 'escaneada.webp' });
});

it('si no hay ningún monto conserva la foto y no inventa un borrador', async () => {
  const { app, ana } = await withProfile();
  app.phone.photoText = photo('borroso');
  const names: string[] = [];
  expect(await app.scan.take(ana.id, 'camara', (name) => names.push(name))).toEqual({ photo: 'escaneada.webp', scan: null });
  expect(names).toEqual(['escaneada.webp']);
});
