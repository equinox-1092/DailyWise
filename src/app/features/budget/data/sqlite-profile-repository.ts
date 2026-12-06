import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import type { ProfileRepository } from '@/app/features/budget/domain/repositories';
import type { Db } from '@/app/shared/data/sqlite/open-database';

export const sqliteProfileRepository = (db: Db): ProfileRepository => ({
  async get(userId) {
    const row = await db.getFirstAsync<{ profile_json: string | null; tutorial_seen: number }>(
      'SELECT profile_json, tutorial_seen FROM user_settings WHERE user_id = ?',
      userId,
    );
    return {
      profile: row?.profile_json ? (JSON.parse(row.profile_json) as FinancialProfile) : null,
      tutorialSeen: row?.tutorial_seen === 1,
    };
  },

  async save(userId, profile) {
    await db.runAsync(
      `INSERT INTO user_settings (user_id, profile_json) VALUES (?, ?)
       ON CONFLICT (user_id) DO UPDATE SET profile_json = excluded.profile_json`,
      userId,
      JSON.stringify(profile),
    );
  },

  async markTutorialSeen(userId, seen) {
    await db.runAsync('UPDATE user_settings SET tutorial_seen = ? WHERE user_id = ?', seen ? 1 : 0, userId);
  },
});
