import { addDays, dateInMonth, diffDays, type LocalDate, limaToday, monthOf, startOfMonth, startOfWeek } from '@/app/shared/domain/calendar';
import { DEFAULT_CATEGORIES } from '@/app/features/categories/domain/category';
import { type FinancialProfile, payDatesBetween } from '@/app/features/budget/domain/financial-profile';
import type { Due } from '@/app/shared/domain/due';
import { DomainError } from '@/app/shared/domain/errors';
import {
  profileEditSteps,
  type SetupDraft,
  type SetupStep,
  setupSteps,
  validateStep,
} from '@/app/features/onboarding/domain/setup-draft';
import { logSavings } from '@/app/features/budget/domain/savings';
import { draftToProfile, setupSuggestions } from '@/app/features/onboarding/domain/setup-preview';
import { newOccurrence } from '@/app/features/fixed-payments/domain/fixed-payment';
import { ensureOccurrences } from '@/app/features/fixed-payments/application/fixed-occurrences';
import { msg, t } from '@/app/shared/i18n';
import type { Notifier, Reminder, ReminderChoices } from './ports';
import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import type { LedgerRepository, ProfileRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import type { SetupRepository } from '@/app/features/onboarding/domain/setup-repository';

export interface OnboardingDeps {
  clock: Clock;
  uow: UnitOfWork;
  notifier: Notifier;
  reminderChoices: () => ReminderChoices;
  /** Cuándo se creó el último respaldo en este teléfono (ms). */
  lastBackup: (userId: number) => number | undefined;
  profiles: ProfileRepository;
  setup: SetupRepository;
  categories: CategoryRepository;
  fixedPayments: FixedPaymentRepository;
  ledger: LedgerRepository;
  savings: SavingsRepository;
  /** Días marcados con "Hoy no gasté". Lo provee el contexto streaks. */
  /** Recuerda lo que faltaba apartar y la meta de antes de cambiar el perfil. Lo provee el contexto budget. */
  rememberGoal: (userId: number, profile: FinancialProfile) => Promise<void>;
  noSpendDays: (userId: number, from: LocalDate, to: LocalDate) => Promise<LocalDate[]>;
  /** Tarjetas y deudas por pagar o cobrar hasta `until`. */
  dues: (userId: number, until: LocalDate) => Promise<Due[]>;
}

const REMINDER_DAYS_AHEAD = 45;
const REMINDER_HOUR = 9;
/** El aviso diario se programa por dos semanas y se renueva al abrir la app: no insiste si el usuario la dejó. */
const DAILY_DAYS = 14;
const DAILY_HOUR = 21;
const WEEKLY_HOUR = 19;
/** Cada cuántos días sin respaldo suena el teléfono. La bandeja avisa antes, a los 7. */
const BACKUP_EVERY_DAYS = 30;

const DUE_NOTICE_DAYS = 1;
const DUE_TEXT = {
  late: { pay: msg('Venció el {date}. Regístralo al pagarlo.'), collect: msg('Quedó para el {date}. Regístralo al cobrarlo.') },
  next: { pay: msg('Vence el {date}. Regístralo al pagarlo.'), collect: msg('Queda para el {date}. Regístralo al cobrarlo.') },
};

const dateText = (d: LocalDate) => d.split('-').reverse().join('/');

const assertSteps = (steps: SetupStep[], draft: SetupDraft, today: LocalDate) => {
  for (const step of steps) {
    const [field, code] = Object.entries(validateStep(step, draft, today))[0] ?? [];
    if (field && code) throw new DomainError(code, field);
  }
};

/** Perfil actual como respuestas, para editarlo sin volver a escribir todo. */
export const profileToDraft = (p: FinancialProfile, today: LocalDate): SetupDraft => ({
  incomeType: p.incomeType,
  expenseStyle: p.expenseStyle,
  fixedIncome: p.fixedIncome
    ? {
        amountCents: p.fixedIncome.amountCents,
        frequency: p.fixedIncome.schedule.frequency,
        payDays: p.fixedIncome.schedule.payDays,
        nextPayDate: payDatesBetween(p.fixedIncome.schedule, addDays(today, 1), addDays(today, 40))[0],
      }
    : undefined,
  variableIncome: p.variableIncome
    ? {
        availableCents: 0,
        nextEstimatedDate: p.variableIncome.nextEstimatedDate && p.variableIncome.nextEstimatedDate > today
          ? p.variableIncome.nextEstimatedDate
          : null,
        referenceMonthlyCents: p.variableIncome.referenceMonthlyCents,
        savingsPercent: p.savings.value,
      }
    : undefined,
  cushionCents: p.cushionCents,
  savings: p.incomeType === 'FIJO' ? p.savings : undefined,
});

/** Registro inicial: tutorial, configuración guiada, cambio de perfil, ayudas y recordatorios. */
export const makeOnboarding = (deps: OnboardingDeps) => {
  const { clock, profiles, setup, categories, fixedPayments, ledger, savings, noSpendDays, rememberGoal, dues, notifier, reminderChoices, lastBackup, uow } = deps;
  const today = () => limaToday(clock.now());

  const createCategoriesAndPayments = async (userId: number, draft: SetupDraft, date: LocalDate) => {
    const { categoryBudgets: suggested, assignable } = setupSuggestions(draft, date);
    if ((await categories.list(userId, true)).length === 0) {
      const budgets = DEFAULT_CATEGORIES.map((c) => ({ ...c, budget: draft.categoryEstimates?.[c.name] ?? suggested[c.name] ?? 0 }));
      if (budgets.reduce((sum, c) => sum + c.budget, 0) > assignable.maxCents) throw new DomainError('PRESUPUESTO_EXCEDIDO', 'estimados');
      for (const { budget, ...c } of budgets) {
        await categories.create(userId, { name: c.name, icon: c.icon, monthlyBudgetCents: budget });
      }
    }
    const byName = new Map((await categories.list(userId, true)).map((c) => [c.name, c.id]));
    const fallback = byName.get('Otros') ?? [...byName.values()][0];
    const month = monthOf(date);
    for (const p of draft.fixedPayments ?? []) {
      const created = await fixedPayments.create(userId, {
        name: p.name.trim(),
        amountCents: p.amountCents,
        categoryId: byName.get(p.categoryName) ?? fallback,
        dueDay: p.dueDay,
        remindDaysBefore: 1,
        startMonth: month,
      });
      if (!p.paidThisPeriod) continue;
      const dueDate = dateInMonth(month, p.dueDay);
      await fixedPayments.ensureOccurrences(userId, [newOccurrence(created, dueDate)]);
      const [occurrence] = (await fixedPayments.occurrences(userId, dueDate, dueDate)).filter(
        (o) => o.fixedPaymentId === created.id,
      );
      if (occurrence) await fixedPayments.markPaid(userId, occurrence.id, date, null);
    }
  };

  /** Recordatorios elegidos, desde `date` y hasta 45 días después. Los usan el teléfono y la bandeja de avisos. */
  const remindersFrom = async (userId: number, date: LocalDate): Promise<Reminder[]> => {
    const profile = (await profiles.get(userId)).profile;
    const until = addDays(date, REMINDER_DAYS_AHEAD);
    const choices = reminderChoices();
    await ensureOccurrences({ fixedPayments, uow }, userId, monthOf(date), monthOf(until));
    const payments = new Map((await fixedPayments.list(userId)).map((p) => [p.id, p]));
    const occurrences = await fixedPayments.occurrences(userId, date, until);
    const reminders: Reminder[] = occurrences
      .filter((o) => choices.pagos && !o.paidDate && payments.get(o.fixedPaymentId)?.active)
      .map((o) => ({
        key: `pago-${o.id}`,
        date: addDays(o.dueDate, -(payments.get(o.fixedPaymentId)?.remindDaysBefore ?? 0)),
        hour: REMINDER_HOUR,
        title: t('Pago fijo: {name}', { name: o.name }),
        body:
          o.dueDate < today()
            ? t('Venció el {date}. Regístralo al pagarlo.', { date: dateText(o.dueDate) })
            : t('Vence el {date}. Regístralo al pagarlo.', { date: dateText(o.dueDate) }),
        amountCents: o.amountCents,
      }));
    if (choices.pagos) {
      for (const d of await dues(userId, until)) {
        const mine = d.kind !== 'ME_DEBEN';
        reminders.push({
          key: `${d.kind === 'TARJETA' ? 'tarjeta' : 'deuda'}-${d.id}-${d.dueDate}`,
          date: addDays(d.dueDate, -DUE_NOTICE_DAYS),
          hour: REMINDER_HOUR,
          title: d.kind === 'TARJETA' ? t('Tarjeta: {name}', { name: d.name }) : mine ? t('Deuda con {name}', { name: d.name }) : t('Cobrar a {name}', { name: d.name }),
          body: t(d.dueDate < today() ? DUE_TEXT.late[mine ? 'pay' : 'collect'] : DUE_TEXT.next[mine ? 'pay' : 'collect'], { date: dateText(d.dueDate) }),
          amountCents: d.amountCents,
        });
      }
    }
    if (choices.sueldo && profile?.fixedIncome) {
      for (const payDate of payDatesBetween(profile.fixedIncome.schedule, date, until)) {
        reminders.push({
          key: `sueldo-${payDate}`,
          date: payDate,
          hour: REMINDER_HOUR,
          title: t('¿Ya cobraste?'),
          body: t('Registra tu sueldo para actualizar tu presupuesto diario.'),
        });
      }
    }
    if (choices.gastos && profile) {
      const now = today();
      const [spent, confirmed] = await Promise.all([ledger.spentOn(userId, now), noSpendDays(userId, now, now)]);
      const todayDone = spent > 0 || confirmed.length > 0;
      for (let i = 0; i < DAILY_DAYS; i++) {
        const day = addDays(date, i);
        if (day === now && todayDone) continue;
        reminders.push({ key: `gastos-${day}`, date: day, hour: DAILY_HOUR, title: t('¿Gastaste algo hoy?'), body: t('Anótalo antes de dormir para cuidar tu racha.') });
      }
    }
    if (choices.resumen && profile) {
      for (let sunday = addDays(startOfWeek(date), 6); sunday <= until; sunday = addDays(sunday, 7)) {
        reminders.push({ key: `resumen-${sunday}`, date: sunday, hour: WEEKLY_HOUR, title: t('Tu semana está lista'), body: t('Mira en qué gastaste y qué puedes recortar.') });
      }
    }
    return reminders.filter((r) => r.date >= date);
  };

  /** El próximo aviso de respaldo. Va aparte de `remindersFrom`: la bandeja lleva su propia cuenta. */
  const backupReminder = async (userId: number): Promise<Reminder[]> => {
    const profile = (await profiles.get(userId)).profile;
    if (!reminderChoices().respaldo || !profile) return [];
    const last = lastBackup(userId);
    const since = last ? limaToday(last) : profile.openingDate;
    // El teléfono descarta los que ya pasaron: el día que toca, se programan ese y el siguiente.
    const periods = Math.max(1, Math.floor(diffDays(since, today()) / BACKUP_EVERY_DAYS));
    return [periods, periods + 1].map((k) => {
      const date = addDays(since, k * BACKUP_EVERY_DAYS);
      return {
        key: `respaldo-${date}`,
        date,
        hour: REMINDER_HOUR,
        title: t('{n} días sin respaldo', { n: k * BACKUP_EVERY_DAYS }),
        body: t('Crea uno para no perder tus datos.'),
      };
    });
  };

  /** Reprograma todos los recordatorios del usuario en el teléfono. */
  const refreshReminders = async (userId: number): Promise<void> =>
    notifier.replaceAll([...(await remindersFrom(userId, today())), ...(await backupReminder(userId))]);

  return {
    state: (userId: number) => profiles.get(userId),
    getDraft: (userId: number) => setup.getDraft(userId),
    saveDraft: (userId: number, step: SetupStep, draft: SetupDraft) => uow.run(() => setup.saveDraft(userId, step, draft)),
    helpSeen: (userId: number) => setup.helpSeen(userId),
    markHelpSeen: (userId: number, key: string) => uow.run(() => setup.markHelpSeen(userId, key)),
    refreshReminders,
    remindersFrom,

    /** Cierra la configuración inicial: perfil, categorías, pagos fijos y recordatorios. */
    async completeSetup(userId: number, draft: SetupDraft): Promise<FinancialProfile> {
      const date = today();
      assertSteps(setupSteps(draft), draft, date);
      const profile = await uow.run(async () => {
        // Terminarla dos veces no duplica los pagos fijos: vale la primera.
        const saved = (await profiles.get(userId)).profile;
        if (saved) return saved;
        const created = draftToProfile(draft, date);
        await profiles.save(userId, created);
        await createCategoriesAndPayments(userId, draft, date);
        // Lo que ya tenía ahorrado se anota antes de este mes: está guardado, pero no cumple la meta de este mes.
        if (draft.alreadySavedCents) await savings.add(userId, addDays(startOfMonth(monthOf(date)), -1), draft.alreadySavedCents, null);
        await setup.clearDraft(userId);
        await ledger.deleteSnapshot(userId, date);
        return created;
      });
      await refreshReminders(userId).catch(() => undefined);
      return profile;
    },

    /** Cambia el perfil desde hoy. No borra historial ni toca días o meses ya cerrados. */
    async changeProfile(userId: number, current: FinancialProfile, draft: SetupDraft): Promise<FinancialProfile> {
      const date = today();
      assertSteps(profileEditSteps(draft), draft, date);
      const changed = draftToProfile(draft, date);
      const profile: FinancialProfile = {
        ...changed,
        openingBalanceCents: current.openingBalanceCents,
        openingDate: current.openingDate,
        openingIncomeCents: current.openingIncomeCents,
        openingIsNextPay: current.openingIsNextPay,
        savingsTotalCents: current.savingsTotalCents,
        savingsPlan: current.savingsPlan,
        savingsLog: logSavings(current, changed.savings, monthOf(date)),
        mainAccountName: current.mainAccountName,
      };
      await uow.run(async () => {
        await rememberGoal(userId, current);
        await profiles.save(userId, profile);
        // El primer día se está terminando de configurar: la racha no recuerda el monto anterior.
        if (date === profile.openingDate) await ledger.deleteSnapshot(userId, date);
        else await ledger.reopenSnapshot(userId, date);
      });
      await refreshReminders(userId).catch(() => undefined);
      return profile;
    },
  };
};
