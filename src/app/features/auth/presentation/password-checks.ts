import { PASSWORD_MIN } from '@/app/features/auth/domain/user';
import { t } from '@/app/shared/i18n';

/** Las mismas reglas que exige el dominio, para marcarlas mientras se escribe. */
export const passwordChecks = (p: string) => [
  { label: t('{n}+ caracteres', { n: PASSWORD_MIN }), ok: p.length >= PASSWORD_MIN },
  { label: t('Una letra'), ok: /[a-zA-ZñÑ]/.test(p) },
  { label: t('Un número'), ok: /\d/.test(p) },
];
