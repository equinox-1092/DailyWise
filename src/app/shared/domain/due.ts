import type { LocalDate } from './calendar';
import type { Cents } from './money';

/** Algo con fecha de pago que no es un pago fijo: lo que toca de una tarjeta, o una deuda. */
export interface Due {
  kind: 'TARJETA' | 'DEBO' | 'ME_DEBEN';
  /** Id de la tarjeta o de la deuda. */
  id: number;
  /** Nombre de la tarjeta o de la persona. */
  name: string;
  dueDate: LocalDate;
  amountCents: Cents;
}

/** Un abono a una tarjeta o a una deuda. */
export interface Payment {
  id: number;
  date: LocalDate;
  amountCents: Cents;
}
