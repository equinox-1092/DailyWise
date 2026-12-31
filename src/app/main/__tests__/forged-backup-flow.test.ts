/** Respaldos editados a mano: rachas que no cuadran entre meses. */
import type { Backup } from '@/app/features/backup/domain/backup-format';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

/** Cuenta abierta el 16 de diciembre, vista en marzo: tiene cerrados diciembre, enero y febrero. */
const withClosedMonths = async () => {
  const app = setupApp();
  const ana = (await app.auth.register('ana', 'clave1234')).id;
  const profile = await app.onboarding.completeSetup(ana, draftA);
  const [food] = await app.categoryCatalog.listCategories(ana);
  await app.budget.home(ana, profile);
  await app.movements.add(ana, expense(1_000, food.id));
  app.setDay('2027-01-10');
  await app.movements.add(ana, { ...expense(300_000, 0, '2027-01-10'), type: 'INGRESO', categoryId: null, necessity: null });
  await app.savings.setAside(ana, profile, 100_000);
  app.setDay('2027-03-05'); // pasado el margen: febrero ya cerró
  await app.streaks.summary(ana, profile);
  const backup = await app.backup.build(ana);
  return { app, ana, backup };
};

it('el respaldo real, con varios meses cerrados y una racha mensual, se comparte y se restaura', async () => {
  const { app, ana, backup } = await withClosedMonths();
  expect(backup.monthClosures.map((c) => c.savingsOutcome)).toEqual([null, 'CUMPLIDO', 'SIN_INGRESOS']);
  await app.backup.shareBackup(ana);
  await app.backup.restore(ana, JSON.stringify(backup));
  expect((await app.backup.build(ana)).monthClosures).toEqual(backup.monthClosures);
});

const forged: [string, (b: Backup) => void][] = [
  ['mejor racha menor que la racha', (b) => void Object.assign(b.monthClosures[1], { dailyStreakEnd: 9, dailyBestEnd: 8 })],
  ['más días de racha de los que caben desde el mes anterior', (b) => void Object.assign(b.monthClosures[2], { dailyStreakEnd: 60, dailyBestEnd: 60 })],
  ['racha mensual sin meses cumplidos', (b) => void Object.assign(b.monthClosures[2], { monthlyStreakEnd: 3, monthlyBestEnd: 3 })],
  ['mejor racha mensual inventada', (b) => void Object.assign(b.monthClosures[0], { monthlyBestEnd: 5 })],
];
it.each(forged)('rechaza: %s', async (_name, edit) => {
  const { app, ana, backup } = await withClosedMonths();
  const copy = JSON.parse(JSON.stringify(backup)) as Backup;
  edit(copy);
  await expect(app.backup.restore(ana, JSON.stringify(copy))).rejects.toMatchObject({ code: 'RESPALDO_INVALIDO' });
  expect((await app.backup.build(ana)).monthClosures).toEqual(backup.monthClosures);
});
