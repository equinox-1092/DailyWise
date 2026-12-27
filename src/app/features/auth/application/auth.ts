import { DomainError } from '@/app/shared/domain/errors';
import { waitAfter } from '@/app/features/auth/domain/attempts';
import { assertPasswordStrength, normalizeUsername, type User, USERNAME_RE } from '@/app/features/auth/domain/user';
import type { AuthDeps } from './ports';

/** Cuenta los nombres ocupados al crear cuenta. No choca con un usuario: esos tienen 3 caracteres o más. */
const REGISTER = '_';

export const makeAuth = ({ users, hasher, session, attempts, uptime, uow, clearUserData }: AuthDeps) => {
  const openedAt = uptime();
  const lastTry = new Map<string, number>();

  /**
   * Hace una comprobación con freno: tras varios fallos seguidos hay que esperar. El tiempo no sale del reloj del
   * teléfono, que se puede adelantar; por eso, al reabrir la app, la espera empieza de nuevo.
   */
  const attempt = async (name: string, check: () => Promise<boolean>): Promise<boolean> => {
    const fails = await attempts.load(name);
    if (uptime() - (lastTry.get(name) ?? openedAt) < waitAfter(fails)) throw new DomainError('DEMASIADOS_INTENTOS');
    // Se anota antes de comprobar: cerrar la app a la mitad no regala un intento.
    lastTry.set(name, uptime());
    await attempts.save(name, fails + 1);
    if (!(await check())) return false;
    await attempts.clear(name);
    return true;
  };

  return {
    async register(rawUsername: string, password: string): Promise<User> {
      const username = normalizeUsername(rawUsername);
      assertPasswordStrength(password);
      // Con freno: crear cuenta no sirve para averiguar, nombre por nombre, quién usa este teléfono.
      if (!(await attempt(REGISTER, async () => (await users.findByUsername(username)) === null))) throw new DomainError('USUARIO_EXISTE', 'usuario');
      const credentials = await hasher.hash(password);
      // Se mira otra vez: mientras se cifraba la clave pudo crearse el mismo usuario.
      const user = await uow.run(async () => {
        if (await users.findByUsername(username)) throw new DomainError('USUARIO_EXISTE', 'usuario');
        return users.create(username, credentials);
      });
      // Los fallos con ese nombre son de antes de que existiera esta cuenta.
      await attempts.clear(username);
      await session.save(user.id);
      return user;
    },

    async login(rawUsername: string, password: string): Promise<User> {
      const username = rawUsername.trim().toLowerCase();
      // Mismo error, freno y demora si no existe o si la contraseña es incorrecta: no revela qué usuarios existen.
      if (!USERNAME_RE.test(username)) throw new DomainError('CREDENCIALES_INVALIDAS');
      const found = await users.findByUsername(username);
      const ok = await attempt(username, () => (found ? hasher.verify(password, found.credentials) : hasher.hash(password).then(() => false)));
      if (!found || !ok) throw new DomainError('CREDENCIALES_INVALIDAS');
      await session.save(found.id);
      return { id: found.id, username: found.username };
    },

    logout: () => session.clear(),

    /** Recuerda la sesión al reabrir la app. La huella la necesita: sin sesión guardada no hay qué abrir. */
    keepSession: (userId: number) => session.save(userId),

    /** Si la app entrará sola a esta cuenta al reabrirse. */
    sessionKept: async (userId: number): Promise<boolean> => (await session.load()) === userId,

    async changePassword(user: User, current: string, next: string): Promise<void> {
      const found = await users.findByUsername(user.username);
      if (!found || !(await attempt(found.username, () => hasher.verify(current, found.credentials)))) throw new DomainError('CONTRASENA_ACTUAL', 'actual');
      assertPasswordStrength(next);
      const credentials = await hasher.hash(next);
      await uow.run(() => users.updateCredentials(user.id, credentials));
    },

    /** Borra la cuenta y todos sus datos en una sola transacción. No se puede deshacer. */
    async deleteAccount(userId: number): Promise<void> {
      await uow.run(async () => {
        await clearUserData(userId);
        await users.remove(userId);
      });
      await session.clear();
    },

    async restore(): Promise<User | null> {
      const userId = await session.load();
      if (userId === null) return null;
      const user = await users.findById(userId);
      if (!user) await session.clear();
      return user;
    },
  };
};
