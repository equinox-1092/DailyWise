import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import type { StoredCredentials } from '../domain/user';
import type { UserRepository } from '../domain/user-repository';

export interface PasswordHasher {
  hash(password: string): Promise<StoredCredentials>;
  verify(password: string, stored: StoredCredentials): Promise<boolean>;
}

export interface SessionStore {
  load(): Promise<number | null>;
  save(userId: number): Promise<void>;
  clear(): Promise<void>;
}

export interface AuthDeps {
  clock: Clock;
  uow: UnitOfWork;
  hasher: PasswordHasher;
  session: SessionStore;
  users: UserRepository;
  /** Borra todos los datos del usuario en los demás contextos. Lo provee la raíz de composición. */
  clearUserData: (userId: number) => Promise<void>;
}
