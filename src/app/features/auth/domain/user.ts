import { DomainError } from '@/app/shared/domain/errors';

export interface User {
  id: number;
  username: string;
}

/** Credenciales guardadas. La contraseña nunca se guarda ni se exporta. */
export interface StoredCredentials {
  hash: string;
  salt: string;
  iterations: number;
  algorithm: string;
}

export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,30}$/;
export const PASSWORD_MIN = 8;

export const normalizeUsername = (raw: string): string => {
  const username = raw.trim().toLowerCase();
  if (!USERNAME_RE.test(username)) throw new DomainError('USUARIO_INVALIDO', 'usuario');
  return username;
};

export const assertPasswordStrength = (password: string): void => {
  const hasLetter = /[a-zA-ZñÑ]/.test(password);
  const hasDigit = /\d/.test(password);
  if (password.length < PASSWORD_MIN || !hasLetter || !hasDigit) {
    throw new DomainError('CONTRASENA_DEBIL', 'contrasena');
  }
};
