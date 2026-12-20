import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import type { Attempts } from '../domain/attempts';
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

/** Contraseñas equivocadas por usuario. Sobrevive al cierre de la app. */
export interface AttemptStore {
  load(username: string): Promise<Attempts | null>;
  save(username: string, attempts: Attempts): Promise<void>;
  clear(username: string): Promise<void>;
}

export interface AuthDeps {
  clock: Clock;
  uow: UnitOfWork;
  hasher: PasswordHasher;
  session: SessionStore;
  attempts: AttemptStore;
  users: UserRepository;
  /** Borra todos los datos del usuario en los demás contextos. Lo provee la raíz de composición. */
  clearUserData: (userId: number) => Promise<void>;
}
