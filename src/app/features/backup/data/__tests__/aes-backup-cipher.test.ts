import { aesBackupCipher } from '../aes-backup-cipher';

// quick-crypto es nativo; su API copia la de node:crypto. Argon2 se sustituye por scrypt: aquí se prueba el sobre y AES-GCM.
jest.mock('react-native-quick-crypto', () => {
  const crypto = jest.requireActual('node:crypto');
  return {
    Buffer,
    randomBytes: crypto.randomBytes,
    createCipheriv: crypto.createCipheriv,
    createDecipheriv: crypto.createDecipheriv,
    argon2: (_kind: string, o: { message: string; nonce: Uint8Array; tagLength: number }, done: (e: Error | null, key: Uint8Array) => void) =>
      done(null, crypto.scryptSync(o.message, o.nonce, o.tagLength)),
  };
});

const TEXT = '{"nombre":"Año ñandú"}';

describe('cifrado del respaldo', () => {
  it('ida y vuelta, con sal y vector nuevos cada vez', async () => {
    const a = await aesBackupCipher.encrypt(TEXT, 'secreto99');
    const b = await aesBackupCipher.encrypt(TEXT, 'secreto99');
    expect(a.data).not.toBe(b.data);
    expect(a.salt).not.toBe(b.salt);
    await expect(aesBackupCipher.decrypt(a, 'secreto99')).resolves.toBe(TEXT);
  });

  it('rechaza otra contraseña, datos alterados y etiquetas recortadas', async () => {
    const sealed = await aesBackupCipher.encrypt(TEXT, 'secreto99');
    await expect(aesBackupCipher.decrypt(sealed, 'secreto98')).rejects.toThrow();
    const bytes = Buffer.from(sealed.data, 'base64');
    bytes[0] ^= 1;
    await expect(aesBackupCipher.decrypt({ ...sealed, data: bytes.toString('base64') }, 'secreto99')).rejects.toThrow();
    const short = Buffer.from(sealed.tag, 'base64').subarray(0, 4).toString('base64');
    await expect(aesBackupCipher.decrypt({ ...sealed, tag: short }, 'secreto99')).rejects.toThrow();
  });
});
