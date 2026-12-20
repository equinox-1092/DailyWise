import type { UnitOfWork, Clock } from '@/app/shared/application/ports';
import { limaToday, monthOf } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { type Backup, BACKUP_FORMAT, BACKUP_VERSION, MAX_BACKUP_BYTES, parseBackup } from '@/app/features/backup/domain/backup-format';
import type { BackupRepository } from '@/app/features/backup/domain/backup-repository';
import { BACKUP_PASSWORD_MIN, isEncrypted, parseSealed, wrapSealed } from '@/app/features/backup/domain/encrypted-backup';
import type { BackupCipher, FileSharer } from '@/app/features/backup/application/ports';

export interface BackupDeps {
  clock: Clock;
  uow: UnitOfWork;
  backups: BackupRepository;
  files: FileSharer;
  cipher: BackupCipher;
  /** PRAGMA user_version de esta versión de la app. */
  schemaVersion: number;
}

export const makeBackup = ({ clock, uow, backups, files, cipher, schemaVersion }: BackupDeps) => {
  const today = () => limaToday(clock.now());

  const build = async (userId: number): Promise<Backup> => {
    const data = await backups.read(userId);
    const now = clock.now();
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      schemaVersion,
      exportedAt: now,
      ...data,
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
    const { format: _f, version: _v, schemaVersion: _s, exportedAt: _e, ...data } = parseBackup(raw, schemaVersion, today());
    await uow.run(() => backups.replace(userId, data));
    return data.profile;
  };

  return {
    build,
    restore,

    /** Con contraseña, el archivo va cifrado: sin ella nadie lo lee, tampoco la app. */
    async shareBackup(userId: number, password?: string): Promise<void> {
      if (password !== undefined && password.length < BACKUP_PASSWORD_MIN) throw new DomainError('CONTRASENA_DEBIL', 'clave');
      const backup = await build(userId);
      // Se valida igual que al importar: un respaldo que no se podría restaurar no se entrega.
      try {
        parseBackup(JSON.parse(JSON.stringify(backup)), schemaVersion, today());
      } catch (e) {
        throw new DomainError('RESPALDO_NO_EXPORTABLE', e instanceof DomainError ? e.field : undefined);
      }
      const json = JSON.stringify(backup);
      const content = password === undefined ? json : wrapSealed(await cipher.encrypt(json, password));
      await files.shareText(`dailywise-respaldo-${today()}.json`, 'application/json', content);
    },

    /** Elige un archivo sin restaurarlo: antes hay que confirmar y, si está cifrado, pedir la contraseña. null si cancela. */
    async pickBackup(): Promise<{ text: string; encrypted: boolean } | null> {
      const text = await files.pickText(MAX_BACKUP_BYTES);
      return text === null ? null : { text, encrypted: isEncrypted(parseJson(text)) };
    },

    shareText: files.shareText,
    sharePdf: files.sharePdf,
  };
};

export type BackupUseCases = ReturnType<typeof makeBackup>;
