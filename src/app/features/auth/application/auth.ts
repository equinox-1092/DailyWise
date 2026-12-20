import { DomainError } from '@/app/shared/domain/errors';
import { assertPasswordStrength, normalizeUsername, type User } from '@/app/features/auth/domain/user';
import type { AuthDeps } from './ports';

export const makeAuth = ({ users, hasher, session, uow, clearUserData }: AuthDeps) => ({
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
    await session.save(user.id);
    return user;
  },

  async login(rawUsername: string, password: string): Promise<User> {
    const found = await users.findByUsername(rawUsername.trim().toLowerCase());
    // Mismo error si no existe o si la contraseña es incorrecta: no revela qué usuarios existen.
    if (!found || !(await hasher.verify(password, found.credentials))) {
      throw new DomainError('CREDENCIALES_INVALIDAS');
    }
    await session.save(found.id);
    return { id: found.id, username: found.username };
  },

  logout: () => session.clear(),

  async changePassword(user: User, current: string, next: string): Promise<void> {
    const found = await users.findByUsername(user.username);
    if (!found || !(await hasher.verify(current, found.credentials))) throw new DomainError('CONTRASENA_ACTUAL', 'actual');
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
});
