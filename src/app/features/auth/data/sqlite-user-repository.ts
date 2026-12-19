import type { StoredCredentials, User } from '@/app/features/auth/domain/user';
import type { UserRepository } from '@/app/features/auth/domain/user-repository';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  salt: string;
  iterations: number;
  algorithm: string;
}

export const sqliteUserRepository = (db: Db): UserRepository => ({
  async findByUsername(username) {
    const row = await db.getFirstAsync<UserRow>('SELECT * FROM users WHERE username = ?', username);
    if (!row) return null;
    const credentials: StoredCredentials = {
      hash: row.password_hash,
      salt: row.salt,
      iterations: row.iterations,
      algorithm: row.algorithm,
    };
    return { id: row.id, username: row.username, credentials };
  },

  async findById(id) {
    return db.getFirstAsync<User>('SELECT id, username FROM users WHERE id = ?', id);
  },

  async updateCredentials(id, c) {
    await db.runAsync(
      'UPDATE users SET password_hash = ?, salt = ?, iterations = ?, algorithm = ? WHERE id = ?',
      c.hash,
      c.salt,
      c.iterations,
      c.algorithm,
      id,
    );
  },

  async remove(id) {
    await db.runAsync('DELETE FROM users WHERE id = ?', id); // user_settings cae en cascada
  },

  async create(username, c) {
    const result = await db.runAsync(
      'INSERT INTO users (username, password_hash, salt, iterations, algorithm, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      username,
      c.hash,
      c.salt,
      c.iterations,
      c.algorithm,
      Date.now(),
    );
    await db.runAsync('INSERT INTO user_settings (user_id) VALUES (?)', result.lastInsertRowId);
    return { id: result.lastInsertRowId, username };
  },
});
