import { type Cents, cleanAmountText, parseAmountInput } from '@/app/shared/domain/money';

/** Encuentra lo que cumpla cualquiera de las tres. */
export interface MovementSearch {
  /** Ya normalizado con `foldText`. Se busca en la descripción y las notas. */
  text: string;
  /** Categorías cuyo nombre coincide: es el título de un movimiento sin descripción. */
  categoryIds: number[];
  /** Montos entre estos dos, inclusive. */
  amount: readonly [Cents, Cents] | null;
}

/** Letras que se buscan sin tilde. El repositorio aplica las mismas en SQL, que solo pasa a minúsculas el ASCII. */
export const FOLDED: readonly (readonly [from: string, to: string])[] = [
  ['á', 'a'], ['é', 'e'], ['í', 'i'], ['ó', 'o'], ['ú', 'u'], ['ü', 'u'], ['ñ', 'n'],
];

export const foldText = (text: string): string => FOLDED.reduce((out, [from, to]) => out.replaceAll(from, to), text.trim().toLowerCase());

/** "12" encuentra de 12.00 a 12.99; "12.5", de 12.50 a 12.59; "12.50", solo ese monto. */
const amountRange = (input: string): MovementSearch['amount'] => {
  const from = parseAmountInput(input);
  if (from === null) return null;
  const decimals = cleanAmountText(input)?.split('.')[1]?.length ?? 0;
  return [from, from + [99, 9, 0][decimals]];
};

/** null si no hay nada que buscar. */
export const movementSearch = (input: string, categories: readonly { id: number; name: string }[]): MovementSearch | null => {
  const text = foldText(input);
  if (!text) return null;
  return { text, categoryIds: categories.filter((c) => foldText(c.name).includes(text)).map((c) => c.id), amount: amountRange(input) };
};
