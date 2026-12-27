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

/** Huella (o rostro, si Android lo considera igual de seguro). Solo abre lo que ya tiene sesión: no reemplaza a la contraseña. */
export interface Biometrics {
  /** El teléfono la tiene y hay al menos una registrada. */
  available(): Promise<boolean>;
  /** Muestra el diálogo del sistema. false si falla o se cancela. */
  confirm(message: string, cancel: string): Promise<boolean>;
}

/** Foto de perfil, en la carpeta privada de la app. Qué cuenta usa cada archivo se guarda en las preferencias. */
export interface ProfilePhotoStore {
  /** Toma o elige una foto, la recorta en cuadrado y la guarda. Devuelve su nombre; null si se cancela. */
  pick(from: 'camara' | 'galeria'): Promise<string | null>;
  uri(name: string): string;
  /** Borra las que no están en `used`. */
  keepOnly(used: ReadonlySet<string>): void;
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
