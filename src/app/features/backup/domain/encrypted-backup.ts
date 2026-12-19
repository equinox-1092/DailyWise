import { z } from 'zod';
import { DomainError } from '@/app/shared/domain/errors';

/** Sobre de un respaldo con contraseña: el respaldo JSON completo va cifrado en `data`. Todo en base64. */
export const ENCRYPTED_FORMAT = 'dailywise-respaldo-cifrado';
export const BACKUP_PASSWORD_MIN = 8;

const base64 = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/);

/** Los parámetros de la clave son fijos por versión: un archivo no puede pedir más memoria o pasadas. */
const envelopeSchema = z.strictObject({
  format: z.literal(ENCRYPTED_FORMAT),
  version: z.literal(1),
  salt: base64,
  iv: base64,
  tag: base64,
  data: base64,
});

export type Sealed = Pick<z.infer<typeof envelopeSchema>, 'salt' | 'iv' | 'tag' | 'data'>;

export const isEncrypted = (raw: unknown): boolean => (raw as { format?: unknown } | null)?.format === ENCRYPTED_FORMAT;

export const wrapSealed = (s: Sealed): string => JSON.stringify({ format: ENCRYPTED_FORMAT, version: 1, ...s });

export const parseSealed = (raw: unknown): Sealed => {
  const parsed = envelopeSchema.safeParse(raw);
  if (!parsed.success) throw new DomainError('RESPALDO_INVALIDO', 'archivo cifrado');
  return parsed.data;
};
