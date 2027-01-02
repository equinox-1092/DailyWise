import { z } from 'zod';
import { addDays, addMonths, daysInMonth, diffDays, endOfMonth, isValidLocalDate, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { MAX_STORED_CENTS } from '@/app/shared/domain/money';
import { ACCOUNT_KINDS, ACCOUNT_NAME_MAX } from '@/app/features/accounts/domain/account';
import { CARD_NAME_MAX, INSTALLMENTS_MAX, withoutDigits } from '@/app/features/cards/domain/credit-card';
import { DEBT_DIRECTIONS, PERSON_MAX } from '@/app/features/debts/domain/debt';
import { CATEGORY_NAME_MAX } from '@/app/features/categories/domain/category';
import { DESCRIPTION_MAX, NECESSITIES, NOTES_MAX, PAYMENT_METHODS } from '@/app/features/movements/domain/movement';
import { nextMonthlyStreak } from '@/app/features/streaks/domain/monthly-streak';

/**
 * Respaldo JSON de un usuario. Los ids son referencias internas del archivo: al importar se crean ids nuevos.
 * Nunca incluye la contraseña, la sesión ni el avance de una configuración a medias.
 */
export const BACKUP_FORMAT = 'dailywise-respaldo';
export const BACKUP_VERSION = 1;
/** Un respaldo con 10 000 movimientos pesa ~3 MB, y cada foto de recibo ~0.3 MB. Todo el archivo se lee en memoria: más que esto podría cerrar la app. */
export const MAX_BACKUP_BYTES = 40 * 1024 * 1024;
const MAX_ROWS = 200_000;

const id = z.number().int().positive();
const accountId = id.nullable().default(null);
const date = z.string().refine(isValidLocalDate, 'fecha');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
// El mensaje llega a la pantalla ("Detalle: …"). El tope es el de lo guardado: un respaldo anterior al tope actual sigue sirviendo.
const cents = (min: number) => z.number('monto inválido').refine((v) => Number.isInteger(v) && v >= min && v <= MAX_STORED_CENTS, 'monto inválido');
const amount = cents(1);
const nonNegative = cents(0);
/** Puede ser negativo (saldos, faltantes, retiros). */
const signed = cents(-MAX_STORED_CENTS);
const timestamp = z.number().int().min(0);
const name = (max: number) => z.string().trim().min(1).max(max);
const photoName = z.string().regex(/^[a-z0-9-]{1,60}\.(jpg|webp)$/, 'foto');
const rows = <T extends z.ZodType>(item: T) => z.array(item).max(MAX_ROWS);

const paySchedule = z.strictObject({
  frequency: z.enum(['SEMANAL', 'QUINCENAL', 'MENSUAL']),
  // Con SEMANAL no se usan, y pueden quedar los de una frecuencia anterior: solo se exige que sean días.
  payDays: z.array(z.number().int().min(1).max(31)).max(31),
  anchorDate: date,
});

/** El perfil se valida completo: toda la app confía en él. */
export const profileSchema = z
  .strictObject({
    incomeType: z.enum(['FIJO', 'VARIABLE']),
    expenseStyle: z.enum(['FIJOS', 'FLUCTUANTES']),
    fixedIncome: z.strictObject({ amountCents: nonNegative, schedule: paySchedule }).nullable(),
    variableIncome: z.strictObject({ nextEstimatedDate: date.nullable(), referenceMonthlyCents: nonNegative.nullable() }).nullable(),
    savings: z.strictObject({ mode: z.enum(['PORCENTAJE', 'MONTO']), value: z.number().int().min(0) }),
    cushionCents: nonNegative,
    openingBalanceCents: signed,
    openingDate: date,
    // No existe en perfiles anteriores a la 1.13.
    openingIncomeCents: nonNegative.optional(),
    openingIsNextPay: z.boolean().optional(),
    savingsTotalCents: amount.optional(),
    savingsPlan: z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('INGRESO') }), z.strictObject({ kind: z.literal('MANUAL') }), z.strictObject({ kind: z.literal('FECHA'), schedule: paySchedule })]).optional(),
    savingsLog: rows(z.strictObject({ from: month, mode: z.enum(['PORCENTAJE', 'MONTO']), value: z.number().int().min(0).max(MAX_STORED_CENTS) })).optional(),
    mainAccountName: name(ACCOUNT_NAME_MAX).optional(),
  })
  .refine((p) => (p.incomeType === 'FIJO' ? p.fixedIncome !== null && p.variableIncome === null : p.variableIncome !== null && p.fixedIncome === null), 'tipo de ingreso')
  .refine((p) => {
    const s = p.fixedIncome?.schedule;
    return !s || s.payDays.length === { MENSUAL: 1, QUINCENAL: 2, SEMANAL: s.payDays.length }[s.frequency];
  }, 'días de cobro')
  .refine((p) => (p.savings.mode === 'PORCENTAJE' ? p.savings.value <= 10_000 : p.savings.value <= MAX_STORED_CENTS), 'ahorro');

