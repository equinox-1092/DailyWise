import type { UnitOfWork } from '@/app/shared/application/ports';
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

/** Fallos seguidos por usuario (0 si no hay). Sobrevive al cierre de la app. */
export interface AttemptStore {
  load(name: string): Promise<number>;
  save(name: string, fails: number): Promise<void>;
  clear(name: string): Promise<void>;
}

export interface AuthDeps {
  /** Milisegundos que solo avanzan: cambiar la hora del teléfono no los mueve. */
  uptime: () => number;
  uow: UnitOfWork;
  hasher: PasswordHasher;
  session: SessionStore;
  attempts: AttemptStore;
  users: UserRepository;
  /** Borra todos los datos del usuario en los demás contextos. Lo provee la raíz de composición. */
  clearUserData: (userId: number) => Promise<void>;
}
