import type { Necessity, PaymentMethod } from '@/app/features/movements/domain/movement';
import { msg } from '@/app/shared/i18n';

/** Se muestran con t(). */
export const METHOD_LABEL: Record<PaymentMethod, string> = {
  EFECTIVO: msg('Efectivo'),
  YAPE_PLIN: 'Yape/Plin',
  DEBITO: msg('Débito'),
  CREDITO: msg('Crédito'),
};

export const NECESSITY_LABEL: Record<Necessity, string> = { NECESARIO: msg('Necesario'), OPCIONAL: msg('Opcional'), INNECESARIO: msg('Innecesario') };
