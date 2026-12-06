import { DomainError } from '@/app/shared/domain/errors';
import { assertPasswordStrength, normalizeUsername, type User } from '@/app/features/auth/domain/user';
import type { AuthDeps } from './ports';

export const makeAuth = ({ users, hasher, session }: AuthDeps) => ({
  async register(rawUsername: string, password: string): Promise<User> {
    const username = normalizeUsername(rawUsername);
    assertPasswordStrength(password);
    if (await users.findByUsername(username)) throw new DomainError('USUARIO_EXISTE', 'usuario');
    const user = await users.create(username, await hasher.hash(password));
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

  async restore(): Promise<User | null> {
    const userId = await session.load();
    if (userId === null) return null;
    const user = await users.findById(userId);
    if (!user) await session.clear();
    return user;
  },
});
