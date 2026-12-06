import type { UnitOfWork, Clock } from '@/app/shared/application/ports';
import { limaToday } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { type Backup, BACKUP_FORMAT, BACKUP_VERSION, MAX_BACKUP_BYTES, parseBackup } from '@/app/features/backup/domain/backup-format';
import type { BackupRepository } from '@/app/features/backup/domain/backup-repository';
import type { FileSharer } from '@/app/features/backup/application/ports';

export interface BackupDeps {
  clock: Clock;
  uow: UnitOfWork;
  backups: BackupRepository;
  files: FileSharer;
  /** PRAGMA user_version de esta versión de la app. */
  schemaVersion: number;
}

export const makeBackup = ({ clock, uow, backups, files, schemaVersion }: BackupDeps) => {
  const build = async (userId: number): Promise<Backup> => ({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion,
    exportedAt: clock.now(),
    ...(await backups.read(userId)),
  });

  /** Valida todo antes de tocar la base; luego reemplaza en una sola transacción. */
  const restore = async (userId: number, text: string): Promise<FinancialProfile> => {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new DomainError('RESPALDO_INVALIDO', 'no es JSON');
    }
    const { format: _f, version: _v, schemaVersion: _s, exportedAt: _e, ...data } = parseBackup(raw, schemaVersion);
    await uow.run(() => backups.replace(userId, data));
    return data.profile;
  };

  return {
    build,
    restore,

    async shareBackup(userId: number): Promise<void> {
      const backup = await build(userId);
      // Se valida igual que al importar: un respaldo que no se podría restaurar no se entrega.
      try {
        parseBackup(JSON.parse(JSON.stringify(backup)), schemaVersion);
      } catch (e) {
        throw new DomainError('RESPALDO_NO_EXPORTABLE', e instanceof DomainError ? e.field : undefined);
      }
      await files.shareText(`dailywise-respaldo-${limaToday(clock.now())}.json`, 'application/json', JSON.stringify(backup));
    },

    /** null si el usuario cerró el selector sin elegir. */
    async importFromFile(userId: number): Promise<FinancialProfile | null> {
      const text = await files.pickText(MAX_BACKUP_BYTES);
      return text === null ? null : restore(userId, text);
    },

    shareText: files.shareText,
    sharePdf: files.sharePdf,
  };
};

export type BackupUseCases = ReturnType<typeof makeBackup>;
