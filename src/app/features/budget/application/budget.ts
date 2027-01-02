import { type Assignable, type AssignableInputs, assignableMoney, assignablePeriods } from '@/app/features/budget/domain/assignable';
import { budgetWindow } from '@/app/features/budget/domain/budget-window';
import { canAfford, type Affordability } from '@/app/features/budget/domain/affordability';
import { computeDailyBudget, type DailyBudget, type DailyBudgetInputs, remainingToday, surplusCents } from '@/app/features/budget/domain/daily-budget';
import { type DatedDue, duesHorizon, monthBefore, NO_SALARY, periodStart, reservedCents, type SalaryStatus, salaryStatus } from '@/app/features/budget/domain/salary';
import { makeSavingsState } from '@/app/features/budget/application/savings-state';
import { lastMonthOpen } from '@/app/features/budget/application/savings';
import { reservable, savingsBase, savingsDueSoFar, savingsRuleIn, settleMonth } from '@/app/features/budget/domain/savings';
import { type SavingsPeriod, savingsPeriods } from '@/app/features/budget/domain/savings-history';
import { addDays, addMonths, diffDays, endOfMonth, type LocalDate, limaToday, maxDate, type MonthKey, monthOf, startOfMonth } from '@/app/shared/domain/calendar';
import { assertSchedule, type FinancialProfile, type SavingsPlan } from '@/app/features/budget/domain/financial-profile';
import { assertAmount, basisPointsOf, type Cents } from '@/app/shared/domain/money';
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
  /** Lo que se debe de tarjetas y préstamos y vence hasta `until`, con lo registrado antes de `before`. `without`: sin las compras con tarjeta de ese día. */
  owed: (userId: number, until: LocalDate, before: LocalDate, without?: LocalDate) => Promise<{ dueDate: LocalDate; amountCents: Cents }[]>;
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
  /** Lo que se puede gastar hoy. Nunca más que lo libre de verdad. */
  remainingCents: Cents;
  /** true si lo limita el dinero que hay y no el monto del día, o si ya no queda nada libre. */
  limitedByMoney: boolean;
  /** Con un ingreso desde este monto, hoy se da el sueldo por cobrado. null: hoy no se espera. */
  salaryFromCents: Cents | null;
  /** Con sueldo fijo, lo que sobrará al terminar el periodo: se puede gastar sin pasarse, y se propone apartarlo. */
  surplusCents: Cents;
  /** Lo que ya se gastó hoy de ese sobrante. */
  fromSurplusCents: Cents;
  /** Lo que falta ahora para tus compromisos. */
  shortfallCents: Cents;
  balanceCents: Cents;
  status: DayStatus;
  savings: SavingsStatus;
  /** Ingreso fijo: cobro vencido sin registrar. */
  salaryDue: { date: LocalDate; amountCents: Cents } | null;
  /** Presupuesto estimado para mañana. */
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

/** Lo que se guarda de un día. Si nada cambió, no se escribe. */
const SNAPSHOT_KEYS = ['budgetCents', 'freeCents', 'availableCents', 'pendingSavingsCents', 'pendingFixedCents', 'cushionCents', 'daysToCover', 'windowEnd', 'windowReason', 'salaryCents'] as const;

