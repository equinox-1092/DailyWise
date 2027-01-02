import { type Assignable, type AssignableInputs, assignableMoney, assignablePeriods } from '@/app/features/budget/domain/assignable';
import { budgetWindow } from '@/app/features/budget/domain/budget-window';
import { canAfford, type Affordability } from '@/app/features/budget/domain/affordability';
import { computeDailyBudget, type DailyBudget, type DailyBudgetInputs, remainingToday, surplusCents } from '@/app/features/budget/domain/daily-budget';
import { bigIncome, type DatedDue, duesHorizon, monthBefore, NO_SALARY, periodStart, reservedCents, type SalaryStatus, salaryStatus } from '@/app/features/budget/domain/salary';
import { makeSavingsState } from '@/app/features/budget/application/savings-state';
import { lastMonthOpen } from '@/app/features/budget/application/savings';
import { reservable, settleMonth } from '@/app/features/budget/domain/savings';
import { addDays, addMonths, diffDays, endOfMonth, type LocalDate, limaToday, maxDate, type MonthKey, monthOf, startOfMonth } from '@/app/shared/domain/calendar';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import { dayStatus, type DayStatus } from '@/app/features/budget/domain/traffic-light';
import { ensureOccurrences } from '@/app/features/fixed-payments/application/fixed-occurrences';
import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import type { MovementRepository } from '@/app/features/movements/domain/movement-repository';
import type { LedgerRepository, ProfileRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';

export interface BudgetDeps {
  clock: Clock;
  uow: UnitOfWork;
  profiles: ProfileRepository;
  ledger: LedgerRepository;
  savings: SavingsRepository;
  fixedPayments: FixedPaymentRepository;
  movements: MovementRepository;
  /** Lo que se debe de tarjetas y préstamos y vence hasta `until`, con lo registrado antes de `before`. */
  owed: (userId: number, until: LocalDate, before: LocalDate) => Promise<{ dueDate: LocalDate; amountCents: Cents }[]>;
  /** Límite al mes de una categoría. 0: sin límite. */
  categoryLimit: (userId: number, categoryId: number) => Promise<Cents>;
}

export interface SavingsStatus {
  monthTargetCents: Cents;
  /** Lo apartado para la meta de este mes: primero se paga lo atrasado, y un retiro usa primero lo de meses anteriores. */
  setAsideThisMonthCents: Cents;
  /** Cuánto creció el ahorro para la meta de este mes: con esto se cumple el mes. Negativo si se retiró más. */
  grewThisMonthCents: Cents;
  incomeThisMonthCents: Cents;
  /** Lo apartado (ahorro y metas) que el monto del día descontó de lo que tenías al calcularlo. */
  savedBeforeTodayCents: Cents;
  /** Lo que se puede apartar ahora de lo que falta, sin tocar los pagos ni el colchón. */
  pendingNowCents: Cents;
  /** De eso, lo de meses anteriores. */
  carriedCents: Cents;
  /** Lo ahorrado antes que ya cuenta para la meta de este mes. */
  countedCents: Cents;
  /** Ahorro y metas que ya no están en el saldo: se gastaron. */
  uncoveredCents: Cents;
  totalSavedCents: Cents;
  /** Lo que se puede retirar aquí: el ahorro que no es de una meta. */
  generalCents: Cents;
  /** De eso, lo de meses anteriores: retirar más toca lo apartado este mes. */
  olderCents: Cents;
}

export interface HomeData {
  today: LocalDate;
  budget: DailyBudget;
  spentTodayCents: Cents;
  /** Lo que se puede gastar hoy. Nunca más que lo libre de verdad: apartar o prestar también lo baja. */
  remainingCents: Cents;
  /** true si lo limita el dinero que hay y no el monto del día. */
  limitedByMoney: boolean;
  /** Con un ingreso desde este monto, hoy se da el sueldo por cobrado y cuenta hoy mismo. null: hoy no se espera. */
  salaryFromCents: Cents | null;
  /** Con sueldo fijo, lo que sobrará al terminar el periodo: se puede gastar sin pasarse, y se propone apartarlo. */
  surplusCents: Cents;
  /** Lo que ya se gastó hoy de ese sobrante. */
  fromSurplusCents: Cents;
  /** Lo que falta ahora para tus compromisos. El monto del día no cambia, pero si ya se arregló deja de avisar. */
  shortfallCents: Cents;
  balanceCents: Cents;
  status: DayStatus;
  savings: SavingsStatus;
  /** Ingreso fijo: cobro vencido sin registrar. */
  salaryDue: { date: LocalDate; amountCents: Cents } | null;
  /** Si hoy entró dinero: presupuesto estimado para mañana. */
  tomorrowBudgetCents: Cents;
}

/** El gasto que se acaba de guardar, para avisar cómo quedó el día. */
export interface AfterExpense {
  remainingCents: Cents;
  nearLimit: boolean;
  /** Con este gasto la categoría pasó su límite. Los siguientes no insisten. */
  overCategory: boolean;
  fromSurplusCents: Cents;
}

export const makeBudget = (deps: BudgetDeps) => {
  const { clock, uow, profiles, ledger, savings, fixedPayments, movements, owed } = deps;
  const today = () => limaToday(clock.now());
  const state = makeSavingsState(deps);

  /** Cómo va el sueldo: con lo de antes de `date`, con lo de ese día, y cuánto llegó ese día si con eso se completó. */
  const salaryOn = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<{ before: SalaryStatus; now: SalaryStatus; arrivedCents: Cents }> => {
    if (profile.incomeType === 'VARIABLE') {
      const [[income], net, saved] = await Promise.all([
        ledger.incomeByDay(userId, date, date),
        ledger.netBetween(userId, profile.openingDate, date),
        savings.totalBefore(userId, date),
      ]);
      const now = bigIncome(profile.openingBalanceCents + net - saved, income?.cents ?? 0);
      return { before: NO_SALARY, now, arrivedCents: now.missingCents === 0 ? (income?.cents ?? 0) : 0 };
    }
    const incomes = await ledger.incomeByDay(userId, maxDate(addDays(date, -80), profile.openingDate), date);
    const now = salaryStatus(profile, date, incomes);
    const before = salaryStatus(profile, date, incomes.filter((i) => i.date < date));
    const arrived = (before.dueOn !== null && now.dueOn === null) || (!before.nextPaid && now.nextPaid);
    return { before, now, arrivedCents: arrived ? (incomes.find((i) => i.date === date)?.cents ?? 0) : 0 };
  };

  /** Pagos fijos, tarjetas y deudas por pagar, con lo registrado antes de `before`, hasta donde haga falta para `until`. */
  const duesFor = async (userId: number, date: LocalDate, until: LocalDate, before: LocalDate): Promise<DatedDue[]> => {
    await ensureOccurrences(deps, userId, addMonths(monthOf(date), -1), addMonths(monthOf(until), 1));
    const horizon = duesHorizon(until);
    const [fixed, others] = await Promise.all([fixedPayments.pendingAfter(userId, '0000-01-01', horizon, before), owed(userId, horizon, before)]);
    const since = { SEMANAL: (d: LocalDate) => addDays(d, -7), MENSUAL: monthBefore, ANUAL: (d: LocalDate) => addDays(d, -365) };
    return [...fixed.map(({ dueDate, amountCents, frequency }) => ({ dueDate, amountCents, since: since[frequency](dueDate) })), ...others.map(({ dueDate, amountCents }) => ({ dueDate, amountCents, since: monthBefore(dueDate) }))];
  };

  /**
   * Entradas del presupuesto de `date` con lo registrado antes de `before`. Por defecto, como a las 00:00 de ese día.
   * Solo el sueldo cuenta el mismo día en que llega: el día de cobro ya es del periodo nuevo.
   */
  const inputsAt = async (userId: number, profile: FinancialProfile, date: LocalDate, before = date): Promise<DailyBudgetInputs> => {
    const salary = await salaryOn(userId, profile, date);
    const wholeDay = before > date;
    const status = wholeDay || salary.arrivedCents > 0 ? salary.now : salary.before;
    const salaryCents = wholeDay ? 0 : salary.arrivedCents;
    const window = budgetWindow(profile, date, status);
    const start = periodStart(profile, date, status);
    const [net, savedTotal, month, dues, spent] = await Promise.all([
      ledger.netBetween(userId, profile.openingDate, before),
      savings.totalBefore(userId, before),
      state.at(userId, profile, monthOf(date), before, salaryCents > 0),
      duesFor(userId, date, window.fixedPaymentsUntil, before),
      start && start < date ? ledger.activityBetween(userId, start, addDays(date, -1)) : Promise.resolve([]),
    ]);
    const availableCents = profile.openingBalanceCents + net + salaryCents - savedTotal;
    const pendingFixedCents = reservedCents(profile, date, status, window.fixedPaymentsUntil, dues);
    return {
      date,
      availableCents,
      pendingSavingsCents: reservable(month.settled.pendingCents, availableCents - pendingFixedCents - profile.cushionCents),
      pendingFixedCents,
      cushionCents: profile.cushionCents,
      daysToCover: window.days,
      windowEnd: window.endDate,
      windowReason: window.reason,
      salaryCents,
      period: start === null ? null : { spentCents: spent.reduce((sum, d) => sum + d.spentCents, 0), days: diffDays(start, window.endDate) + 1 },
    };
  };

  const computeAt = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<DailyBudget> =>
    computeDailyBudget(await inputsAt(userId, profile, date));

  /**
   * Presupuesto de un día: se calcula una vez y queda fijo. Cambia solo si ese día llega el sueldo o se edita el perfil.
   * Para un día pasado sin cálculo, se fija ahora. No se puede llamar dentro de `uow.run`.
   */
  const budgetFor = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<DailyBudget> => {
    const now = clock.now();
    if (await ledger.hasFutureSnapshots(userId, date, now)) await uow.run(() => ledger.discardFutureSnapshots(userId, date, now));
    const [stored, { arrivedCents }] = await Promise.all([ledger.getSnapshot(userId, date), salaryOn(userId, profile, date)]);
    if (stored && !stored.stale && stored.salaryCents === arrivedCents) return stored;
    const computed = await computeAt(userId, profile, date);
    // Un día que ya pasó no baja: el usuario se guio por el monto que vio. Salvo que se borrara el ingreso que lo subió.
    const budget = stored && date < today() && arrivedCents >= stored.salaryCents && computed.budgetCents < stored.budgetCents ? { ...stored, salaryCents: arrivedCents } : computed;
    // El sueldo es dinero nuevo de verdad: ahí la racha se juzga con el monto nuevo.
    const capCents = stored && stored.salaryCents === arrivedCents ? stored.capCents : null;
    await uow.run(() => ledger.saveSnapshot(userId, { ...budget, capCents }, now, stored !== null));
    return (await ledger.getSnapshot(userId, date)) ?? budget;
  };

  const todayBudget = async (userId: number, profile: FinancialProfile) => {
    const date = today();
    const { orphan, ...mark } = await state.startMark(userId, profile, monthOf(date));
    if (orphan) await uow.run(() => savings.saveMark(userId, mark));
    return budgetFor(userId, profile, date);
  };

  /** Lo que queda hoy, sin pasar de lo que de verdad está libre ahora. */
  const leftToday = async (userId: number, profile: FinancialProfile, date: LocalDate) => {
    const [budget, spent, now] = await Promise.all([todayBudget(userId, profile), ledger.spentOn(userId, date), inputsAt(userId, profile, date, addDays(date, 1))]);
    const planned = remainingToday(budget, spent);
    const current = computeDailyBudget(now);
    const free = Math.max(0, current.freeCents);
    // Lo que sobraba al empezar el día, menos lo que ya se apartó. Lo gastado de más sale primero de ahí.
    const surplus = Math.max(0, Math.min(surplusCents(budget), free - planned - budget.budgetCents * (budget.daysToCover - 1)));
    const fromSurplusCents = Math.min(surplus, Math.max(0, -planned));
    const left = planned + fromSurplusCents;
    const limitedByMoney = left > free;
    return { budget, spent, remainingCents: limitedByMoney ? free : left, limitedByMoney, surplusCents: surplus - fromSurplusCents, fromSurplusCents, shortfallCents: Math.min(budget.shortfallCents, current.shortfallCents) };
  };

  const savingsStatus = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<SavingsStatus> => {
    const tomorrow = addDays(date, 1);
    const [month, savedTotal, savedBeforeToday, general, net, inputs] = await Promise.all([
      state.at(userId, profile, monthOf(date), tomorrow),
      savings.totalBefore(userId, tomorrow),
      savings.totalBefore(userId, date),
      savings.generalTotal(userId),
      ledger.netBetween(userId, profile.openingDate, tomorrow),
      inputsAt(userId, profile, date, tomorrow),
    ]);
    const freeCents = profile.openingBalanceCents + net - savedTotal;
    return {
      monthTargetCents: month.targetCents,
      setAsideThisMonthCents: month.settled.doneCents,
      grewThisMonthCents: month.savedCents,
      incomeThisMonthCents: month.facts.incomeCents + month.facts.lateIncomeCents,
      pendingNowCents: inputs.pendingSavingsCents,
      carriedCents: Math.min(month.settled.arrearsCents, inputs.pendingSavingsCents),
      countedCents: month.start.countedCents,
      uncoveredCents: Math.max(0, Math.min(savedTotal, -freeCents)),
      olderCents: month.olderCents,
      totalSavedCents: savedTotal,
      savedBeforeTodayCents: savedBeforeToday,
      generalCents: general,
    };
  };

  /** Ingreso fijo: cobro vencido sin registrar. */
  const salaryDue = async (userId: number, profile: FinancialProfile, date: LocalDate) => {
    const { now } = await salaryOn(userId, profile, date);
    return now.dueOn && profile.fixedIncome ? { date: now.dueOn, amountCents: profile.fixedIncome.amountCents } : null;
  };

  /** Lo que hace falta para `assignableMoney`. No depende de la meta de ahorro: sirve para probar otra sin volver a leer. */
  const assignableInputs = async (userId: number, profile: FinancialProfile): Promise<AssignableInputs> => {
    const date = today();
    const before = addDays(date, 1);
    const { now } = await salaryOn(userId, profile, date);
    const periods = assignablePeriods(profile, date, now);
    const [net, savedTotal, month, dues] = await Promise.all([
      ledger.netBetween(userId, profile.openingDate, before),
      savings.totalBefore(userId, before),
      state.at(userId, profile, monthOf(date), before),
      duesFor(userId, date, periods[periods.length - 1].until, before),
    ]);
    return {
      balanceCents: profile.openingBalanceCents + net,
      savedCents: savedTotal,
      month: month.facts,
      salary: now,
      pendingUntil: periods.map((p) => reservedCents(profile, p.date, p.salary, p.until, dues)),
    };
  };

  /** Lo ahorrado que se puede contar: lo de antes del mes que se está completando, si sigue ahí. */
  const countable = async (userId: number, profile: FinancialProfile): Promise<Cents> => {
    const [month, before] = [monthOf(today()), addDays(today(), 1)];
    const now = await state.at(userId, profile, month, before);
    if (settleMonth(profile, month, { ...now.facts, countedCents: 0 }).arrearsCents === 0) return now.olderCents;
    return Math.min(now.olderCents, (await state.at(userId, profile, addMonths(month, -1), before)).olderCents);
  };

  return {
    today,
    todayBudget,
    budgetFor,
    savingsStatus,
    pendingSalary: (userId: number, profile: FinancialProfile) => salaryDue(userId, profile, today()),

    async home(userId: number, profile: FinancialProfile): Promise<HomeData> {
      const date = today();
      const tomorrow = addDays(date, 1);
      const [left, net, netBefore, totals, savingsInfo, salary, due, next] = await Promise.all([
        leftToday(userId, profile, date),
        ledger.netBetween(userId, profile.openingDate, tomorrow),
        ledger.netBetween(userId, profile.openingDate, date),
        movements.totalsBetween(userId, startOfMonth(monthOf(date)), date),
        savingsStatus(userId, profile, date),
        salaryOn(userId, profile, date),
        salaryDue(userId, profile, date),
        computeAt(userId, profile, tomorrow),
      ]);
      const { budget, spent } = left;
      return {
        today: date,
        budget,
        spentTodayCents: spent,
        remainingCents: left.remainingCents,
        limitedByMoney: left.limitedByMoney,
        salaryFromCents: salary.now.missingCents || null,
        surplusCents: left.surplusCents,
        fromSurplusCents: left.fromSurplusCents,
        shortfallCents: left.shortfallCents,
        balanceCents: profile.openingBalanceCents + net,
        status: dayStatus({
          budgetCents: budget.budgetCents,
          shortfallCents: left.shortfallCents,
          spentTodayCents: spent - left.fromSurplusCents,
          monthExpensesCents: totals.expenseCents,
          monthUnnecessaryCents: totals.unnecessaryCents,
        }),
        savings: {
          ...savingsInfo,
          // Los primeros días lo apartado se anota en el mes anterior: sin esto, el desglose lo sumaría a un monto que ya lo incluía.
          savedBeforeTodayCents: Math.min(savingsInfo.savedBeforeTodayCents, Math.max(0, profile.openingBalanceCents + netBefore + budget.salaryCents - budget.availableCents)),
        },
        salaryDue: due,
        tomorrowBudgetCents: next.budgetCents,
      };
    },

    /**
     * Lo disponible hoy y, si no se registra nada más, en los días siguientes. Para el widget: sigue bien al cambiar
     * el día aunque la app no se abra. No guarda nada de los días futuros.
     */
    async forecast(userId: number, profile: FinancialProfile, days: number): Promise<{ date: LocalDate; cents: Cents }[]> {
      const date = today();
      const result = [{ date, cents: (await leftToday(userId, profile, date)).remainingCents }];
      for (let i = 1; i < days; i += 1) {
        const next = await computeAt(userId, profile, addDays(date, i));
        result.push({ date: next.date, cents: next.budgetCents });
      }
      return result;
    },

    /** "¿Me alcanza?": simula una compra hoy. No guarda nada (ni movimiento ni presupuesto de mañana). */
    async canIAfford(userId: number, profile: FinancialProfile, priceCents: Cents): Promise<Affordability> {
      assertAmount(priceCents);
      const date = today();
      const [left, tomorrow] = await Promise.all([leftToday(userId, profile, date), inputsAt(userId, profile, addDays(date, 1))]);
      return canAfford(priceCents, left.remainingCents, tomorrow, left.surplusCents);
    },

    /** Dinero para repartir entre las categorías este mes, con todo lo registrado hasta ahora. */
    async assignable(userId: number, profile: FinancialProfile): Promise<Assignable> {
      return assignableMoney(profile, today(), await assignableInputs(userId, profile));
    },

    assignableInputs,
    /** Cómo quedó o va el ahorro de un mes, con todo lo registrado hasta ahora. */
    savingsMonth: (userId: number, profile: FinancialProfile, month: MonthKey) => state.at(userId, profile, month, addDays(today(), 1)),

    /** Antes de cambiar el perfil: lo que faltaba apartar y la meta del mes que terminó se quedan como estaban. En `uow.run`. */
    async rememberGoal(userId: number, profile: FinancialProfile): Promise<void> {
      const [month, before] = [monthOf(today()), addDays(today(), 1)];
      const mark = await state.markFor(userId, profile, month, before);
      const ended = addMonths(month, -1);
      const lastTargetCents = mark.lastTargetCents ?? (ended >= monthOf(profile.openingDate) ? (await state.at(userId, profile, ended, before)).targetCents : null);
      await state.save(userId, profile, { ...mark, lastTargetCents }, before);
    },

    /** "Ya no reservar eso": lo que faltó apartar en meses anteriores deja de reservarse. */
    async skipCarried(userId: number, profile: FinancialProfile): Promise<{ undo: () => Promise<void> }> {
      const month = monthOf(today());
      const last = await savings.lastMark(userId, month);
      const mark = await state.markFor(userId, profile, month, addDays(today(), 1));
      // Lo contado que ya bajaba lo atrasado se va con él: si no, bajaría la meta de este mes.
      const countedCents = Math.max(0, mark.countedCents - mark.carriedCents);
      await uow.run(() => state.save(userId, profile, { ...mark, carriedCents: 0, countedCents }, addDays(today(), 1)));
      return { undo: () => uow.run(() => (last?.month === month ? savings.saveMark(userId, last) : savings.removeMark(userId, month))) };
    },

    countable,

    /**
     * Lo ahorrado antes cuenta, o deja de contar, para lo que falta apartar. Solo este mes. Mientras el mes anterior se puede
     * completar, baja también su meta: si no, la racha pediría lo que aquí ya no se pide. El monto de hoy se calcula otra vez.
     */
    countSaved: (userId: number, profile: FinancialProfile, on: boolean): Promise<void> =>
      uow.run(async () => {
        const [month, before, ended] = [monthOf(today()), addDays(today(), 1), lastMonthOpen(today())];
        const mark = await state.markFor(userId, profile, month, before);
        const countedCents = on ? await countable(userId, profile) : 0;
        let { lastTargetCents } = mark;
        if (ended !== null && ended >= profile.openingDate) {
          const last = (await state.at(userId, profile, monthOf(ended), before)).targetCents;
          lastTargetCents = Math.max(0, last + Math.min(mark.countedCents, mark.carriedCents) - Math.min(countedCents, mark.carriedCents));
        }
        await state.save(userId, profile, { ...mark, countedCents, lastTargetCents }, before);
        await ledger.reopenSnapshot(userId, today());
      }),

    /** Cómo quedó hoy después de guardar un gasto de `cents` en una categoría. */
    async afterExpense(userId: number, profile: FinancialProfile, categoryId: number | null, cents: Cents): Promise<AfterExpense> {
      const month = monthOf(today());
      const [home, totals] = await Promise.all([this.home(userId, profile), movements.totalsBetween(userId, startOfMonth(month), endOfMonth(month))]);
      const limit = categoryId === null ? 0 : await deps.categoryLimit(userId, categoryId);
      const row = totals.byCategory.find((x) => x.categoryId === categoryId);
      // Los pagos fijos no gastan el límite: se reservan aparte.
      const spent = row ? row.spentCents - row.fixedCents : 0;
      return { remainingCents: home.remainingCents, nearLimit: home.status.reason === 'CERCA_DEL_LIMITE', overCategory: limit > 0 && spent > limit && spent - cents <= limit, fromSurplusCents: home.fromSurplusCents };
    },

    async loadProfile(userId: number): Promise<FinancialProfile | null> {
      return (await profiles.get(userId)).profile;
    },
  };
};

export type BudgetUseCases = ReturnType<typeof makeBudget>;
