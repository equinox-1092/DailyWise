import type { MissingField, PendingSource } from '@/app/features/detections/domain/pending-movement';
import { msg, t } from '@/app/shared/i18n';

/** Se muestran con t(). */
export const SOURCE: Record<PendingSource, { label: string; icon: string }> = {
  YAPE: { label: 'Yape', icon: 'cellphone-check' },
  PLIN: { label: 'Plin', icon: 'cellphone-wireless' },
  BANCO: { label: msg('Banco'), icon: 'bank-outline' },
};

const MISSING: Record<MissingField, string> = {
  monto: msg('monto'),
  tipo: msg('tipo'),
  categoria: msg('categoría'),
  necesidad: msg('necesidad'),
  fecha: msg('fecha'),
};

export const missingText = (fields: readonly MissingField[]): string => t('Falta: {fields}', { fields: fields.map((f) => t(MISSING[f])).join(', ') });
