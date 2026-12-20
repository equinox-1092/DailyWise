/** Freno a quien prueba contraseñas o nombres: al entrar, al cambiar la contraseña y al crear cuenta. */
import { waitAfter } from '@/app/features/auth/domain/attempts';
import { setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const SECOND = 1_000;
const LOCKED = { code: 'DEMASIADOS_INTENTOS' };
const WRONG = { code: 'CREDENCIALES_INVALIDAS' };

const withAna = async () => {
  const app = setupApp();
  const ana = await app.auth.register('ana', 'clave1234');
  const failLogin = async (times: number, username = 'ana') => {
    for (let i = 0; i < times; i += 1) await expect(app.auth.login(username, `mala${i}xyz`)).rejects.toMatchObject(WRONG);
  };
  return { app, ana, failLogin };
};

it('la espera empieza al quinto fallo y nunca pasa de un minuto', () => {
  expect([0, 4, 5, 6, 5_000].map(waitAfter)).toEqual([0, 0, 30 * SECOND, 60 * SECOND, 60 * SECOND]);
});

it('tras cinco fallos no entra ni con la correcta; pasada la espera, sí', async () => {
  const { app, ana, failLogin } = await withAna();
  await failLogin(5);
  await expect(app.auth.login('ana', 'clave1234')).rejects.toMatchObject(LOCKED);
  app.advance(29 * SECOND);
  await expect(app.auth.login(' ANA ', 'clave1234')).rejects.toMatchObject(LOCKED);
  app.advance(SECOND);
  await expect(app.auth.login('ana', 'clave1234')).resolves.toEqual(ana);
  // Entrar reinicia la cuenta.
  await failLogin(4);
  await expect(app.auth.login('ana', 'clave1234')).resolves.toEqual(ana);
});

it('cambiar la hora del teléfono no salta la espera ni la alarga', async () => {
  const { app, failLogin } = await withAna();
  await failLogin(5);
  for (const day of ['2030-01-01', '2026-12-01']) {
    app.setDay(day);
    await expect(app.auth.login('ana', 'clave1234')).rejects.toMatchObject(LOCKED);
  }
  app.advance(30 * SECOND);
  await expect(app.auth.login('ana', 'clave1234')).resolves.toMatchObject({ username: 'ana' });
});

it('cerrar la app a la fuerza no salta la espera: empieza de nuevo', async () => {
  const { app, failLogin } = await withAna();
  await failLogin(5);
  app.advance(29 * SECOND);
  const again = app.reopen();
  app.advance(29 * SECOND);
  await expect(again.auth.login('ana', 'clave1234')).rejects.toMatchObject(LOCKED);
  app.advance(SECOND);
  await expect(again.auth.login('ana', 'clave1234')).resolves.toMatchObject({ username: 'ana' });
});

it('por más que otro falle, el dueño espera un minuto como máximo', async () => {
  const { app, failLogin } = await withAna();
  await failLogin(5);
  for (let i = 0; i < 20; i += 1) {
    app.advance(60 * SECOND);
    await failLogin(1);
  }
  app.advance(60 * SECOND);
  await expect(app.auth.login('ana', 'clave1234')).resolves.toMatchObject({ username: 'ana' });
});

it('entrar con otra cuenta no reinicia los intentos ni la bloquea', async () => {
  const { app, failLogin } = await withAna();
  await app.auth.register('beto', 'clave1234');
  await failLogin(5);
  await expect(app.auth.login('beto', 'clave1234')).resolves.toMatchObject({ username: 'beto' });
  await expect(app.auth.login('ana', 'clave1234')).rejects.toMatchObject(LOCKED);
});

it('un usuario que no existe se frena igual, y crearlo después lo libera', async () => {
  const { app, failLogin } = await withAna();
  await failLogin(5, 'carla');
  await expect(app.auth.login('carla', 'x')).rejects.toMatchObject(LOCKED);
  await app.auth.register('carla', 'clave1234');
  await expect(app.auth.login('carla', 'clave1234')).resolves.toMatchObject({ username: 'carla' });
});

it('cambiar la contraseña usa el mismo freno', async () => {
  const { app, ana } = await withAna();
  for (let i = 0; i < 5; i += 1) await expect(app.auth.changePassword(ana, 'mala1234', 'nueva1234')).rejects.toMatchObject({ code: 'CONTRASENA_ACTUAL' });
  await expect(app.auth.changePassword(ana, 'clave1234', 'nueva1234')).rejects.toMatchObject(LOCKED);
  await expect(app.auth.login('ana', 'clave1234')).rejects.toMatchObject(LOCKED);
  app.advance(30 * SECOND);
  await app.auth.changePassword(ana, 'clave1234', 'nueva1234');
  await expect(app.auth.login('ana', 'nueva1234')).resolves.toEqual(ana);
});

it('crear cuenta no sirve para averiguar nombres: al quinto ocupado, espera para cualquiera', async () => {
  const { app } = await withAna();
  for (let i = 0; i < 5; i += 1) await expect(app.auth.register('ana', 'clave1234')).rejects.toMatchObject({ code: 'USUARIO_EXISTE' });
  for (const name of ['ana', 'libre']) await expect(app.auth.register(name, 'clave1234')).rejects.toMatchObject(LOCKED);
  app.advance(30 * SECOND);
  await expect(app.auth.register('libre', 'clave1234')).resolves.toMatchObject({ username: 'libre' });
});
