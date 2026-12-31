import { addDays, addMonths, dateInMonth, dayOfMonth, diffDays, type LocalDate, maxDate, type MonthKey, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { type FinancialProfile, nextPayDateAfter, payDatesBetween } from './financial-profile';

/** Cuando el día de cobro cae en feriado o fin de semana, el sueldo llega antes. */
export const EARLY_PAY_DAYS = 3;

export interface DayIncome {
  date: LocalDate;
  /** Sin lo que el usuario dijo que no es su sueldo. */
  cents: Cents;
  /** El usuario dijo que ahí está su sueldo: vale sea cual sea el monto. */
  isSalary: boolean;
  /** Todo lo que entró ese día, también lo que no es sueldo. */
  totalCents: Cents;
}

/** Cómo va el sueldo un día. La misma regla decide qué días cubre el dinero y si se pregunta "¿Ya cobraste?". */
export interface SalaryStatus {
  /** Último día de cobro cuyo sueldo no ha llegado. */
  dueOn: LocalDate | null;
  /** El del próximo cobro ya llegó: el dinero debe durar hasta el siguiente. */
  nextPaid: boolean;
  /** Lo que falta recibir para darlo por cobrado. 0 si hoy no se espera ningún sueldo. */
  missingCents: Cents;
}

export const NO_SALARY: SalaryStatus = { dueOn: null, nextPaid: false, missingCents: 0 };

/** Parece el sueldo si suma al menos la mitad: S/ 20 de un amigo no lo son. */
const enough = (amount: Cents): Cents => Math.ceil(amount / 2);

/** El sueldo de `payDate` venía en el saldo inicial. */
const inOpening = (p: FinancialProfile, payDate: LocalDate): boolean => {
  if (payDate < p.openingDate) return true;
  if (payDate === p.openingDate) return p.openingIncomeCents !== 0;
  if (addDays(payDate, -EARLY_PAY_DAYS) > p.openingDate || p.openingIsNextPay === false) return false;
  return p.openingIsNextPay === true || ((p.openingIncomeCents ?? 0) > 0 && (p.openingIncomeCents ?? 0) >= enough(p.fixedIncome?.amountCents ?? 0));
};

/** Un sueldo que llega hasta una semana tarde es el del cobro anterior, aunque ya se acerque el siguiente. */
const LATE_PAY_DAYS = 7;

/** Días del mes nuevo en que todavía se puede completar el anterior. */
export const GRACE_DAYS = 2;

export interface MonthIncome {
  date: LocalDate;
  month: MonthKey;
  cents: Cents;
  /** Es el sueldo de un cobro del mes anterior: su ahorro se suma al de este mes. */
  late: boolean;
}

/**
 * A qué mes cuenta cada ingreso para el ahorro. Un sueldo que llega antes es del mes de su cobro: por un feriado, el del 1 de
 * enero llega en diciembre. Uno que llega después se queda en el mes en que llegó, marcado: si no, dos sueldos en un mes
 * pedirían el ahorro de uno solo. `days` en orden de fecha.
 */
export const incomeByPayMonth = (profile: FinancialProfile, days: readonly DayIncome[]): MonthIncome[] => {
  const calendar = days.map((d) => ({ date: d.date, month: monthOf(d.date), cents: d.totalCents, late: false }));
  const { fixedIncome } = profile;
  if (profile.incomeType !== 'FIJO' || !fixedIncome) return calendar;
  const { schedule, amountCents } = fixedIncome;
  const received = new Map<LocalDate, Cents>();
  const paid = new Set<LocalDate>();
  const missing = (payDate: LocalDate) => !paid.has(payDate) && !inOpening(profile, payDate);
  // Los días vienen en orden: los cobros se recorren una sola vez.
  let last: LocalDate | null = null;
  let next = nextPayDateAfter(schedule, addDays(days[0]?.date ?? profile.openingDate, -45));
  const owners = days.map((d): LocalDate | null => {
    while (next <= d.date) {
      last = next;
      next = nextPayDateAfter(schedule, next);
    }
    if (d.cents <= 0) return null;
    const early = diffDays(d.date, next) <= EARLY_PAY_DAYS && missing(next);
    const late = last !== null && missing(last) && (!early || diffDays(last, d.date) <= LATE_PAY_DAYS) ? last : null;
    const owner = late ?? (early ? next : null);
    if (owner === null) return null;
    received.set(owner, (received.get(owner) ?? 0) + d.cents);
    if (d.isSalary || (received.get(owner) ?? 0) >= enough(amountCents)) paid.add(owner);
    return owner;
  });
  return days.flatMap((d, i) => {
    const owner = owners[i];
    if (owner === null || !paid.has(owner)) return [calendar[i]];
    return [
      { date: d.date, month: monthOf(maxDate(owner, d.date)), cents: d.cents, late: monthOf(owner) < monthOf(d.date) },
      { ...calendar[i], cents: d.totalCents - d.cents },
    ];
  });
};

/** El sueldo que vino dentro del saldo inicial, en el mes de su cobro. No es un movimiento: solo cuenta para el ahorro. */
export const openingIncomeIn = (profile: FinancialProfile, month: MonthKey): Cents => {
  const next = profile.incomeType === 'FIJO' && profile.fixedIncome ? nextPayDateAfter(profile.fixedIncome.schedule, profile.openingDate) : null;
  const own = next !== null && inOpening(profile, next) ? monthOf(next) : monthOf(profile.openingDate);
  return own === month ? (profile.openingIncomeCents ?? 0) : 0;
};

/** `incomes`: ingresos por día desde el inicio de la cuenta, hasta donde se quiera mirar. */
export const salaryStatus = (profile: FinancialProfile, date: LocalDate, incomes: readonly DayIncome[]): SalaryStatus => {
  if (profile.incomeType !== 'FIJO' || !profile.fixedIncome) return NO_SALARY;
  const { schedule, amountCents } = profile.fixedIncome;
  /** Lo que falta recibir en esas fechas para dar el sueldo por cobrado. */
  const missingIn = (from: LocalDate, to: LocalDate): Cents => {
    const inside = incomes.filter((i) => i.date >= from && i.date <= to);
    return inside.some((i) => i.isSalary) ? 0 : enough(amountCents) - inside.reduce((sum, i) => sum + i.cents, 0);
  };
  const pays = payDatesBetween(schedule, addDays(date, -80), date);
  const last = pays.at(-1);
  const from = (payDate: LocalDate, previous: LocalDate | undefined) => maxDate(addDays(payDate, -EARLY_PAY_DAYS), previous ? addDays(previous, 1) : payDate);
  if (last && !inOpening(profile, last)) {
    const missing = missingIn(pays.length > 1 ? from(last, pays.at(-2)) : addDays(last, -EARLY_PAY_DAYS), date);
    if (missing > 0) return { dueOn: last, nextPaid: false, missingCents: missing };
  }
  const next = nextPayDateAfter(schedule, date);
  if (diffDays(date, next) > EARLY_PAY_DAYS) return NO_SALARY;
  if (inOpening(profile, next)) return { dueOn: null, nextPaid: true, missingCents: 0 };
  const missing = missingIn(last ? from(next, last) : addDays(next, -EARLY_PAY_DAYS), date);
  return { dueOn: null, nextPaid: missing <= 0, missingCents: Math.max(0, missing) };
};

/**
 * Con ingreso variable, un cobro cuenta el mismo día si es grande para lo que había: al menos la mitad. Si no, el día en que
 * más dinero hay tendría el monto más bajo. `availableCents`: lo que había al empezar el día.
 */
export const bigIncome = (availableCents: Cents, incomeCents: Cents): SalaryStatus => {
  const missing = Math.max(1, Math.ceil(Math.max(0, availableCents) / 2)) - incomeCents;
  return { dueOn: null, nextPaid: false, missingCents: Math.max(0, missing) };
};

/** Cuándo empezó el periodo que cubre el dinero de hoy. */
export const periodStart = (profile: FinancialProfile, date: LocalDate, status: SalaryStatus): LocalDate | null => {
  const schedule = profile.incomeType === 'FIJO' ? profile.fixedIncome?.schedule : undefined;
  if (!schedule) return null;
  const start = status.nextPaid ? addDays(nextPayDateAfter(schedule, date), -EARLY_PAY_DAYS) : payDatesBetween(schedule, addDays(date, -80), date).at(-1);
  return maxDate(start ?? profile.openingDate, profile.openingDate);
};

/** Algo por pagar, con fecha. */
export interface DatedDue {
  dueDate: LocalDate;
  amountCents: Cents;
  /** Cuándo se empieza a juntar: el vencimiento anterior, o un mes antes. */
  since: LocalDate;
}

/** Un mes antes de `date`, sin pasarse de fin de mes. */
export const monthBefore = (date: LocalDate): LocalDate => dateInMonth(addMonths(monthOf(date), -1), dayOfMonth(date));

/** Parte de un pago posterior al periodo que ya debe estar guardada: la misma en cada cobro. Sin sueldo fijo, según los días. */
const reservedAhead = (profile: FinancialProfile, date: LocalDate, status: SalaryStatus, due: DatedDue): Cents => {
  if (due.since >= date) return 0;
  const schedule = profile.incomeType === 'FIJO' ? profile.fixedIncome?.schedule : undefined;
  if (!schedule) return Math.floor((due.amountCents * diffDays(due.since, date)) / Math.max(1, diffDays(due.since, due.dueDate)));
  const paidThrough = status.nextPaid ? nextPayDateAfter(schedule, date) : status.dueOn ? addDays(status.dueOn, -1) : date;
  const pays = payDatesBetween(schedule, addDays(due.since, 1), due.dueDate);
  if (pays.length === 0) return 0;
  return Math.floor((due.amountCents * pays.filter((p) => p <= paidThrough).length) / pays.length);
};

/**
 * Lo que hay que tener guardado el día `date`: completo lo que vence hasta `until`, y una parte de lo que vence después.
 * Sin esa parte, un alquiler mayor que un sueldo semanal aparecería de golpe.
 */
export const reservedCents = (profile: FinancialProfile, date: LocalDate, status: SalaryStatus, until: LocalDate, dues: readonly DatedDue[]): Cents =>
  dues.reduce((sum, due) => sum + (due.dueDate <= until ? due.amountCents : reservedAhead(profile, date, status, due)), 0);

/** Hasta dónde hay que conocer los pagos para que `reservedCents` sea exacto. */
export const duesHorizon = (until: LocalDate): LocalDate => addDays(until, 366);