export const makeBudget = (deps: BudgetDeps) => {
  const { clock, uow, profiles, ledger, savings, fixedPayments, movements, owed } = deps;
  const today = () => limaToday(clock.now());
  const state = makeSavingsState(deps);

  /** Cómo va el sueldo con lo registrado antes de `before`. Con ingreso variable no se espera ninguno. */
  const salaryAt = async (userId: number, profile: FinancialProfile, date: LocalDate, before: LocalDate): Promise<SalaryStatus> =>
    profile.incomeType === 'VARIABLE' ? NO_SALARY : salaryStatus(profile, date, await ledger.incomeByDay(userId, maxDate(addDays(date, -80), profile.openingDate), addDays(before, -1)));

  /** Pagos fijos, tarjetas y deudas por pagar, con lo registrado antes de `before`, hasta donde haga falta para `until`. */
  const duesFor = async (userId: number, date: LocalDate, until: LocalDate, before: LocalDate, without?: LocalDate): Promise<DatedDue[]> => {
    await ensureOccurrences(deps, userId, addMonths(monthOf(date), -1), addMonths(monthOf(until), 1));
    const horizon = duesHorizon(until);
    const [fixed, others] = await Promise.all([fixedPayments.pendingAfter(userId, '0000-01-01', horizon, before), owed(userId, horizon, before, without)]);
    const since = { SEMANAL: (d: LocalDate) => addDays(d, -7), MENSUAL: monthBefore, ANUAL: (d: LocalDate) => addDays(d, -365) };
    return [...fixed.map(({ dueDate, amountCents, frequency }) => ({ dueDate, amountCents, since: since[frequency](dueDate) })), ...others.map(({ dueDate, amountCents }) => ({ dueDate, amountCents, since: monthBefore(dueDate) }))];
  };

  /**
   * Entradas del presupuesto de `date` con lo registrado antes de `before`. Con `live`, como si lo gastado ese día aún no se
   * hubiera gastado: un ingreso, un ahorro, un retiro o un pago cambian el monto en el momento, y un gasto solo baja lo que queda.
   */
  const inputsAt = async (userId: number, profile: FinancialProfile, date: LocalDate, before = date, live = false): Promise<DailyBudgetInputs> => {
    const status = await salaryAt(userId, profile, date, before);
    const window = budgetWindow(profile, date, status);
    const start = periodStart(profile, date, status);
    const [net, savedTotal, month, dues, spent, spentToday, income, savedBefore, generalNow, generalBefore] = await Promise.all([
      ledger.netBetween(userId, profile.openingDate, before),
      savings.totalBefore(userId, before),
      state.at(userId, profile, monthOf(date), before),
      duesFor(userId, date, window.fixedPaymentsUntil, before, live ? date : undefined),
      start && start < date ? ledger.activityBetween(userId, start, addDays(date, -1)) : Promise.resolve([]),
      live && date >= profile.openingDate ? ledger.cashSpentOn(userId, date) : 0,
      live ? ledger.incomeByDay(userId, date, date) : [],
      live ? savings.totalBefore(userId, date) : 0,
      live ? savings.generalBefore(userId, before) : 0,
      live ? savings.generalBefore(userId, date) : 0,
    ]);
    const availableCents = profile.openingBalanceCents + net + spentToday - savedTotal;
    const pendingFixedCents = reservedCents(profile, date, status, window.fixedPaymentsUntil, dues);
    // Apartar hoy lo que iba a sobrar no cambia cuánto es un día normal: si no, ahorrar de más bajaría lo de hoy.
    const due = live ? settleMonth(profile, monthOf(date), { ...month.facts, setAsideCents: Math.max(0, month.facts.setAsideCents - Math.max(0, generalNow - generalBefore)) }).pendingCents - month.settled.pendingCents : 0;
    const savedExtra = live ? Math.max(0, savedTotal - savedBefore - due) : 0;
    return {
      date,
      availableCents,
      pendingSavingsCents: reservable(month.settled.pendingCents, availableCents - pendingFixedCents - profile.cushionCents),
      pendingFixedCents,
      cushionCents: profile.cushionCents,
      daysToCover: window.days,
      windowEnd: window.endDate,
      windowReason: window.reason,
      salaryCents: income[0]?.totalCents ?? 0,
      period: start === null ? null : { spentCents: spent.reduce((sum, d) => sum + d.spentCents, savedExtra), days: diffDays(start, window.endDate) + 1 },
    };
  };

  const computeAt = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<DailyBudget> =>
    computeDailyBudget(await inputsAt(userId, profile, date));

  /**
   * Presupuesto de un día. El de hoy se calcula cada vez con todo lo registrado, y se guarda para la racha. El de un día que ya
   * pasó queda como terminó, salvo que cambien los ingresos de ese día. No se puede llamar dentro de `uow.run`.
   */
  const budgetFor = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<DailyBudget> => {
    const now = clock.now();
    if (await ledger.hasFutureSnapshots(userId, date, now)) await uow.run(() => ledger.discardFutureSnapshots(userId, date, now));
    const [stored, incomes, spent] = await Promise.all([ledger.getSnapshot(userId, date), ledger.incomeByDay(userId, date, date), ledger.spentOn(userId, date)]);
    const income = incomes[0]?.totalCents ?? 0;
    const past = date < today();
    if (past && stored && !stored.stale && stored.salaryCents === income) return stored;
    const computed = computeDailyBudget(await inputsAt(userId, profile, date, addDays(date, 1), true));
    // Un día que ya pasó no baja: el usuario se guio por el monto que vio. Hoy, apartar o reservar más no vuelve un exceso lo que
    // ya se había gastado dentro del monto. Ninguna de las dos vale si se borró el ingreso que lo subió.
    const least = !stored || income < stored.salaryCents ? 0 : past ? stored.budgetCents : Math.min(stored.budgetCents, spent);
    const budget = { ...computed, budgetCents: Math.max(computed.budgetCents, least) };
    // La racha recuerda el menor monto al cambiar el perfil; lo que entra de verdad lo sube en lo mismo.
    const capCents = stored && stored.capCents !== null ? Math.max(0, stored.capCents + income - stored.salaryCents) : null;
    const same = stored && !stored.stale && stored.capCents === capCents && SNAPSHOT_KEYS.every((key) => stored[key] === budget[key]);
    if (!same) await uow.run(() => ledger.saveSnapshot(userId, { ...budget, capCents }, now, stored !== null));
    return budget;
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
    // Lo que sobra con lo registrado hasta ahora. Lo gastado de más sale primero de ahí.
    const surplus = Math.max(0, Math.min(surplusCents(budget), free - planned - budget.budgetCents * (budget.daysToCover - 1)));
    const fromSurplusCents = Math.min(surplus, Math.max(0, -planned));
    const left = planned + fromSurplusCents;
    const limitedByMoney = left > free || (left === 0 && free === 0);
    return { budget, spent, remainingCents: limitedByMoney ? free : left, limitedByMoney, surplusCents: surplus - fromSurplusCents, fromSurplusCents, shortfallCents: Math.min(budget.shortfallCents, current.shortfallCents) };
  };

  const savingsStatus = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<SavingsStatus> => {
    const tomorrow = addDays(date, 1);
    const [month, savedTotal, general, net, inputs] = await Promise.all([
      state.at(userId, profile, monthOf(date), tomorrow),
      savings.totalBefore(userId, tomorrow),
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
      generalCents: general,
    };
  };

  /** Ingreso fijo: cobro vencido sin registrar. */
  const salaryDue = async (userId: number, profile: FinancialProfile, date: LocalDate) => {
    const now = await salaryAt(userId, profile, date, addDays(date, 1));
    return now.dueOn && profile.fixedIncome ? { date: now.dueOn, amountCents: profile.fixedIncome.amountCents } : null;
  };

  /** Lo que hace falta para `assignableMoney`. No depende de la meta de ahorro: sirve para probar otra sin volver a leer. */
  const assignableInputs = async (userId: number, profile: FinancialProfile): Promise<AssignableInputs> => {
    const date = today();
    const before = addDays(date, 1);
    const now = await salaryAt(userId, profile, date, before);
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

  const saveProfile = async (userId: number, next: FinancialProfile): Promise<FinancialProfile> => {
    await uow.run(() => profiles.save(userId, next));
    return next;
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
      const [left, net, totals, savingsInfo, salary, due, next] = await Promise.all([
        leftToday(userId, profile, date),
        ledger.netBetween(userId, profile.openingDate, tomorrow),
        movements.totalsBetween(userId, startOfMonth(monthOf(date)), date),
        savingsStatus(userId, profile, date),
        salaryAt(userId, profile, date, tomorrow),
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
        salaryFromCents: salary.missingCents || null,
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
        savings: savingsInfo,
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
      await uow.run(async () => {
        await ledger.lockOverspent(userId, today());
        await state.save(userId, profile, { ...mark, carriedCents: 0, countedCents }, addDays(today(), 1));
      });
      return { undo: () => uow.run(() => (last?.month === month ? savings.saveMark(userId, last) : savings.removeMark(userId, month))) };
    },

    /** El ahorro mes a mes desde que empezó a usar la app, con sus operaciones. */
    async savingsHistory(userId: number, profile: FinancialProfile): Promise<SavingsPeriod[]> {
      const [last, before] = [monthOf(today()), addDays(today(), 1)];
      const months: MonthKey[] = [];
      for (let m = monthOf(profile.openingDate); m <= last; m = addMonths(m, 1)) months.push(m);
      // Cada mes con la meta que tenía: cambiarla después no reescribe el historial.
      const rules = months.map((m) => ({ ...profile, savings: savingsRuleIn(profile, m) }));
      const [entries, ...facts] = await Promise.all([savings.entries(userId), ...rules.map((rule, i) => state.at(userId, rule, months[i], before))]);
      return savingsPeriods(
        facts.map(({ facts: f, settled, targetCents }, i) => {
          const rule = rules[i];
          const base = savingsBase(rule, f.incomeCents, months[i]);
          const due = savingsDueSoFar(rule, f.incomeCents, months[i]) + savingsDueSoFar(rule, f.lateIncomeCents, months[i]);
          // Antes de guardarse la meta de cada mes, el porcentaje se deduce del monto con el que terminó.
          const derived = base > 0 ? basisPointsOf(targetCents + settled.countedOwnCents, base) : 0;
          return {
            month: months[i],
            incomeCents: f.incomeCents + f.lateIncomeCents,
            appliedBp: rule.savings.mode === 'MONTO' ? null : profile.savingsLog ? rule.savings.value : derived,
            targetCents,
            plannedLimitCents: Math.max(targetCents, due) + Math.max(0, settled.elsewhereCents),
          };
        }),
        entries,
      );
    },

    /** Cuánto quiere llegar a tener ahorrado. null lo quita. No cambia lo que se reserva. */
    setSavingsTotal(userId: number, profile: FinancialProfile, cents: Cents | null): Promise<FinancialProfile> {
      if (cents !== null) assertAmount(cents);
      return saveProfile(userId, { ...profile, savingsTotalCents: cents ?? undefined });
    },

    /** Cuándo se aparta el ahorro. Lo que ya se apartó queda igual. */
    async setSavingsPlan(userId: number, profile: FinancialProfile, plan: SavingsPlan): Promise<FinancialProfile> {
      if (plan.kind === 'FECHA') assertSchedule(plan.schedule);
      return saveProfile(userId, { ...profile, savingsPlan: plan });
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