export const backupSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  /** Versión del esquema de la base al exportar (PRAGMA user_version). */
  schemaVersion: z.number().int().positive(),
  exportedAt: timestamp,
  profile: profileSchema,
  tutorialSeen: z.boolean(),
  helpSeen: z.array(z.string().min(1).max(40)).max(100),
  categories: rows(
    z.strictObject({ id, name: name(CATEGORY_NAME_MAX), icon: z.string().min(1).max(60), monthlyBudgetCents: nonNegative, sortOrder: z.number().int(), archived: z.boolean() }),
  ),
  // Los campos con valor por defecto no existían en respaldos anteriores a la migración 007.
  fixedPayments: rows(
    z.strictObject({
      id,
      name: name(40),
      amountCents: amount,
      categoryId: id,
      dueDay: z.number().int().min(1).max(31),
      remindDaysBefore: z.number().int().min(0).max(15),
      startMonth: month,
      active: z.boolean(),
      frequency: z.enum(['SEMANAL', 'MENSUAL', 'ANUAL']).default('MENSUAL'),
      anchorDate: date.nullable().default(null),
      endDate: date.nullable().default(null),
    }).refine((p) => (p.frequency === 'MENSUAL') === (p.anchorDate === null), 'vencimiento'),
  ),
  fixedOccurrences: rows(
    z.strictObject({ id, fixedPaymentId: id, dueDate: date, amountCents: amount, paidMovementId: id.nullable(), paidDate: date.nullable() }),
  ),
  movements: rows(
    z.strictObject({
      id,
      type: z.enum(['INGRESO', 'GASTO']),
      amountCents: amount,
      date,
      categoryId: id.nullable(),
      description: z.string().max(DESCRIPTION_MAX),
      paymentMethod: z.enum(PAYMENT_METHODS),
      necessity: z.enum(NECESSITIES).nullable(),
      notes: z.string().max(NOTES_MAX),
      fixedOccurrenceId: id.nullable(),
      createdAt: timestamp,
      // Desde la migración 008.
      cardId: id.nullable().default(null),
      installments: z.number().int().min(1).max(INSTALLMENTS_MAX).default(1),
      receipt: photoName.nullable().default(null),
      // Desde la migración 011.
      isSalary: z.boolean().nullable().default(null),
      // Desde la migración 013.
      place: z.string().max(DESCRIPTION_MAX).default(''),
      // Desde la migración 014.
      placeAt: z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().default(null),
      // Desde la migración 016.
      accountId,
    }),
  ),
  // Desde la migración 016.
  accounts: rows(z.strictObject({ id, name: name(ACCOUNT_NAME_MAX), kind: z.enum(ACCOUNT_KINDS), createdOn: date, archived: z.boolean() })).default([]),
  transfers: rows(z.strictObject({ fromId: id.nullable(), toId: id.nullable(), amountCents: amount, date, createdAt: timestamp })).default([]),
  creditCards: rows(
    z.strictObject({
      id,
      name: name(CARD_NAME_MAX).refine((v) => withoutDigits(v) === v, 'número en el nombre de una tarjeta'),
      closingDay: z.number().int().min(1).max(31),
      dueDay: z.number().int().min(1).max(31),
      openingCents: nonNegative,
      createdOn: date,
      archived: z.boolean(),
    }),
  ).default([]),
  cardPayments: rows(z.strictObject({ cardId: id, date, amountCents: amount, createdAt: timestamp, accountId })).default([]),
  debts: rows(
    z.strictObject({
      id,
      direction: z.enum(DEBT_DIRECTIONS),
      person: name(PERSON_MAX),
      amountCents: amount,
      dueDate: date.nullable(),
      movesCash: z.boolean(),
      createdOn: date,
      closedOn: date.nullable(),
      accountId,
    }),
  ).default([]),
  debtPayments: rows(z.strictObject({ debtId: id, date, amountCents: amount, createdAt: timestamp, accountId })).default([]),
  /** Fotos de recibos en base64, por nombre. Vacío si se creó sin fotos. */
  photos: z.record(photoName, z.string().regex(/^(\/9j\/|UklGR)[A-Za-z0-9+/]*={0,2}$/, 'foto')).default({}),
  goals: rows(z.strictObject({ id, name: name(40), targetCents: amount, createdOn: date, archivedAt: timestamp.nullable(), deadline: date.nullable().default(null) })),
  savingsEntries: rows(z.strictObject({ date, amountCents: signed, goalId: id.nullable(), createdAt: timestamp, auto: z.boolean().default(false), incomeId: id.nullable().default(null), accountId })),
  /** Con cuánto ahorro sin apartar empezó un mes. No existe en respaldos anteriores a la migración 011. */
  savingsCarry: rows(z.strictObject({
    month,
    cents: nonNegative,
    // Desde la migración 012.
    advanceCents: nonNegative.default(0),
    waivedCents: nonNegative.default(0),
    // Desde la migración 015.
    countedCents: nonNegative.default(0),
    lastTargetCents: nonNegative.nullable().default(null),
  })).optional(),
  budgetSnapshots: rows(
    z.strictObject({
      date,
      budgetCents: nonNegative,
      freeCents: signed,
      shortfallCents: nonNegative,
      availableCents: signed,
      pendingSavingsCents: nonNegative,
      pendingFixedCents: nonNegative,
      cushionCents: nonNegative,
      // Sin tope: antes se aceptaban cobros a años de distancia, y esos días ya están guardados.
      daysToCover: z.number().int().min(1),
      windowEnd: date,
      windowReason: z.enum(['PROXIMO_COBRO', 'COBRO_ESTIMADO', 'TREINTA_DIAS', 'FIN_DE_MES']),
      computedAt: timestamp,
      // Desde la migración 010. Los de antes se calculan otra vez si aún son el día de hoy.
      salaryCents: nonNegative.default(0),
      capCents: nonNegative.nullable().default(null),
      stale: z.boolean().default(true),
    }),
  ),
  dayConfirmations: rows(z.strictObject({ date, createdAt: timestamp })),
  monthClosures: rows(
    z.strictObject({
      month,
      dailyStreakEnd: z.number().int().min(0),
      dailyBestEnd: z.number().int().min(0),
      savingsOutcome: z.enum(['CUMPLIDO', 'NO_CUMPLIDO', 'SIN_INGRESOS']).nullable(),
      monthlyStreakEnd: z.number().int().min(0),
      monthlyBestEnd: z.number().int().min(0),
      closedAt: timestamp,
    }),
  ),
});

