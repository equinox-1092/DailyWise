import type { SetupDraft, SetupStep } from '@/app/features/onboarding/domain/setup-draft';
import type { SetupRepository } from '@/app/features/onboarding/domain/setup-repository';
import type { Db } from '@/app/shared/data/sqlite/open-database';

export const sqliteSetupRepository = (db: Db): SetupRepository => ({
  async getDraft(userId) {
    const row = await db.getFirstAsync<{ step: string; draft_json: string }>(
      'SELECT step, draft_json FROM setup_progress WHERE user_id = ?',
      userId,
    );
    return row ? { step: row.step as SetupStep, draft: JSON.parse(row.draft_json) as SetupDraft } : null;
  },

  async saveDraft(userId, step, draft) {
    await db.runAsync(
      `INSERT INTO setup_progress (user_id, step, draft_json, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET step = excluded.step, draft_json = excluded.draft_json,
         updated_at = excluded.updated_at`,
      userId,
      step,
      JSON.stringify(draft),
      Date.now(),
    );
  },

  async clearDraft(userId) {
    await db.runAsync('DELETE FROM setup_progress WHERE user_id = ?', userId);
  },

  async helpSeen(userId) {
    const rows = await db.getAllAsync<{ key: string }>('SELECT key FROM help_seen WHERE user_id = ?', userId);
    return new Set(rows.map((r) => r.key));
  },

  async markHelpSeen(userId, key) {
    await db.runAsync('INSERT OR IGNORE INTO help_seen (user_id, key) VALUES (?, ?)', userId, key);
  },
});
