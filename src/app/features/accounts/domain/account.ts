import type { LocalDate } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import type { Cents } from '@/app/shared/domain/money';

export type AccountKind = 'BANCO' | 'BILLETERA' | 'EFECTIVO' | 'AHORRO';
export const ACCOUNT_KINDS: readonly AccountKind[] = ['BANCO', 'BILLETERA', 'EFECTIVO', 'AHORRO'];
export const ACCOUNT_NAME_MAX = 30;

export interface Account {
  id: number;
  name: string;
  kind: AccountKind;
  createdOn: LocalDate;
  /** Eliminada: su dinero vuelve a la principal y sus movimientos siguen en el historial. */
  archived: boolean;
}

/** Dinero que pasa de una cuenta a otra. No es un ingreso ni un gasto. null: la cuenta principal. */
export interface Transfer {
  id: number;
  fromId: number | null;
  toId: number | null;
  amountCents: Cents;
  date: LocalDate;
}

export const accountName = (name: string, others: readonly string[]): string => {
  const clean = name.trim();
  if (!clean) throw new DomainError('NOMBRE_REQUERIDO', 'nombre');
  if (clean.length > ACCOUNT_NAME_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'nombre');
  if (others.some((o) => o.toLocaleLowerCase('es-PE') === clean.toLocaleLowerCase('es-PE'))) throw new DomainError('NOMBRE_DUPLICADO', 'nombre');
  return clean;
};
