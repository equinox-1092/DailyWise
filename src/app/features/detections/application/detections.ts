import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { limaToday } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import type { Movement, MovementDraft, PaymentMethod } from '@/app/features/movements/domain/movement';
import type { LastExpense, MovementRepository } from '@/app/features/movements/domain/movement-repository';
import type { DetectionRepository } from '@/app/features/detections/domain/detection-repository';
import { DUPLICATE_WINDOW_MS, duplicateOf, fingerprintText } from '@/app/features/detections/domain/duplicates';
import type { NotificationReader, RawNotification } from '@/app/features/detections/domain/notification-reader';
import { PAYMENT_APPS, parseNotification } from '@/app/features/detections/domain/parsers/sources';
import {
  completeDraft,
  defaultMethod,
  draftFrom,
  isOld,
  type PendingDraft,
  type PendingMovement,
  type Suggestion,
} from '@/app/features/detections/domain/pending-movement';

/** Cuánto se recuerda la huella de uno ya resuelto: su aviso puede seguir en la barra del teléfono. */
const KEEP_RESOLVED_MS = 30 * 24 * 60 * 60 * 1000;

export interface DetectionsDeps {
  clock: Clock;
  uow: UnitOfWork;
  detections: DetectionRepository;
  movements: MovementRepository;
  categories: CategoryRepository;
  reader: NotificationReader;
  /** Huella irreversible de un texto (64 caracteres). */
  hash: (text: string) => string;
  /** Usuario con la sesión abierta, o null. */
  currentUser: () => Promise<number | null>;
  /** Casos de uso de movements: mismas validaciones, presupuesto y rachas que un registro manual. */
  addMovement: (userId: number, draft: MovementDraft, requestId: string, knownAt: number) => Promise<Movement>;
  removeMovement: (userId: number, id: number) => Promise<unknown>;
  cardFor: (userId: number, method: PaymentMethod, preferred?: number | null) => Promise<number | null>;
}

export interface PendingItem {
  pending: PendingMovement;
  /** Con los valores sugeridos puestos. */
  draft: PendingDraft;
  old: boolean;
}

