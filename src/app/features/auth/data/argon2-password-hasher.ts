import { argon2, randomBytes, timingSafeEqual } from 'react-native-quick-crypto';
import type { PasswordHasher } from '@/app/features/auth/application/ports';
import type { StoredCredentials } from '@/app/features/auth/domain/user';

/**
 * Argon2id (RFC 9106), primera recomendación de OWASP para contraseñas.
 * Parámetros mínimos de OWASP: 19 MiB de memoria, 2 pasadas, paralelismo 1.
 * Se ejecuta en código nativo (fuera del hilo de JS) con un salt aleatorio de 16 bytes.
 */
const MEMORY_KIB = 19_456;
const PASSES = 2;
const PARALLELISM = 1;
const TAG_BYTES = 32;
const SALT_BYTES = 16;

const encodeAlgorithm = (memory: number, parallelism: number) => `argon2id;m=${memory};p=${parallelism}`;

const decodeAlgorithm = (algorithm: string): { memory: number; parallelism: number } => {
  const match = /^argon2id;m=(\d+);p=(\d+)$/.exec(algorithm);
  if (!match) throw new Error(`Algoritmo de contraseña no soportado: ${algorithm}`);
  return { memory: Number(match[1]), parallelism: Number(match[2]) };
};

const derive = (password: string, saltHex: string, passes: number, memory: number, parallelism: number) =>
  new Promise<Uint8Array>((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: password,
        nonce: fromHex(saltHex),
        memory,
        passes,
        parallelism,
        tagLength: TAG_BYTES,
      },
      (err, result) => (err ? reject(err) : resolve(new Uint8Array(result))),
    );
  });

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const fromHex = (hex: string): Uint8Array => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));

export const argon2PasswordHasher: PasswordHasher = {
  async hash(password: string): Promise<StoredCredentials> {
    const salt = toHex(new Uint8Array(randomBytes(SALT_BYTES)));
    const tag = await derive(password, salt, PASSES, MEMORY_KIB, PARALLELISM);
    return { hash: toHex(tag), salt, iterations: PASSES, algorithm: encodeAlgorithm(MEMORY_KIB, PARALLELISM) };
  },

  async verify(password: string, stored: StoredCredentials): Promise<boolean> {
    const { memory, parallelism } = decodeAlgorithm(stored.algorithm);
    const tag = await derive(password, stored.salt, stored.iterations, memory, parallelism);
    const expected = fromHex(stored.hash);
    // Comparación en tiempo constante: no filtra cuántos bytes coinciden.
    return tag.length === expected.length && timingSafeEqual(tag, expected);
  },
};