export type Backup = z.infer<typeof backupSchema>;

/** Un reloj mal puesto puede dejar fechas algo adelantadas en datos reales; más lejos, o antes del 2000, es un archivo alterado. */
const MIN_DATE: LocalDate = '2000-01-01';
const MAX_DAYS_AHEAD = 366;

const unique = (values: readonly (string | number)[]) => new Set(values).size === values.length;

/** Referencias entre tablas: un archivo editado a mano no puede dejar datos huérfanos. */
const checkReferences = (b: Backup): string | null => {
  const cats = new Set(b.categories.map((c) => c.id));
  const pays = new Set(b.fixedPayments.map((p) => p.id));
  const occs = new Set(b.fixedOccurrences.map((o) => o.id));
  const movs = new Set(b.movements.map((m) => m.id));
  const goals = new Set(b.goals.map((g) => g.id));
  const cards = new Set(b.creditCards.map((c) => c.id));
  const debts = new Set(b.debts.map((d) => d.id));
  const accounts = new Set(b.accounts.map((a) => a.id));
  if (![b.categories, b.fixedPayments, b.fixedOccurrences, b.movements, b.goals, b.creditCards, b.debts, b.accounts].every((t) => unique(t.map((r) => r.id)))) return 'ids repetidos';
  if (!unique(b.categories.map((c) => c.name.toLocaleLowerCase('es-PE')))) return 'categorías repetidas';
  if (!unique(b.fixedOccurrences.map((o) => `${o.fixedPaymentId}|${o.dueDate}`))) return 'vencimientos repetidos';
  if (![b.budgetSnapshots, b.dayConfirmations].every((t) => unique(t.map((r) => r.date))) || ![b.monthClosures, b.savingsCarry ?? []].every((t) => unique(t.map((r) => r.month)))) return 'fechas repetidas';
  if (b.fixedPayments.some((p) => !cats.has(p.categoryId))) return 'pago fijo sin categoría';
  if (b.fixedOccurrences.some((o) => !pays.has(o.fixedPaymentId))) return 'vencimiento sin pago fijo';
  if (b.fixedOccurrences.some((o) => (o.paidMovementId !== null && !movs.has(o.paidMovementId)))) return 'vencimiento pagado con un movimiento que no existe';
  for (const m of b.movements) {
    if (m.categoryId !== null && !cats.has(m.categoryId)) return 'movimiento sin categoría';
    if (m.fixedOccurrenceId !== null && !occs.has(m.fixedOccurrenceId)) return 'movimiento de un vencimiento que no existe';
    if (m.cardId !== null && !cards.has(m.cardId)) return 'gasto con una tarjeta que no existe';
    if (m.type === 'GASTO' && (m.categoryId === null || m.necessity === null)) return 'gasto incompleto';
  }
  const used = [...[...b.movements, ...b.cardPayments, ...b.debts, ...b.debtPayments, ...b.savingsEntries].map((r) => r.accountId), ...b.transfers.flatMap((x) => [x.fromId, x.toId])];
  if (used.some((a) => a !== null && !accounts.has(a))) return 'operación de una cuenta que no existe';
  if (b.transfers.some((x) => x.fromId === x.toId)) return 'transferencia a la misma cuenta';
  if (b.savingsEntries.some((s) => s.incomeId !== null && !movs.has(s.incomeId))) return 'ahorro de un ingreso que no existe';
  if (b.cardPayments.some((p) => !cards.has(p.cardId))) return 'pago de una tarjeta que no existe';
  if (b.debtPayments.some((p) => !debts.has(p.debtId))) return 'pago de una deuda que no existe';
  if (b.savingsEntries.some((s) => s.goalId !== null && !goals.has(s.goalId))) return 'aporte a una meta que no existe';
  return null;
};

