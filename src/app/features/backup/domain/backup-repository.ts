import type { Backup } from '@/app/features/backup/domain/backup-format';

/** Los datos de un usuario, sin la cabecera del archivo ni las fotos, que no están en la base. */
export type BackupData = Omit<Backup, 'format' | 'version' | 'schemaVersion' | 'exportedAt' | 'photos'>;

export interface BackupRepository {
  /** Borra los datos del usuario, no su cuenta. Debe correr dentro de una transacción. */
  clear(userId: number): Promise<void>;
  read(userId: number): Promise<BackupData>;
  /** Cuántos movimientos tienen foto. */
  photoCount(userId: number): Promise<number>;
  /** Borra los datos del usuario y escribe los del respaldo con ids nuevos. Debe correr dentro de una transacción. */
  replace(userId: number, data: BackupData): Promise<void>;
}
