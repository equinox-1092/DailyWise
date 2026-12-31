import { isValidLocalDate, type LocalDate } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import { INSTALLMENTS_MAX } from '@/app/features/cards/domain/credit-card';

export type MovementType = 'INGRESO' | 'GASTO';
export type PaymentMethod = 'EFECTIVO' | 'YAPE_PLIN' | 'DEBITO' | 'CREDITO';
export type Necessity = 'NECESARIO' | 'OPCIONAL' | 'INNECESARIO';

export const PAYMENT_METHODS: readonly PaymentMethod[] = ['EFECTIVO', 'YAPE_PLIN', 'DEBITO', 'CREDITO'];
export const NECESSITIES: readonly Necessity[] = ['NECESARIO', 'OPCIONAL', 'INNECESARIO'];

export interface Movement {
  id: number;
  userId: number;
  type: MovementType;
  amountCents: Cents;
  date: LocalDate;
  /** Obligatoria en gastos; opcional en ingresos. */
  categoryId: number | null;
  description: string;
  paymentMethod: PaymentMethod;
  /** Solo gastos. */
  necessity: Necessity | null;
  notes: string;
  /** Si el gasto paga un pago fijo reservado. */
  fixedOccurrenceId: number | null;
  /** Gasto con tarjeta de crédito: no baja el saldo, lo baja el pago de la tarjeta. Solo con método CREDITO. */
  cardId: number | null;
  /** 1 = se paga completo en el siguiente estado de cuenta. */
  installments: number;
  /** Archivo con la foto del recibo. Solo gastos. */
  receipt: string | null;
  /** Solo ingresos: si es el sueldo. null: no se preguntó, y se deduce por el monto y la fecha. */
  isSalary: boolean | null;
  createdAt: number;
}

type Optional = 'cardId' | 'installments' | 'receipt' | 'isSalary';
/** Sin los opcionales es un gasto sin tarjeta y sin foto. */
export type MovementDraft = Omit<Movement, 'id' | 'userId' | 'createdAt' | Optional> & Partial<Pick<Movement, Optional>>;

export const DESCRIPTION_MAX = 80;
export const NOTES_MAX = 500;
/** Antes de esto es un año mal escrito ("1026"): el gasto se guardaría donde nadie lo ve. */
const MIN_DATE: LocalDate = '2000-01-01';

/** Valida y normaliza un movimiento antes de guardarlo. Lanza DomainError con el campo. */
export const validateMovement = (draft: MovementDraft, today: LocalDate): MovementDraft => {
  assertAmount(draft.amountCents);
  if (draft.type !== 'GASTO' && draft.type !== 'INGRESO') throw new DomainError('OPCION_INVALIDA', 'tipo');
  if (!PAYMENT_METHODS.includes(draft.paymentMethod)) throw new DomainError('OPCION_INVALIDA', 'metodo');
  if (!isValidLocalDate(draft.date)) throw new DomainError('FECHA_INVALIDA', 'fecha');
  if (draft.date > today) throw new DomainError('FECHA_FUTURA', 'fecha');
  if (draft.date < MIN_DATE) throw new DomainError('FECHA_ANTIGUA', 'fecha');

  const description = draft.description.trim();
  const notes = draft.notes.trim();
  if (description.length > DESCRIPTION_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'descripcion');
  if (notes.length > NOTES_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'notas');

  if (draft.type === 'INGRESO') {
    return { ...draft, description, notes, necessity: null, fixedOccurrenceId: null, cardId: null, installments: 1, receipt: null, isSalary: draft.isSalary ?? null };
  }
  if (draft.categoryId === null) throw new DomainError('CATEGORIA_REQUERIDA', 'categoria');
  if (draft.necessity === null) throw new DomainError('NECESIDAD_REQUERIDA', 'necesidad');
  if (!NECESSITIES.includes(draft.necessity)) throw new DomainError('OPCION_INVALIDA', 'necesidad');
  const cardId = draft.paymentMethod === 'CREDITO' ? (draft.cardId ?? null) : null;
  const installments = cardId === null ? 1 : (draft.installments ?? 1);
  // Cada cuota debe valer al menos un céntimo.
  if (!Number.isInteger(installments) || installments < 1 || installments > INSTALLMENTS_MAX || installments > draft.amountCents) {
    throw new DomainError('CUOTAS_INVALIDAS', 'cuotas');
  }
  return { ...draft, description, notes, cardId, installments, receipt: draft.receipt ?? null, isSalary: null };
};
