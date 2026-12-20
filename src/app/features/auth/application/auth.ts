import { DomainError } from '@/app/shared/domain/errors';
import { remainingWait } from '@/app/features/auth/domain/attempts';
import { assertPasswordStrength, normalizeUsername, type User, USERNAME_RE } from '@/app/features/auth/domain/user';
import type { AuthDeps } from './ports';

export const makeAuth = ({ users, hasher, session, attempts, clock, uow, clearUserData }: AuthDeps) => {
  /** Comprueba una contraseña con freno: tras varios fallos seguidos hay que esperar, cada vez más. */
  const checkPassword = async (username: string, verify: () => Promise<boolean>): Promise<boolean> => {
    const now = clock.now();
    const saved = await attempts.load(username);
    // Si el reloj retrocedió, la espera cuenta desde ahora: no se salta ni dura años.
    const last = { fails: saved?.fails ?? 0, at: Math.min(saved?.at ?? now, now) };
    if (remainingWait(last, now) > 0) {
      await attempts.save(username, last);
      throw new DomainError('DEMASIADOS_INTENTOS');
    }
    // Se anota antes de comprobar: cerrar la app a la mitad no regala un intento.
    await attempts.save(username, { fails: last.fails + 1, at: now });
    if (!(await verify())) return false;
    await attempts.clear(username);
    return true;
  };

  return {
    async register(rawUsername: string, password: string): Promise<User> {
      const username = normalizeUsername(rawUsername);
      assertPasswordStrength(password);
      if (await users.findByUsername(username)) throw new DomainError('USUARIO_EXISTE', 'usuario');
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
      // Mismo error (y mismo freno) si no existe o si la contraseña es incorrecta: no revela qué usuarios existen.
      if (!USERNAME_RE.test(username)) throw new DomainError('CREDENCIALES_INVALIDAS');
      const found = await users.findByUsername(username);
      const ok = await checkPassword(username, async () => found !== null && (await hasher.verify(password, found.credentials)));
      if (!found || !ok) throw new DomainError('CREDENCIALES_INVALIDAS');
      await session.save(found.id);
      return { id: found.id, username: found.username };
    },

    logout: () => session.clear(),

    async changePassword(user: User, current: string, next: string): Promise<void> {
      const found = await users.findByUsername(user.username);
      if (!found || !(await checkPassword(found.username, () => hasher.verify(current, found.credentials)))) throw new DomainError('CONTRASENA_ACTUAL', 'actual');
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
