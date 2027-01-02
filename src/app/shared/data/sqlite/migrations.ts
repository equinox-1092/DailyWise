/**
 * Migraciones en orden. La posición + 1 es la versión guardada en PRAGMA user_version.
 * Nunca se edita una migración publicada: se agrega una nueva.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    iterations INTEGER NOT NULL,
    algorithm TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE user_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    profile_json TEXT,
    tutorial_seen INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE setup_progress (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    step TEXT NOT NULL,
    draft_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE help_seen (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    PRIMARY KEY (user_id, key)
  ) WITHOUT ROWID;

  CREATE TABLE categories (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    monthly_budget_cents INTEGER NOT NULL DEFAULT 0 CHECK (monthly_budget_cents >= 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    UNIQUE (user_id, name)
  );

  CREATE TABLE fixed_payments (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    category_id INTEGER NOT NULL REFERENCES categories(id),
    due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    remind_days_before INTEGER NOT NULL DEFAULT 1,
    start_month TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE movements (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('INGRESO', 'GASTO')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    local_date TEXT NOT NULL,
    category_id INTEGER REFERENCES categories(id),
    description TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL,
    necessity TEXT,
    notes TEXT NOT NULL DEFAULT '',
    fixed_occurrence_id INTEGER,
    created_at INTEGER NOT NULL,
    deleted_at INTEGER
  );
  -- Índices parciales: las filas borradas (deshacer) no pesan en las consultas.
  CREATE INDEX ix_mov_list ON movements (user_id, local_date DESC, id DESC) WHERE deleted_at IS NULL;
  CREATE INDEX ix_mov_type ON movements (user_id, type, local_date, amount_cents) WHERE deleted_at IS NULL;
  CREATE INDEX ix_mov_category ON movements (user_id, category_id, local_date) WHERE deleted_at IS NULL;
  CREATE INDEX ix_mov_deleted ON movements (deleted_at) WHERE deleted_at IS NOT NULL;

  CREATE TABLE fixed_occurrences (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fixed_payment_id INTEGER NOT NULL REFERENCES fixed_payments(id) ON DELETE CASCADE,
    due_date TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    paid_movement_id INTEGER,
    paid_date TEXT,
    UNIQUE (fixed_payment_id, due_date)
  );
  CREATE INDEX ix_occ_due ON fixed_occurrences (user_id, due_date);

  CREATE TABLE savings_entries (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    goal_id INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX ix_sav_date ON savings_entries (user_id, local_date);

  CREATE TABLE daily_budget_snapshots (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    budget_cents INTEGER NOT NULL,
    free_cents INTEGER NOT NULL,
    shortfall_cents INTEGER NOT NULL,
    available_cents INTEGER NOT NULL,
    pending_savings_cents INTEGER NOT NULL,
    pending_fixed_cents INTEGER NOT NULL,
    cushion_cents INTEGER NOT NULL,
    days_to_cover INTEGER NOT NULL,
    window_end TEXT NOT NULL,
    window_reason TEXT NOT NULL,
    computed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, local_date)
  ) WITHOUT ROWID;
  `,
  // 002: rachas y metas.
  `
  CREATE TABLE goals (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    target_cents INTEGER NOT NULL,
    created_on TEXT NOT NULL,
    archived_at INTEGER
  );
  CREATE INDEX ix_goals_user ON goals (user_id) WHERE archived_at IS NULL;
  CREATE INDEX ix_sav_goal ON savings_entries (user_id, goal_id) WHERE goal_id IS NOT NULL;

  CREATE TABLE day_confirmations (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, local_date)
  ) WITHOUT ROWID;

  -- Un mes cerrado queda fijo: editar días de ese mes ya no cambia las rachas.
  CREATE TABLE month_closures (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    daily_streak_end INTEGER NOT NULL,
    daily_best_end INTEGER NOT NULL,
    savings_outcome TEXT,
    monthly_streak_end INTEGER NOT NULL,
    monthly_best_end INTEGER NOT NULL,
    closed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, month)
  ) WITHOUT ROWID;
  `,
  // 003: idempotencia. Repetir un guardado con la misma clave no crea otra fila.
  `
  ALTER TABLE movements ADD COLUMN request_id TEXT;
  CREATE UNIQUE INDEX ux_mov_request ON movements (user_id, request_id) WHERE request_id IS NOT NULL;
  ALTER TABLE savings_entries ADD COLUMN request_id TEXT;
  CREATE UNIQUE INDEX ux_sav_request ON savings_entries (user_id, request_id) WHERE request_id IS NOT NULL;
  `,
  // 004: CHECK > 0 donde faltaba (movements y fixed_payments ya lo tenían). SQLite no agrega un CHECK a una tabla: se copia.
  // Ninguna tabla referencia a estas dos, así que borrar la original no arrastra nada. No se pierde ninguna fila:
  // un vencimiento inválido toma el monto de su pago fijo; una meta inválida, su valor sin signo (mínimo 1 céntimo).
  // savings_entries no lleva CHECK: los retiros son negativos a propósito.
  `
  CREATE TABLE fixed_occurrences_new (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fixed_payment_id INTEGER NOT NULL REFERENCES fixed_payments(id) ON DELETE CASCADE,
    due_date TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
    paid_movement_id INTEGER,
    paid_date TEXT,
    UNIQUE (fixed_payment_id, due_date)
  );
  INSERT INTO fixed_occurrences_new
    SELECT o.id, o.user_id, o.fixed_payment_id, o.due_date,
           CASE WHEN typeof(o.amount_cents) = 'integer' AND o.amount_cents > 0 THEN o.amount_cents
                ELSE MAX(1, CAST(p.amount_cents AS INTEGER)) END,
           o.paid_movement_id, o.paid_date
    FROM fixed_occurrences o JOIN fixed_payments p ON p.id = o.fixed_payment_id;
  DROP TABLE fixed_occurrences;
  ALTER TABLE fixed_occurrences_new RENAME TO fixed_occurrences;
  CREATE INDEX ix_occ_due ON fixed_occurrences (user_id, due_date);

  CREATE TABLE goals_new (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    target_cents INTEGER NOT NULL CHECK (typeof(target_cents) = 'integer' AND target_cents > 0),
    created_on TEXT NOT NULL,
    archived_at INTEGER
  );
  INSERT INTO goals_new SELECT id, user_id, name, MAX(1, CAST(ABS(target_cents) AS INTEGER)), created_on, archived_at FROM goals;
  DROP TABLE goals;
  ALTER TABLE goals_new RENAME TO goals;
  CREATE INDEX ix_goals_user ON goals (user_id) WHERE archived_at IS NULL;
  `,
  // 005: última fecha en que se usó la app, para notar que el reloj del teléfono retrocedió. Además quita los vencimientos
  // pendientes repetidos: cambiar el día de un pago ya pagado creaba otro en el mismo mes.
  `
  ALTER TABLE user_settings ADD COLUMN last_seen_date TEXT;
  DELETE FROM fixed_occurrences WHERE paid_date IS NULL AND EXISTS (
    SELECT 1 FROM fixed_occurrences paid
    WHERE paid.fixed_payment_id = fixed_occurrences.fixed_payment_id AND paid.paid_date IS NOT NULL
      AND substr(paid.due_date, 1, 7) = substr(fixed_occurrences.due_date, 1, 7)
  );
  `,
  // 006: pagos detectados en notificaciones, a la espera de que el usuario los complete. Nunca guarda el texto del aviso.
  // Uno resuelto pierde sus textos y deja la huella: sin ella, su aviso se detectaría otra vez.
  // AUTOINCREMENT: el id forma parte de la clave de idempotencia del movimiento, así que no se puede reutilizar.
  `
  CREATE TABLE pending_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (source IN ('YAPE', 'PLIN', 'BANCO')),
    type TEXT CHECK (type IN ('INGRESO', 'GASTO')),
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 100000000),
    notified_at INTEGER NOT NULL CHECK (typeof(notified_at) = 'integer' AND notified_at > 0),
    counterparty TEXT CHECK (length(counterparty) BETWEEN 1 AND 60),
    reason TEXT CHECK (length(reason) BETWEEN 1 AND 80),
    fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
    possible_duplicate INTEGER NOT NULL DEFAULT 0 CHECK (possible_duplicate IN (0, 1)),
    attempt INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (status IN ('PENDIENTE', 'CONFIRMADO', 'DESCARTADO')),
    resolved_at INTEGER,
    CHECK ((status = 'PENDIENTE') = (resolved_at IS NULL)),
    UNIQUE (user_id, fingerprint, notified_at)
  );
  CREATE INDEX ix_pend_list ON pending_movements (user_id, notified_at DESC) WHERE status = 'PENDIENTE';
  CREATE INDEX ix_pend_amount ON pending_movements (user_id, amount_cents, notified_at);

  CREATE TABLE detection_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    enabled_at INTEGER,
    apps_json TEXT NOT NULL DEFAULT '[]'
  );
  `,
  // 007: metas con fecha límite, y pagos fijos semanales, anuales o con fin. `anchor_date` es el primer vencimiento:
  // solo lo usan los semanales y anuales; los mensuales siguen con `due_day`.
  `
  ALTER TABLE goals ADD COLUMN deadline TEXT;
  ALTER TABLE fixed_payments ADD COLUMN frequency TEXT NOT NULL DEFAULT 'MENSUAL' CHECK (frequency IN ('SEMANAL', 'MENSUAL', 'ANUAL'));
  ALTER TABLE fixed_payments ADD COLUMN anchor_date TEXT;
  ALTER TABLE fixed_payments ADD COLUMN end_date TEXT;
  `,
  // 008: tarjetas de crédito, deudas y foto del recibo. Un gasto con `card_id` no baja el saldo: lo baja el pago de la tarjeta.
  // Los gastos con "Crédito" anteriores quedan sin tarjeta y siguen contando como antes.
  `
  CREATE TABLE credit_cards (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
    due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    opening_cents INTEGER NOT NULL DEFAULT 0 CHECK (typeof(opening_cents) = 'integer' AND opening_cents >= 0),
    created_on TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX ix_cards_user ON credit_cards (user_id);

  CREATE TABLE card_payments (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_id INTEGER NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
    created_at INTEGER NOT NULL
  );
  CREATE INDEX ix_card_pay ON card_payments (user_id, local_date);

  CREATE TABLE debts (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('ME_DEBEN', 'DEBO')),
    person TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
    due_date TEXT,
    moves_cash INTEGER NOT NULL DEFAULT 1,
    created_on TEXT NOT NULL,
    closed_on TEXT,
    deleted_at INTEGER
  );
  CREATE INDEX ix_debts_user ON debts (user_id) WHERE deleted_at IS NULL;

  CREATE TABLE debt_payments (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    debt_id INTEGER NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
    created_at INTEGER NOT NULL
  );
  CREATE INDEX ix_debt_pay ON debt_payments (user_id, local_date);

  ALTER TABLE movements ADD COLUMN card_id INTEGER;
  ALTER TABLE movements ADD COLUMN installments INTEGER NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 60);
  ALTER TABLE movements ADD COLUMN receipt TEXT;
  CREATE INDEX ix_mov_card ON movements (user_id, card_id) WHERE card_id IS NOT NULL AND deleted_at IS NULL;
  `,
  // 009: índices para lo que recorría todos los movimientos. ix_mov_money lleva las columnas que suman el saldo: se responde
  // sin leer cada movimiento. ix_mov_as busca el último gasto con la misma descripción, para sugerir su categoría.
  `
  CREATE INDEX ix_mov_money ON movements (user_id, local_date, type, amount_cents, card_id) WHERE deleted_at IS NULL;
  CREATE INDEX ix_mov_as ON movements (user_id, description COLLATE NOCASE, local_date DESC, id DESC)
    WHERE type = 'GASTO' AND deleted_at IS NULL AND fixed_occurrence_id IS NULL;
  CREATE INDEX ix_mov_receipt ON movements (receipt) WHERE receipt IS NOT NULL;
  CREATE INDEX ix_pend_resolved ON pending_movements (resolved_at) WHERE resolved_at IS NOT NULL;
  CREATE INDEX ix_debt_pay_debt ON debt_payments (debt_id);
  `,
  // 010: el monto del día guarda el sueldo que llegó ese mismo día (`salary_cents`) y, si cambió el perfil, el menor que tuvo
  // (`cap_cents`): con ese se juzga la racha. `stale`: se calcula otra vez al abrir. Los de antes de esta versión usaban otros plazos.
  // Además, la clave de idempotencia en los pagos de tarjetas y deudas, y el último día seguro antes de un salto del reloj.
  `
  ALTER TABLE daily_budget_snapshots ADD COLUMN salary_cents INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE daily_budget_snapshots ADD COLUMN cap_cents INTEGER;
  ALTER TABLE daily_budget_snapshots ADD COLUMN stale INTEGER NOT NULL DEFAULT 0;
  UPDATE daily_budget_snapshots SET stale = 1;
  ALTER TABLE card_payments ADD COLUMN request_id TEXT;
  CREATE UNIQUE INDEX ux_card_pay_request ON card_payments (user_id, request_id) WHERE request_id IS NOT NULL;
  ALTER TABLE debt_payments ADD COLUMN request_id TEXT;
  CREATE UNIQUE INDEX ux_debt_pay_request ON debt_payments (user_id, request_id) WHERE request_id IS NOT NULL;
  ALTER TABLE user_settings ADD COLUMN trusted_date TEXT;
  `,
  // 011: el ahorro que no se apartó pasa al mes siguiente. `savings_carry` guarda con cuánto empieza un mes, solo cuando no se
  // puede deducir: al cambiar el perfil, al decidir no apartarlo, y aquí, para que a nadie le aparezcan de golpe los meses de
  // antes de esta versión. Además, si un ingreso es el sueldo (NULL: no se preguntó) y la clave de idempotencia de las deudas.
  `
  CREATE TABLE savings_carry (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents >= 0),
    PRIMARY KEY (user_id, month)
  ) WITHOUT ROWID;
  INSERT INTO savings_carry (user_id, month, amount_cents)
    SELECT user_id, strftime('%Y-%m', 'now', '-5 hours'), 0 FROM user_settings WHERE profile_json IS NOT NULL;
  ALTER TABLE movements ADD COLUMN is_salary INTEGER CHECK (is_salary IN (0, 1));
  ALTER TABLE debts ADD COLUMN request_id TEXT;
  CREATE UNIQUE INDEX ux_debt_request ON debts (user_id, request_id) WHERE request_id IS NOT NULL;
  `,
  // 012: cada anotación del ahorro recuerda también lo que se adelantó de un sueldo que llegó antes, lo que el usuario decidió
  // no volver a apartar ese mes, y la meta con la que terminó el mes anterior si después cambió.
  `
  ALTER TABLE savings_carry ADD COLUMN advance_cents INTEGER NOT NULL DEFAULT 0 CHECK (advance_cents >= 0);
  ALTER TABLE savings_carry ADD COLUMN waived_cents INTEGER NOT NULL DEFAULT 0 CHECK (waived_cents >= 0);
  ALTER TABLE savings_carry ADD COLUMN last_target_cents INTEGER;
  `,
  // 013: el lugar tiene su propio dato. Antes, lo escaneado y lo detectado lo ponían en la descripción. Lo ya guardado no se
  // mueve: no se sabe si lo escribió el usuario.
  `
  ALTER TABLE movements ADD COLUMN place TEXT NOT NULL DEFAULT '';
  CREATE INDEX ix_mov_place ON movements (user_id, place COLLATE NOCASE, local_date DESC, id DESC)
    WHERE type = 'GASTO' AND deleted_at IS NULL AND fixed_occurrence_id IS NULL;
  `,
  // 014: el punto del mapa donde se gastó. Solo si el usuario lo marcó.
  `
  ALTER TABLE movements ADD COLUMN place_lat REAL;
  ALTER TABLE movements ADD COLUMN place_lng REAL;
  `,
  // 015: lo ahorrado antes que el usuario decidió contar para la meta de un mes. Solo vale ese mes.
  `
  ALTER TABLE savings_carry ADD COLUMN counted_cents INTEGER NOT NULL DEFAULT 0 CHECK (counted_cents >= 0);
  `,
  // 016: cuentas y transferencias. `account_id` NULL es la cuenta principal: el saldo total no cambia, solo se reparte. El ahorro
  // recuerda además si se apartó solo y de qué ingreso salió: si ese ingreso se borra o cambia, lo apartado lo sigue.
  `
  CREATE TABLE accounts (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('BANCO', 'BILLETERA', 'EFECTIVO', 'AHORRO')),
    created_on TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX ix_accounts_user ON accounts (user_id);

  CREATE TABLE transfers (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_account_id INTEGER REFERENCES accounts(id),
    to_account_id INTEGER REFERENCES accounts(id),
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
    local_date TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    request_id TEXT,
    CHECK (from_account_id IS NOT to_account_id)
  );
  CREATE INDEX ix_transfers_user ON transfers (user_id, local_date DESC, id DESC);
  CREATE UNIQUE INDEX ux_transfers_request ON transfers (user_id, request_id) WHERE request_id IS NOT NULL;

  ALTER TABLE movements ADD COLUMN account_id INTEGER REFERENCES accounts(id);
  ALTER TABLE card_payments ADD COLUMN account_id INTEGER REFERENCES accounts(id);
  ALTER TABLE debts ADD COLUMN account_id INTEGER REFERENCES accounts(id);
  ALTER TABLE debt_payments ADD COLUMN account_id INTEGER REFERENCES accounts(id);
  ALTER TABLE savings_entries ADD COLUMN account_id INTEGER REFERENCES accounts(id);
  ALTER TABLE savings_entries ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE savings_entries ADD COLUMN income_id INTEGER;
  CREATE INDEX ix_mov_account ON movements (user_id, account_id) WHERE account_id IS NOT NULL AND deleted_at IS NULL;
  CREATE INDEX ix_sav_income ON savings_entries (user_id, income_id) WHERE income_id IS NOT NULL;
  `,
];
