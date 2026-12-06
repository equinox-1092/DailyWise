import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Goal, GoalDraft } from './goal';

/** Los aportes se guardan como movimientos de ahorro con goal_id (SavingsRepository). */
export interface GoalRepository {
  /** Metas activas con lo ahorrado en cada una. */
  list(userId: number): Promise<Goal[]>;
  create(userId: number, draft: GoalDraft, createdOn: LocalDate): Promise<Goal>;
  update(userId: number, id: number, draft: GoalDraft): Promise<void>;
  setArchived(userId: number, id: number, archivedAt: number | null): Promise<void>;
}