const NO_STREAK = { dailyStreakEnd: 0, dailyBestEnd: 0, monthlyStreakEnd: 0, monthlyBestEnd: 0 };

/** Cada mes cerrado sigue del anterior con las mismas cuentas que hace la app. */
const followsFrom = (prev: typeof NO_STREAK, c: Backup['monthClosures'][number]): boolean => {
  const reachable = prev.dailyStreakEnd + daysInMonth(c.month);
  const monthly = nextMonthlyStreak(prev.monthlyStreakEnd, c.savingsOutcome);
  return (
    c.dailyStreakEnd <= reachable &&
    c.dailyBestEnd >= Math.max(prev.dailyBestEnd, c.dailyStreakEnd) &&
    c.dailyBestEnd <= Math.max(prev.dailyBestEnd, reachable) &&
    c.monthlyStreakEnd === monthly &&
    c.monthlyBestEnd === Math.max(prev.monthlyBestEnd, monthly)
  );
};

/** Lo que la app nunca deja pasar: un archivo editado a mano tampoco. Las fechas lejanas, además, harían lento el inicio. */
const checkRules = (b: Backup, today: LocalDate): string | null => {
  const limit = addDays(today, MAX_DAYS_AHEAD);
  const { openingDate, fixedIncome, variableIncome } = b.profile;
  if (openingDate < MIN_DATE || openingDate > limit) return 'fecha de inicio';
  if (fixedIncome && (fixedIncome.schedule.anchorDate > limit || !unique(fixedIncome.schedule.payDays))) return 'días de cobro';
  if (variableIncome?.nextEstimatedDate && variableIncome.nextEstimatedDate > limit) return 'próximo cobro';
  if (!b.categories.some((c) => !c.archived)) return 'ninguna categoría activa';
  // Ahorros y días confirmados no se revisan: el usuario no puede borrarlos, y un reloj mal puesto lo dejaría sin exportar.
  if (b.movements.some((m) => m.date < MIN_DATE || m.date > limit)) return 'fecha de un movimiento';
  if ([...b.creditCards, ...b.debts].some((r) => r.createdOn < MIN_DATE || r.createdOn > limit)) return 'fecha de una tarjeta o deuda';
  if (b.movements.some((m) => m.cardId !== null && m.accountId !== null)) return 'compra con tarjeta que además sale de una cuenta';
  if (b.movements.some((m) => m.cardId !== null && (m.type !== 'GASTO' || m.paymentMethod !== 'CREDITO'))) return 'tarjeta en un movimiento que no es a crédito';
  if (b.movements.some((m) => m.installments > (m.cardId === null ? 1 : m.amountCents))) return 'cuotas de un gasto';
  const owed = new Map(b.debts.map((d) => [d.id, d.amountCents]));
  for (const p of b.debtPayments) owed.set(p.debtId, (owed.get(p.debtId) ?? 0) - p.amountCents);
  if ([...owed.values()].some((c) => c < 0)) return 'deuda pagada de más';
  const occs = new Map(b.fixedOccurrences.map((o) => [o.id, o]));
  const movs = new Map(b.movements.map((m) => [m.id, m]));
  if (b.movements.some((m) => m.fixedOccurrenceId !== null && occs.get(m.fixedOccurrenceId)?.paidMovementId !== m.id)) return 'gasto de un pago fijo pendiente';
  for (const o of b.fixedOccurrences) {
    if (o.paidMovementId === null) continue;
    const m = movs.get(o.paidMovementId);
    if (o.paidDate === null || m?.type !== 'GASTO' || m.fixedOccurrenceId !== o.id) return 'pago fijo pagado con otro movimiento';
  }

  const saved = new Map<number, number>();
  for (const s of b.savingsEntries) if (s.goalId !== null) saved.set(s.goalId, (saved.get(s.goalId) ?? 0) + s.amountCents);
  if ([...saved.values()].some((c) => c < 0)) return 'meta con ahorro negativo';

  const closures = new Map(b.monthClosures.map((c) => [c.month, c]));
  for (const c of b.monthClosures) {
    // Uno algo adelantado viene de un reloj mal puesto: la app lo descarta al calcular la racha.
    if (c.month > monthOf(limit)) return 'mes cerrado en el futuro';
    // Una racha no puede tener más días que los que lleva la cuenta (ni más meses que días).
    const days = diffDays(openingDate, endOfMonth(c.month)) + 1;
    if (Math.max(c.dailyStreakEnd, c.dailyBestEnd, c.monthlyStreakEnd, c.monthlyBestEnd) > days) return 'racha imposible';
    // Sin el mes anterior no hay con qué comparar: se acepta, para no dejar a nadie sin su respaldo.
    const prev = closures.get(addMonths(c.month, -1)) ?? (c.month === monthOf(openingDate) ? NO_STREAK : null);
    if (prev && !followsFrom(prev, c)) return 'racha que no sigue del mes anterior';
  }
  return null;
};

/** Valida un respaldo leído de un archivo. Lanza RESPALDO_INVALIDO con el motivo, sin tocar nada. */
export const parseBackup = (raw: unknown, currentSchemaVersion: number, today: LocalDate): Backup => {
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new DomainError('RESPALDO_INVALIDO', issue ? `${issue.path.join('.')}: ${issue.message}` : undefined);
  }
  if (parsed.data.schemaVersion > currentSchemaVersion) throw new DomainError('RESPALDO_INVALIDO', 'versión más nueva que la app');
  const problem = checkReferences(parsed.data) ?? checkRules(parsed.data, today);
  if (problem) throw new DomainError('RESPALDO_INVALIDO', problem);
  return parsed.data;
};
