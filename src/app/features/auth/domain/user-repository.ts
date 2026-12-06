import type { StoredCredentials, User } from './user';

export interface UserRepository {
  findByUsername(username: string): Promise<(User & { credentials: StoredCredentials }) | null>;
  findById(id: number): Promise<User | null>;
  create(username: string, credentials: StoredCredentials): Promise<User>;
}
