import type { StoredCredentials, User } from './user';

export interface UserRepository {
  findByUsername(username: string): Promise<(User & { credentials: StoredCredentials }) | null>;
  findById(id: number): Promise<User | null>;
  updateCredentials(id: number, credentials: StoredCredentials): Promise<void>;
  /** Borra la cuenta. Sus datos se borran antes (ver AuthDeps.clearUserData). */
  remove(id: number): Promise<void>;
  create(username: string, credentials: StoredCredentials): Promise<User>;
}
