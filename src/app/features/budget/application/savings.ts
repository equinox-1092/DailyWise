import { addDays, addMonths, dayOfMonth, endOfMonth, limaToday, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAccount } from '@/app/features/accounts/application/assert-account';
import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import { type FinancialProfile, payDatesBetween } from '@/app/features/budget/domain/financial-profile';
import { GRACE_DAYS } from '@/app/features/budget/domain/salary';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { makeSavingsState } from '@/app/features/budget/application/savings-state';
import type { LedgerRepository, SavingsRepository, SavingsSource } from '@/app/features/budget/domain/repositories';

/** Durante el margen, el último día del mes anterior; después, null. */
export const lastMonthOpen = (today: LocalDate): LocalDate | null => (dayOfMonth(today) <= GRACE_DAYS ? endOfMonth(addMonths(monthOf(today), -1)) : null);

/** Segunda parte de lo apartado, cuando una va al mes anterior. */
const REST = '-resto';

export const makeSavings = ({ clock, uow, ledger, savings, accounts }: { clock: Clock; uow: UnitOfWork; ledger: LedgerRepository; savings: SavingsRepository; accounts: AccountRepository }) => {
  const today = () => limaToday(clock.now());
  const state = makeSavingsState({ ledger, savings });
  /** Todo lo que falta apartar, sin mirar si alcanza. */
  const owed = (userId: number, profile: FinancialProfile) => state.at(userId, profile, monthOf(today()), addDays(today(), 1));

  /** Dinero que se puede apartar ahora: saldo real − lo ya apartado. */
  const spendable = async (userId: number, profile: FinancialProfile): Promise<Cents> => {
    const tomorrow = addDays(today(), 1);
    const [net, saved] = await Promise.all([
      ledger.netBetween(userId, profile.openingDate, tomorrow),
      savings.totalBefore(userId, tomorrow),
    ]);
    return profile.openingBalanceCents + net - saved;
  };

  /** Suma (o resta) lo que este mes ya no se vuelve a pedir. */
  const waive = async (userId: number, profile: FinancialProfile, cents: Cents): Promise<void> => {
    if (cents === 0) return;
    const before = addDays(today(), 1);
    const mark = await state.markFor(userId, profile, monthOf(today()), before);
    await state.save(userId, profile, { ...mark, waivedCents: Math.max(0, mark.waivedCents + cents) }, before);
  };

  /** Si este mes ya tiene anotado con cuánto empezó, lo apartado con fecha del anterior deja de faltar (o vuelve a faltar). */
  const settleArrears = async (userId: number, cents: Cents): Promise<void> => {
    const month = monthOf(today());
    const mark = await savings.lastMark(userId, month);
    if (mark?.month === month) await savings.saveMark(userId, { ...mark, carriedCents: Math.max(0, mark.carriedCents - cents) });
  };

  /** Anota lo apartado. Dentro de `uow.run`. Mientras el mes anterior se puede completar, lo atrasado va en él. */
  const put = async (userId: number, profile: FinancialProfile, cents: Cents, from: SavingsSource, requestId?: string): Promise<void> => {
    const ended = lastMonthOpen(today());
    const late = ended !== null && ended >= profile.openingDate ? Math.min(cents, (await owed(userId, profile)).toLastMonthCents) : 0;
    if (ended === null || late === 0) return void (await savings.add(userId, today(), cents, null, requestId, from));
    // Con la misma clave, un segundo toque no guarda ninguna de las dos partes.
    if (!(await savings.add(userId, ended, late, null, requestId, from))) return;
    await settleArrears(userId, late);
    if (cents > late) await savings.add(userId, today(), cents - late, null, requestId && `${requestId}${REST}`, from);
  };

  /** Lo que toca apartar ahora según el plan, sin mirar si alcanza. */
  const plannedNow = async (userId: number, profile: FinancialProfile): Promise<Cents> => {
    const plan = profile.savingsPlan ?? { kind: 'INGRESO' };
    if (plan.kind === 'MANUAL') return 0;
    const pending = (await owed(userId, profile)).settled.pendingCents;
    if (plan.kind === 'INGRESO' || pending === 0) return pending;
    // Con fechas: lo que faltaba al llegar la última, menos lo que se apartó después. Así abrir la app dos veces no lo repite.
    const last = payDatesBetween(plan.schedule, addDays(today(), -35), today()).at(-1);
    if (!last || last < profile.openingDate) return 0;
    const then = (await state.at(userId, profile, monthOf(last), addDays(last, 1))).settled.pendingCents;
    const since = (await savings.entries(userId)).reduce((sum, e) => (e.goalId === null && e.amountCents > 0 && e.date > last ? sum + e.amountCents : sum), 0);
    return Math.min(pending, Math.max(0, then - since));
  };

  const undo = (userId: number, profile: FinancialProfile, requestId: string): Promise<void> =>
    uow.run(async () => {
      const removed = [await savings.removeByRequest(userId, requestId), await savings.removeByRequest(userId, `${requestId}${REST}`)];
      const cents = removed.reduce((sum, x) => sum + (x?.cents ?? 0), 0);
      for (const x of removed) if (x && monthOf(x.date) < monthOf(today())) await settleArrears(userId, -x.cents);
      // Deshacer un retiro vuelve a apartar ese dinero, y pudo gastarse. El error deja todo como estaba.
      if (cents < 0 && (await spendable(userId, profile)) < 0) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
    });

  return {
    spendable,

    /**
     * Aparta dinero. Deja de estar disponible y baja el ahorro pendiente: no se cuenta dos veces. Mientras el mes anterior se
     * puede completar, lo atrasado se anota en él: así Inicio y Racha no piden lo mismo por separado.
     */
    async setAside(userId: number, profile: FinancialProfile, amountCents: Cents, requestId?: string, accountId: number | null = null): Promise<void> {
      assertAmount(amountCents);
      await uow.run(async () => {
        await assertAccount(accounts, userId, accountId);
        if (amountCents > (await spendable(userId, profile))) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
        await put(userId, profile, amountCents, { accountId }, requestId);
      });
    },

    /**
     * Aparta solo lo que toca, sin pasar de `limitCents` (lo que queda libre de pagos). Devuelve cuánto. Repetirlo no aparta dos
     * veces: se calcula dentro de la transacción con lo que falta en ese momento. `income`: de dónde sale.
     */
    async setAsideAuto(userId: number, profile: FinancialProfile, limitCents: Cents, income?: { id: number; accountId: number | null }): Promise<Cents> {
      if (limitCents <= 0) return 0;
      return uow.run(async () => {
        const cents = Math.min(limitCents, await plannedNow(userId, profile), await spendable(userId, profile));
        if (cents <= 0) return 0;
        await put(userId, profile, cents, { auto: true, incomeId: income?.id, accountId: income?.accountId });
        return cents;
      });
    },

    /** Cuánto se apartó de ese ingreso. */
    savedFrom: async (userId: number, incomeId: number): Promise<Cents> => (await savings.takenFrom(userId, incomeId)).reduce((sum, e) => sum + e.amountCents, 0),

    /** El ingreso se borró o cambió: lo que se apartó de él vuelve, menos lo que ya se retiró. Dentro de `uow.run`. */
    async giveBack(userId: number, incomeId: number): Promise<void> {
      for (const e of await savings.takenFrom(userId, incomeId)) {
        const back = Math.min(e.amountCents, Math.max(0, await savings.generalTotal(userId)));
        await savings.resize(userId, e.id, e.amountCents - back);
        if (monthOf(e.date) < monthOf(today())) await settleArrears(userId, -back);
      }
    },

    /**
     * Retira del ahorro general: vuelve a estar disponible. Lo de una meta se retira desde la meta. Con `toSpend`, lo que se
     * había apartado este mes no se vuelve a pedir; si no, sigue reservado hasta apartarlo otra vez. Devuelve cómo deshacerlo.
     */
    async withdraw(userId: number, amountCents: Cents, requestId?: string, toSpend: FinancialProfile | null = null, accountId: number | null = null): Promise<{ undo: () => Promise<void> }> {
      assertAmount(amountCents);
      const waived = await uow.run(async () => {
        const saved = await savings.generalTotal(userId);
        if (amountCents > saved) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
        await assertAccount(accounts, userId, accountId);
        await ledger.lockOverspent(userId, today());
        const before = toSpend ? (await owed(userId, toSpend)).settled.pendingCents : 0;
        if (!(await savings.add(userId, today(), -amountCents, null, requestId, { accountId })) || !toSpend) return 0;
        const reopened = Math.max(0, (await owed(userId, toSpend)).settled.pendingCents - before);
        await waive(userId, toSpend, reopened);
        return reopened;
      });
      return {
        async undo() {
          if (!toSpend || !requestId) return;
          await undo(userId, toSpend, requestId);
          await uow.run(() => waive(userId, toSpend, -waived));
        },
      };
    },

    /** Completa la meta del mes que acaba de terminar, dentro del margen. */
    async setAsideForLastMonth(userId: number, profile: FinancialProfile, amountCents: Cents, requestId?: string): Promise<void> {
      assertAmount(amountCents);
      const date = lastMonthOpen(today());
      if (date === null || date < profile.openingDate) throw new DomainError('FECHA_PASADA', 'fecha');
      await uow.run(async () => {
        if (amountCents > (await spendable(userId, profile))) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
        if (await savings.add(userId, date, amountCents, null, requestId)) await settleArrears(userId, amountCents);
      });
    },

    /**
     * Corrige el ahorro que ya se gastó: baja lo anotado hasta lo que hay de verdad en el saldo. Primero el ahorro general y
     * después las metas, desde la más nueva. Ese ahorro no se vuelve a pedir este mes. Devuelve cuánto y cómo deshacerlo.
     */
    releaseSpent: (userId: number, profile: FinancialProfile, requestId: string): Promise<{ cents: Cents; undo: () => Promise<void> }> =>
      uow.run(async () => {
        const [general, entries, free] = await Promise.all([savings.generalTotal(userId), savings.goalEntries(userId), spendable(userId, profile)]);
        const goals = new Map<number, Cents>();
        for (const e of entries) goals.set(e.goalId, (goals.get(e.goalId) ?? 0) + e.amountCents);
        const buckets: [number | null, Cents][] = [[null, general], ...[...goals].sort(([a], [b]) => b - a)];
        let left = Math.max(0, -free);
        const before = (await owed(userId, profile)).settled.pendingCents;
        const keys: string[] = [];
        for (const [goalId, saved] of buckets) {
          const cents = Math.min(left, Math.max(0, saved));
          if (cents === 0) continue;
          keys.push(`${requestId}-${keys.length}`);
          await savings.add(userId, today(), -cents, goalId, keys[keys.length - 1]);
          left -= cents;
        }
        const reopened = Math.max(0, (await owed(userId, profile)).settled.pendingCents - before);
        await waive(userId, profile, reopened);
        return {
          cents: Math.max(0, -free) - left,
          undo: () =>
            uow.run(async () => {
              for (const key of keys) await savings.removeByRequest(userId, key);
              await waive(userId, profile, -reopened);
            }),
        };
      }),

    /** Deshace lo que se apartó o retiró con esa clave, como si no hubiera pasado. */
    undo,
  };
};
