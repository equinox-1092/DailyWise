import { DomainError } from '@/app/shared/domain/errors';
import { msg } from '@/app/shared/i18n';
import { assertNonNegative, type BasisPoints, type Cents, percentOf } from '@/app/shared/domain/money';

export interface Category {
  id: number;
  name: string;
  /** Nombre de icono de MaterialCommunityIcons. */
  icon: string;
  monthlyBudgetCents: Cents;
  sortOrder: number;
  archived: boolean;
}

export type CategoryDraft = Pick<Category, 'name' | 'icon' | 'monthlyBudgetCents'>;

export const CATEGORY_NAME_MAX = 24;

interface DefaultCategory {
  name: string;
  icon: string;
  /** Parte sugerida del dinero libre (ingreso − fijos − ahorro). */
  share: BasisPoints;
}

/**
 * Categorías iniciales y reparto sugerido del dinero libre.
 * Es un punto de partida explicable, no una regla: el usuario lo edita.
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  { name: msg('Comida'), icon: 'food-apple-outline', share: 3500 },
  { name: msg('Servicios'), icon: 'lightning-bolt-outline', share: 1000 },
  { name: msg('Transporte'), icon: 'bus', share: 1500 },
  { name: msg('Juegos'), icon: 'gamepad-variant-outline', share: 700 },
  { name: msg('Salud'), icon: 'heart-pulse', share: 800 },
  { name: msg('Educación'), icon: 'school-outline', share: 800 },
  { name: msg('Ropa'), icon: 'tshirt-crew-outline', share: 700 },
  { name: msg('Otros'), icon: 'dots-horizontal-circle-outline', share: 1000 },
];

export const suggestCategoryBudgets = (freeMoneyCents: Cents): Record<string, Cents> =>
  Object.fromEntries(
    DEFAULT_CATEGORIES.map((c) => [c.name, percentOf(Math.max(0, freeMoneyCents), c.share)]),
  );

export const validateCategory = (draft: CategoryDraft, existingNames: readonly string[]): CategoryDraft => {
  const name = draft.name.trim();
  if (!name) throw new DomainError('NOMBRE_REQUERIDO', 'nombre');
  if (name.length > CATEGORY_NAME_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'nombre');
  const lower = name.toLocaleLowerCase('es');
  if (existingNames.some((n) => n.toLocaleLowerCase('es') === lower)) {
    throw new DomainError('NOMBRE_DUPLICADO', 'nombre');
  }
  assertNonNegative(draft.monthlyBudgetCents, 'presupuesto');
  return { ...draft, name };
};
