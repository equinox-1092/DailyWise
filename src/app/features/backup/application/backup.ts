import type { UnitOfWork, Clock } from '@/app/shared/application/ports';
import { limaToday, monthOf } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { type Backup, BACKUP_FORMAT, BACKUP_VERSION, MAX_BACKUP_BYTES, parseBackup } from '@/app/features/backup/domain/backup-format';
import type { BackupRepository } from '@/app/features/backup/domain/backup-repository';
import { BACKUP_PASSWORD_MIN, isEncrypted, parseSealed, wrapSealed } from '@/app/features/backup/domain/encrypted-backup';
import type { BackupCipher, FileSharer } from '@/app/features/backup/application/ports';
import type { ReceiptStore } from '@/app/features/movements/application/ports';

export interface BackupDeps {
  clock: Clock;
  uow: UnitOfWork;
  backups: BackupRepository;
  files: FileSharer;
  cipher: BackupCipher;
  /** PRAGMA user_version de esta versión de la app. */
  schemaVersion: number;
  receipts: ReceiptStore;
  /** Borra las fotos que quedaron sin movimiento. */
  sweepReceipts: () => Promise<void>;
}

/** Sitio para todo lo que no son fotos en un respaldo sin cifrar. */
const DATA_ROOM_BYTES = 1024 * 1024;

export const makeBackup = ({ clock, uow, backups, files, cipher, schemaVersion, receipts, sweepReceipts }: BackupDeps) => {
  const today = () => limaToday(clock.now());

  /** Todo menos las fotos: van aparte porque pesan más que los datos. */
  const build = async (userId: number): Promise<Backup> => {
    const data = await backups.read(userId);
    const now = clock.now();
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      schemaVersion,
      exportedAt: now,
      ...data,
      photos: {},
      // Meses cerrados con el reloj adelantado: la app los descarta al calcular la racha.
      monthClosures: data.monthClosures.filter((c) => c.month < monthOf(today()) && c.closedAt <= now),
    };
  };

  const parseJson = (text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      throw new DomainError('RESPALDO_INVALIDO', 'no es JSON');
    }
  };

  /** Valida todo antes de tocar la base; luego reemplaza en una sola transacción. */
  const restore = async (userId: number, text: string, password = ''): Promise<FinancialProfile> => {
    let raw = parseJson(text);
    if (isEncrypted(raw)) {
      const sealed = parseSealed(raw);
      const plain = await cipher.decrypt(sealed, password).catch(() => {
        throw new DomainError('RESPALDO_CLAVE', 'clave');
      });
      raw = parseJson(plain);
    }
    const { format: _f, version: _v, schemaVersion: _s, exportedAt: _e, photos, ...data } = parseBackup(raw, schemaVersion, today());
    // Primero los archivos, con nombres nuevos: si algo falla, los datos y las fotos de antes siguen intactos.
    const movements: typeof data.movements = [];
    for (const m of data.movements) {
      const photo = m.receipt === null ? undefined : photos[m.receipt];
      movements.push({ ...m, receipt: photo === undefined ? null : await receipts.write(photo) });
    }
    // Uno de antes de arrastrar el ahorro empieza desde este mes: si no, aparecerían de golpe todos los meses anteriores.
    const savingsCarry = data.savingsCarry ?? [{ month: monthOf(today()), cents: 0, advanceCents: 0, waivedCents: 0, countedCents: 0, lastTargetCents: null }];
    await uow.run(() => backups.replace(userId, { ...data, movements, savingsCarry }));
    await sweepReceipts();
    return data.profile;
  };

  return {
    build,
    restore,

    /** Con contraseña, el archivo va cifrado: sin ella nadie lo lee, tampoco la app. */
    async shareBackup(userId: number, password?: string, withPhotos = false): Promise<void> {
      if (password !== undefined && password.length < BACKUP_PASSWORD_MIN) throw new DomainError('CONTRASENA_DEBIL', 'clave');
      const backup = await build(userId);
      // Se valida igual que al importar: un respaldo que no se podría restaurar no se entrega.
      try {
        parseBackup(JSON.parse(JSON.stringify(backup)), schemaVersion, today());
      } catch (e) {
        throw new DomainError('RESPALDO_NO_EXPORTABLE', e instanceof DomainError ? e.field : undefined);
      }
      const photos: Backup['photos'] = {};
      let bytes = 0;
      for (const { receipt } of withPhotos ? backup.movements : []) {
        const photo = receipt === null ? null : await receipts.read(receipt);
        if (receipt === null || photo === null) continue;
        bytes += photo.length;
        // Se corta aquí y no al final: juntarlas todas en memoria podría cerrar la app.
        if (bytes > MAX_BACKUP_BYTES - DATA_ROOM_BYTES) throw new DomainError('RESPALDO_FOTOS');
        photos[receipt] = photo;
      }
      const json = JSON.stringify({ ...backup, photos });
      const content = password === undefined ? json : wrapSealed(await cipher.encrypt(json, password));
      // Cifrado pesa un tercio más. Un archivo que la app no podría volver a abrir no se entrega.
      if (withPhotos && content.length > MAX_BACKUP_BYTES) throw new DomainError('RESPALDO_FOTOS');
      await files.shareText(`dailywise-respaldo-${today()}.json`, 'application/json', content);
    },

    /** Cuántos gastos tienen foto. */
    photoCount: (userId: number): Promise<number> => backups.photoCount(userId),

    /** Elige un archivo sin restaurarlo: antes hay que confirmar y, si está cifrado, pedir la contraseña. null si cancela. */
    async pickBackup(): Promise<{ text: string; encrypted: boolean } | null> {
      const text = await files.pickText(MAX_BACKUP_BYTES);
      return text === null ? null : { text, encrypted: isEncrypted(parseJson(text)) };
    },

    shareText: files.shareText,
    sharePdf: files.sharePdf,
    previewPdf: files.previewPdf,
  };
};

export type BackupUseCases = ReturnType<typeof makeBackup>;
