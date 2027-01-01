import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import type { ReceiptStore } from '@/app/features/movements/application/ports';
import type { MovementDefaults } from '@/app/features/movements/application/movements';
import type { Movement, MovementDraft, PaymentMethod } from '@/app/features/movements/domain/movement';
import type { MovementRepository } from '@/app/features/movements/domain/movement-repository';
import { parseReceipt, type ReceiptData } from '@/app/features/scan/domain/receipt-parser';
import type { TextReader } from '@/app/features/scan/domain/text-reader';
import type { Clock } from '@/app/shared/application/ports';
import { limaToday } from '@/app/shared/domain/calendar';

export interface ScanDeps {
  clock: Clock;
  reader: TextReader;
  receipts: ReceiptStore;
  movements: MovementRepository;
  categories: CategoryRepository;
  defaults: (userId: number) => Promise<MovementDefaults>;
  cardFor: (userId: number, method: PaymentMethod, preferred?: number | null) => Promise<number | null>;
}

/** Lo que no salió en la foto y se completó con lo de siempre: el usuario lo confirma. */
export type Doubt = 'lugar' | 'categoria' | 'fecha' | 'metodo';

export interface Scan {
  data: ReceiptData;
  /** Con el monto en 0 si hay que elegirlo. */
  draft: MovementDraft;
  doubts: Doubt[];
  /** La categoría es la que se usó la última vez en ese lugar. */
  known: boolean;
}

export const makeScan = ({ clock, reader, receipts, movements, categories, defaults, cardFor }: ScanDeps) => ({
  /**
   * Toma o elige la foto, la lee y arma el borrador. No guarda ningún movimiento.
   * `onPhoto` recibe el nombre de la foto en cuanto se eligió, antes de leerla. null si se canceló.
   */
  async take(userId: number, from: 'camara' | 'galeria', onPhoto: (name: string) => void): Promise<{ photo: string; scan: Scan | null } | null> {
    const picked = await receipts.pick(from, { forReading: true });
    if (!picked) return null;
    onPhoto(picked.name);
    try {
      const today = limaToday(clock.now());
      const data = parseReceipt(await reader.read(picked.readUri), today);
      if (data.amountCents === null && data.amounts.length === 0) return { photo: picked.name, scan: null };

      const isExpense = data.type === 'GASTO';
      const [usual, cats, seen] = await Promise.all([
        defaults(userId),
        categories.list(userId),
        isExpense && data.place ? movements.lastExpensesAt(userId, [data.place]) : new Map(),
      ]);
      const last = data.place ? seen.get(data.place) : undefined;
      const active = (id: number | null | undefined) => id != null && cats.some((x) => x.id === id);
      const known = active(last?.categoryId);
      const paymentMethod = data.method ?? last?.paymentMethod ?? usual.paymentMethod;
      const doubts: Doubt[] = [];
      if (!data.place) doubts.push('lugar');
      if (isExpense && !known) doubts.push('categoria');
      if (!data.date) doubts.push('fecha');
      if (!data.method) doubts.push('metodo');
      return {
        photo: picked.name,
        scan: {
          data,
          doubts,
          known,
          draft: {
            type: data.type,
            amountCents: data.amountCents ?? 0,
            date: data.date ?? today,
            categoryId: known ? last.categoryId : active(usual.categoryId) ? usual.categoryId : (cats[0]?.id ?? null),
            description: '',
            place: data.place ?? '',
            paymentMethod,
            cardId: await cardFor(userId, paymentMethod, last?.cardId ?? usual.cardId),
            installments: 1,
            necessity: last?.necessity ?? 'NECESARIO',
            notes: '',
            receipt: picked.name,
            fixedOccurrenceId: null,
          },
        },
      };
    } catch {
      // No se pudo leer: la foto ya está guardada y el monto se puede escribir.
      return { photo: picked.name, scan: null };
    } finally {
      picked.release();
    }
  },

  /** Un movimiento ya registrado con el mismo monto, tipo y fecha. */
  similar: async (userId: number, draft: MovementDraft): Promise<Movement | null> =>
    draft.amountCents > 0 ? movements.findSimilar(userId, draft.type, draft.amountCents, draft.date) : null,
});

export type ScanUseCases = ReturnType<typeof makeScan>;
