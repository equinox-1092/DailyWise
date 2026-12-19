import { argon2, Buffer, createCipheriv, createDecipheriv, randomBytes } from 'react-native-quick-crypto';
import type { BackupCipher } from '@/app/features/backup/application/ports';

/**
 * AES-256-GCM con clave derivada por Argon2id (19 MiB, 2 pasadas: mínimos de OWASP).
 * GCM autentica: con otra contraseña o un archivo alterado, `final()` lanza y no se restaura nada.
 * Parámetros fijos de la versión 1 del sobre: cambiarlos exige subir la versión.
 */
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;

const deriveKey = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => {
    argon2('argon2id', { message: password, nonce: salt, memory: 19_456, passes: 2, parallelism: 1, tagLength: KEY_BYTES }, (err, key) =>
      err ? reject(err) : resolve(Buffer.from(key)),
    );
  });

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

export const aesBackupCipher: BackupCipher = {
  async encrypt(text, password) {
    const salt = Buffer.from(randomBytes(SALT_BYTES));
    const iv = Buffer.from(randomBytes(IV_BYTES));
    const cipher = createCipheriv('aes-256-gcm', await deriveKey(password, salt), iv);
    const data = Buffer.concat([Buffer.from(cipher.update(Buffer.from(text, 'utf8'))), Buffer.from(cipher.final())]);
    return { salt: b64(salt), iv: b64(iv), tag: b64(cipher.getAuthTag()), data: b64(data) };
  },

  async decrypt(sealed, password) {
    const tag = Buffer.from(sealed.tag, 'base64');
    if (tag.length !== TAG_BYTES) throw new Error('etiqueta'); // GCM aceptaría etiquetas cortas, más fáciles de falsificar
    const key = await deriveKey(password, Buffer.from(sealed.salt, 'base64'));
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(sealed.iv, 'base64'));
    decipher.setAuthTag(tag);
    const text = Buffer.concat([Buffer.from(decipher.update(Buffer.from(sealed.data, 'base64'))), Buffer.from(decipher.final())]);
    return text.toString('utf8');
  },
};
