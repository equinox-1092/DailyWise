import { addDays, type LocalDate } from '@/app/shared/domain/calendar';
import { NECESSITIES, PAYMENT_METHODS } from '@/app/features/movements/domain/movement';
import type { Db } from '@/app/shared/data/sqlite/open-database';

/**
 * Solo desarrollo: inserta `count` movimientos repartidos en los últimos 2 años
 * para medir rendimiento (lista, totales e inicio) con 10 000 filas.
 * Las fechas son anteriores a `before` (la fecha del saldo inicial): no alteran el saldo ni el presupuesto.
 */
export const seedMovements = async (db: Db, userId: number, before: LocalDate, count = 10_000): Promise<number> => {
  const categories = await db.getAllAsync<{ id: number }>('SELECT id FROM categories WHERE user_id = ?', userId);
  if (!categories.length) return 0;
  const pick = <T,>(items: readonly T[], i: number): T => items[i % items.length];

  const statement = await db.prepareAsync(
    `INSERT INTO movements (user_id, type, amount_cents, local_date, category_id, description, payment_method,
       necessity, notes, created_at) VALUES ($u, $t, $a, $d, $c, $desc, $pm, $n, '', $at)`,
  );
  try {
    await db.withTransactionAsync(async () => {
      for (let i = 0; i < count; i += 1) {
        const isIncome = i % 7 === 0;
        await statement.executeAsync({
          $u: userId,
          $t: isIncome ? 'INGRESO' : 'GASTO',
          $a: isIncome ? 50_000 + ((i * 7919) % 150_000) : 300 + ((i * 104_729) % 12_000),
          $d: addDays(before, -1 - (i % 730)),
          $c: isIncome ? null : pick(categories, i).id,
          $desc: isIncome ? 'Ingreso de prueba' : `Gasto de prueba ${i}`,
          $pm: pick(PAYMENT_METHODS, i),
          $n: isIncome ? null : pick(NECESSITIES, i),
          $at: Date.now(),
        });
      }
    });
  } finally {
    await statement.finalizeAsync();
  }
  return count;
};
