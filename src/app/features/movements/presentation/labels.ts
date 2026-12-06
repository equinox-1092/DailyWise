import type { Necessity, PaymentMethod } from '@/app/features/movements/domain/movement';

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  EFECTIVO: 'Efectivo',
  YAPE_PLIN: 'Yape/Plin',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
};

export const NECESSITY_LABEL: Record<Necessity, string> = { NECESARIO: 'Necesario', OPCIONAL: 'Opcional', INNECESARIO: 'Innecesario' };