export const makeDetections = ({
  clock,
  uow,
  detections,
  movements,
  categories,
  reader,
  hash,
  currentUser,
  addMovement,
  removeMovement,
  cardFor,
}: DetectionsDeps) => {
  const owned = async (userId: number, id: number): Promise<PendingMovement> => {
    const found = await detections.find(userId, id);
    if (!found) throw new DomainError('NO_ENCONTRADO');
    return found;
  };

  const suggest = async (userId: number, p: PendingMovement, active: ReadonlySet<number>, last: LastExpense | undefined): Promise<Suggestion> => {
    const paymentMethod = last?.paymentMethod ?? defaultMethod(p.source);
    return {
      categoryId: last && active.has(last.categoryId) ? last.categoryId : null,
      necessity: last?.necessity ?? null,
      paymentMethod,
      cardId: await cardFor(userId, paymentMethod, last?.cardId),
    };
  };

  const toItems = async (userId: number, pending: PendingMovement[]): Promise<PendingItem[]> => {
    if (pending.length === 0) return [];
    /** De quién fue el gasto. Un ingreso no sugiere nada. */
    const payee = (p: PendingMovement) => (p.type === 'INGRESO' ? null : p.counterparty);
    const [cats, last] = await Promise.all([
      categories.list(userId),
      movements.lastExpensesAs(userId, pending.map(payee).filter((name) => name !== null)),
    ]);
    const active = new Set(cats.map((c) => c.id));
    const now = clock.now();
    return Promise.all(
      pending.map(async (p) => ({ pending: p, draft: draftFrom(p, await suggest(userId, p, active, last.get(payee(p) ?? ''))), old: isOld(p, now) })),
    );
  };

  /** Dice al lado nativo qué puede leer. Sin sesión o con la detección apagada, nada. */
  const sync = async (userId: number | null): Promise<void> => {
    if (!reader.available()) return;
    const settings = userId === null ? null : await detections.settings(userId);
    reader.allow(settings && settings.enabledAt !== null ? settings.apps : []);
  };

  /** Guarda el pago como pendiente. false si se ignoró. El texto de la notificación no se guarda en ningún caso. */
  const process = async (raw: RawNotification): Promise<boolean> => {
    const payment = parseNotification(raw);
    if (!payment) return false;
    const seen = { fingerprint: hash(fingerprintText(payment)), notifiedAt: Math.min(raw.postedAt, clock.now()), type: payment.type };
    return uow.run(async () => {
      // Dentro de la transacción: entre el aviso y ahora se pudo cerrar la sesión o apagar la detección.
      const userId = await currentUser();
      if (userId === null) return false;
      const { enabledAt, apps } = await detections.settings(userId);
      if (enabledAt === null || seen.notifiedAt < enabledAt || !apps.includes(raw.packageName)) return false;
      const near = await detections.seenBetween(userId, payment.amountCents, seen.notifiedAt - DUPLICATE_WINDOW_MS, seen.notifiedAt + DUPLICATE_WINDOW_MS);
      const duplicate = duplicateOf(seen, near);
      if (duplicate === 'REPETIDO') return false;
      return detections.add(userId, payment, seen, duplicate === 'POSIBLE');
    });
  };

  return {
    available: () => reader.available(),
    openPermission: () => reader.openPermission(),
    sync,
    process,

    /** Recupera lo que no se pudo procesar en segundo plano y sigue en la barra del teléfono. Devuelve cuántos guardó. */
    async catchUp(userId: number): Promise<number> {
      if (!reader.available() || !reader.granted() || (await detections.settings(userId)).enabledAt === null) return 0;
      let saved = 0;
      for (const raw of await reader.active()) if (await process(raw)) saved += 1;
      return saved;
    },

    async status(userId: number) {
      const { enabledAt, apps } = await detections.settings(userId);
      return {
        enabled: enabledAt !== null,
        granted: reader.available() && reader.granted(),
        apps: PAYMENT_APPS.map(({ packageName, label }) => ({ packageName, label, on: apps.includes(packageName) })),
      };
    },

    /** El usuario aceptó el aviso previo. Cuenta desde ahora: lo anterior no se lee. */
    async enable(userId: number): Promise<void> {
      if (!reader.available()) throw new DomainError('DETECCION_NO_DISPONIBLE');
      await uow.run(() => detections.saveSettings(userId, { enabledAt: clock.now(), apps: PAYMENT_APPS.map((a) => a.packageName) }));
      await sync(userId);
    },

    async setApp(userId: number, packageName: string, on: boolean): Promise<void> {
      if (!PAYMENT_APPS.some((a) => a.packageName === packageName)) throw new DomainError('OPCION_INVALIDA');
      await uow.run(async () => {
        const current = await detections.settings(userId);
        const others = current.apps.filter((a) => a !== packageName);
        await detections.saveSettings(userId, { ...current, apps: on ? [...others, packageName] : others });
      });
      await sync(userId);
    },

    /** `erase` borra también los pendientes y las huellas. */
    async disable(userId: number, erase: boolean): Promise<void> {
      await uow.run(async () => {
        await detections.saveSettings(userId, { enabledAt: null, apps: [] });
        if (erase) await detections.clear(userId);
      });
      await sync(userId);
    },

    summary: (userId: number) => detections.summary(userId),
    list: async (userId: number) => toItems(userId, await detections.list(userId)),
    get: async (userId: number, id: number) => (await toItems(userId, [await owned(userId, id)]))[0],

    /** Para la bandeja de avisos. */
    notices: async (userId: number) =>
      (await detections.list(userId)).map((p) => ({ id: p.id, at: p.notifiedAt, date: limaToday(p.notifiedAt), amountCents: p.amountCents })),

    /** Un movimiento ya registrado que podría ser este mismo pago. null también si el borrador está incompleto. */
    async similar(userId: number, draft: PendingDraft): Promise<Movement | null> {
      const complete = completeDraft(draft);
      return complete && movements.findSimilar(userId, complete.type, complete.amountCents, complete.date);
    },

    /**
     * Crea el movimiento real y cierra el pendiente. Son dos transacciones (addMovement abre la suya): si la app muere
     * en medio, confirmar otra vez usa la misma clave y devuelve el mismo movimiento.
     */
    async confirm(userId: number, id: number, draft: PendingDraft): Promise<{ movement: Movement; undo: () => Promise<void> }> {
      const pending = await owned(userId, id);
      const complete = completeDraft(draft);
      if (!complete) throw new DomainError('FALTAN_DATOS');
      const movement = await addMovement(userId, complete, `detectado-${id}-${pending.attempt}`, pending.notifiedAt);
      await uow.run(() => detections.resolve(userId, [id], 'CONFIRMADO', clock.now()));
      return {
        movement,
        undo: async () => {
          await removeMovement(userId, movement.id);
          await uow.run(() => detections.reopen(userId, [pending]));
        },
      };
    },

    /** Descarta uno o varios y devuelve cómo deshacerlo. */
    async discard(userId: number, ids: readonly number[]): Promise<{ undo: () => Promise<void> }> {
      const gone = await uow.run(async () => {
        const found = (await detections.list(userId)).filter((p) => ids.includes(p.id));
        if (found.length === 0) throw new DomainError('NO_ENCONTRADO');
        await detections.resolve(userId, found.map((p) => p.id), 'DESCARTADO', clock.now());
        return found;
      });
      return {
        undo: () => uow.run(() => detections.reopen(userId, gone)),
      };
    },

    purge: () => uow.run(() => detections.purgeResolvedBefore(clock.now() - KEEP_RESOLVED_MS)),
  };
};

export type DetectionUseCases = ReturnType<typeof makeDetections>;
