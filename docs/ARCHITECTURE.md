# DailyWise: design before implementation

Status: **approved. Phases 1, 2 and 3 implemented** (see sections 9, 10 and 11).

Personal finance mobile app for Peru: soles (S/), dates as dd/mm/yyyy, time zone America/Lima.
It works offline (only the optional map to choose a place uses the internet), stores everything in local SQLite, uses no AI and targets Android first.

> The app's interface is in Spanish, with English as an option (section 12). Labels the user sees are quoted in Spanish with an English gloss, for example "Hoy no gasté" (I didn't spend today). Identifiers (tables, columns, enum values such as `INGRESO`, `FIJO`, `PORCENTAJE`) are kept exactly as they appear in the code.

---

## 0. Repository starting point

- `create-expo` template with **Expo SDK 58**, React Native 0.88, React 19.3, TypeScript 6 and expo-router.
  - **React Compiler** and **typedRoutes** are enabled.
- **pnpm** is used (there is a `pnpm-lock.yaml`). Native modules are installed with `npx expo install`, which picks the version compatible with the SDK.
- The template's sample files (`explore.tsx`, `app-tabs`, `web-badge`, etc.) are removed in Phase 1.
- **Web is out of scope.** `web.output: "server"` does not apply, and expo-sqlite on web needs extra configuration.

---

## 1. Folder structure

Organized by **bounded context**. Each context has its own Clean Architecture layers.

```
src/app/
├─ features/                    # one context per folder
│  ├─ <context>/
│  │  ├─ domain/                # plain TypeScript: entities, rules, repository interfaces
│  │  ├─ application/           # use cases (make<Context>(deps)) and their ports (*Deps)
│  │  ├─ data/                  # SQLite and native adapters that implement the ports
│  │  └─ presentation/          # the context's screens and components
│  ├─ auth/                     # user, Argon2id, session in secure-store, sign in / sign up, change password, delete account
│  ├─ accounts/                 # where the balance is: bank, wallet, cash; transfers between them
│  ├─ categories/               # categories and monthly budget
│  ├─ fixed-payments/           # fixed payments and their due dates
│  ├─ cards/                    # credit cards, statements, installments and card payments
│  ├─ debts/                    # money lent and borrowed, with partial payments
│  ├─ movements/                # income and expenses, register, paginated list, pay a due date, receipt photos
│  ├─ scan/                     # reads a receipt or screenshot on the phone and prepares the movement
│  ├─ budget/                   # financial profile, daily budget, savings, traffic light
│  ├─ onboarding/               # tutorial, initial setup, profile change, reminders
│  ├─ streaks/                  # (Phase 2) daily streak, protectors, monthly streak
│  ├─ goals/                    # (Phase 2) goals with contributions and an estimated date
│  ├─ insights/                 # (Phase 3) weekly summary and rule-based tips
│  ├─ backup/                   # (Phase 3) JSON backup (optionally encrypted), PDF/CSV export, sharing
│  └─ dashboard/                # presentation only: Home, Summary, Streaks, Profile and its screens, tab bar
├─ shared/                      # used by everyone and owned by no context
│  ├─ domain/                   # money, calendar (Lima), errors, traffic-light type
│  ├─ application/ports.ts      # Clock, UnitOfWork
│  ├─ data/sqlite/              # opening, WAL, migrations
│  ├─ i18n/                     # t(), msg() and the English texts
│  └─ presentation/             # theme, phone preferences, base components, S/ and dd/mm/yyyy formatting
├─ main/                        # composition root (the outermost layer)
│  ├─ services.ts               # AppDeps + createServices: builds every context's use cases
│  ├─ container.ts              # concrete implementations (SQLite, Argon2id, notifications)
│  └─ session/                  # session state (zustand), React context, notices and first-time help
└─ routes/                      # expo-router routes (thin files that re-export screens)
```

**Why `main/` and `routes/` are not inside `features/` or `shared/`:**
- expo-router treats every file in its root folder as a route, so routes live apart (`root: src/app/routes` in `app.json`).
- The composition root imports every context. Inside `shared/` it would create a dependency from shared to the contexts.

**Dependency rule (checked by ESLint, `eslint.config.js`):**
- Inside a context: `domain ← application ← data / presentation`.
- `shared` imports no context.
- Between contexts, only these dependencies (an acyclic graph):

| Context | May import |
|---|---|
| auth, accounts, categories | (none) |
| fixed-payments | categories |
| cards, debts | accounts |
| movements | accounts, categories, fixed-payments, cards |
| detections | movements, categories |
| scan | movements, categories, detections |
| budget | accounts, movements, fixed-payments |
| onboarding | budget, categories, fixed-payments |
| streaks, goals | budget |
| insights | movements, categories |
| backup | accounts, budget, categories, fixed-payments, movements, goals, streaks, cards, debts |
| dashboard | all except scan |

- Screens get their use cases through `useContainer()`, not by import, so a screen can use another context without creating a code dependency.
- When a use case needs logic from another context, it receives it as a function in its `*Deps`. For example, streaks receives `budgetFor` and goals receives `spendable`.

**Dependency injection:** no library. `createServices(deps)` builds each context with only the ports it declares.

**Abstractions that are NOT created:** no Presenter/Interactor with input and output interfaces, and no domain events. Use cases are `async` functions that take plain DTOs.

---

## 2. Data model (SQLite)

Rules that apply to every table:
- Every amount is an `INTEGER` in **céntimos** (cents of a sol).
- Every business date is `TEXT 'YYYY-MM-DD'` in Lima time.
- Every table has `user_id`, and every repository receives the session's `userId`. A user cannot read another user's data.
- Migrations are tracked with `PRAGMA user_version`.
- Opening the database runs `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;`.

| Table | Key columns | Indexes and notes |
|---|---|---|
| `users` | id, username (UNIQUE NOCASE), password_hash, salt, iterations, algo, created_at | Never exported |
| `user_settings` | user_id PK, income_type (`FIJO`/`VARIABLE`), expense_style (`FIJOS`/`FLUCTUANTES`), income_amount_cents, pay_frequency (`SEMANAL`/`QUINCENAL`/`MENSUAL`), next_pay_date, next_estimated_income_date, reference_income_cents, savings_mode (`PORCENTAJE`/`MONTO`), savings_value (basis points or cents), cushion_cents, theme, tutorial_seen_at, setup_completed_at | 1 row per user |
| `setup_progress` | user_id PK, step, draft_json, updated_at | Lets setup resume where it stopped |
| `categories` | id, user_id, name, icon, color, monthly_budget_cents, sort_order, archived_at | UNIQUE(user_id, name) |
| `movements` | id, user_id, type (`INGRESO`/`GASTO`), amount_cents CHECK > 0, local_date, category_id, description, payment_method (`EFECTIVO`/`YAPE_PLIN`/`DEBITO`/`CREDITO`), necessity (`NECESARIO`/`OPCIONAL`/`INNECESARIO`, NULL for income), notes, fixed_occurrence_id NULL, created_at, updated_at, deleted_at | **Partial** indexes `WHERE deleted_at IS NULL`: (user_id, local_date DESC, id DESC) for the list and pagination; (user_id, type, local_date) for totals; (user_id, category_id, local_date) for the per-category budget |
| `fixed_payments` | id, user_id, name, amount_cents, category_id, frequency (`SEMANAL`/`MENSUAL`/`ANUAL`), due_day, anchor_date, end_date, remind_days_before, start_month, active | Migration 007. `anchor_date` is the first due date of weekly and yearly payments (NULL for monthly, which use `due_day`). At most one occurrence per week (weekly) or month (the rest) |
| `fixed_payment_occurrences` | id, user_id, fixed_payment_id, due_date, amount_cents, paid_movement_id NULL, paid_date NULL, paid_outside_app (bool) | UNIQUE(fixed_payment_id, due_date); index (user_id, due_date) |
| `credit_cards` | id, user_id, name, closing_day, due_day, opening_cents, created_on, archived | Migration 008. `opening_cents` is what was already owed when the card was added |
| `card_payments` | id, user_id, card_id, local_date, amount_cents, created_at | index (user_id, local_date) |
| `debts` | id, user_id, direction (`ME_DEBEN`/`DEBO`), person, amount_cents, due_date NULL, moves_cash, created_on, closed_on NULL, deleted_at | Migration 008. `moves_cash = 0`: the money had already moved before it was added |
| `debt_payments` | id, user_id, debt_id, local_date, amount_cents, created_at | index (user_id, local_date) |
| `accounts` | id, user_id, name, kind (`BANCO`/`BILLETERA`/`EFECTIVO`/`AHORRO`), created_on, archived | Migration 016. The main account has no row: it is `account_id NULL` everywhere |
| `transfers` | id, user_id, from_account_id NULL, to_account_id NULL, amount_cents, local_date, created_at, request_id | Migration 016. Not income or expense. `movements`, `card_payments`, `debts`, `debt_payments` and `savings_entries` also have `account_id` |
| `savings_entries` | id, user_id, local_date, amount_cents (+ sets aside / − withdraws), goal_id NULL (NULL = the month's savings), source_movement_id NULL | index (user_id, local_date). Holds both set-aside savings and goal contributions. Migration 016: `auto` (set aside by the app) and `income_id` (which income it came from) |
| `savings_carry` | PK(user_id, month), amount_cents, advance_cents, waived_cents, counted_cents, last_target_cents NULL | Migrations 011, 012 and 015. What a month starts with, written only when it cannot be deduced (see the savings target): savings not set aside before, savings already set aside for a salary that came early, what the user chose not to set aside, earlier savings the user chose to count (`budget.countSaved`: they lower what is overdue first and then this month's target, that month only), and the target the previous month ended with if it changed later |
| `goals` | id, user_id, name, target_cents CHECK > 0, created_on, archived_at, deadline NULL | Phase 2. The saved amount is summed from `savings_entries` (index `ix_sav_goal`) |
| `daily_budget_snapshots` | PK(user_id, local_date), budget_cents, shortfall_cents, available_cents, pending_savings_cents, pending_fixed_cents, cushion_cents, days_to_cover, computed_at | `WITHOUT ROWID`. The last amount of each day. Today's is computed live and stored when it changes; the streak reads the closed ones |
| `day_confirmations` | PK(user_id, local_date), created_at | Days the user said nothing was spent: today, or yesterday if it had no movements |
| `month_closures` | PK(user_id, month 'YYYY-MM'), daily_streak_end, daily_best_end, savings_outcome, monthly_streak_end, monthly_best_end, closed_at | Phase 2. Never modified once written. There is no per-day table: the current month is recomputed |
| `help_seen` | PK(user_id, key), seen_at | Shows each contextual help only once |

Migration 008 also adds to `movements`: `card_id` (NULL unless it is an expense paid with a tracked card), `installments` (1 to 60) and `receipt` (file name of the photo).

**The place map** (`movements/presentation/place-map`): a full-screen page with MapLibre GL JS inside a WebView, drawn with the app's colors and Poppins over OpenFreeMap tiles (no key). `scripts/build-map.mjs` joins `map.html`, the library and the font in `map-page.json`, so the app never downloads code; run it after changing `map.html` or the version of `maplibre-gl`.
- Its content policy only allows `tiles.openfreemap.org`. That server sees the area being looked at, and nothing about the expense. The app never asks for the phone's location: the map opens near the last place chosen, or in the center of Lima.
- Tapping a shop takes its name and the nearest street from the map data; the tiles have no opening hours or house numbers. What the page sends is checked in `picked-place.ts`.
- Without internet it says so, and the place can still be typed.

Migration 015 adds `savings_carry.counted_cents`. Migration 014 adds `movements.place_lat` and `place_lng`, only for a place chosen on the map. Migration 013 adds `movements.place`: where it was spent, or who paid. Scans and detected payments fill it; the description is left for what was bought. Lists show the description or, without one, the place. Older rows keep the place in the description, and both are searched when suggesting the category of a known place.

Migration 011 adds `movements.is_salary` (NULL: not asked, so it is deduced; 0: not the salary; 1: the salary, whatever the amount) and `debts.request_id`.

Migration 009 only adds indexes: `ix_mov_money` (balance and range sums without opening the rows), `ix_mov_as` (last expense with the same description), `ix_mov_receipt`, `ix_pend_resolved` and `ix_debt_pay_debt`.

**Repeated reads:** `openDatabase` returns the connection wrapped in `withReadCache`. Two equal reads share one query until something is written; any write, transaction end or `exec` clears it all. Results over 200 rows and the `users` table are never kept.

**Background work:** `main/session/background.ts` is a queue that runs one task at a time when the app is idle (2 s at most): startup purges, reminders, widget, notices and the reload of screens that are covered. A covered screen that comes back into view loads at once.

**Delete with undo:** soft delete (`deleted_at`) plus a 5 s notice with a "Deshacer" (Undo) button. On startup the app purges rows deleted more than 24 h ago. Thanks to the partial indexes, deleted rows do not affect queries.

**No double saves (migrations 003, 010 and 011):** three layers.
- `SaveButton` ignores every tap after the first until the save ends.
- `movements`, `savings_entries`, `card_payments`, `debt_payments` and `debts` have a `request_id`, unique per user. The register screen and Home create the key; saving again with the same key returns the first row instead of adding one. Rows without a key are not limited.
- A fixed payment is marked as paid only if the database still has it as pending; otherwise the expense is rolled back. Transactions run one at a time, because they share one connection.

---

## 3. Formulas and invariants

### Definitions (in cents)

```
saldo            = saldo_inicial + Σ ingresos − Σ gastos sin tarjeta − Σ pagos de tarjeta ± préstamos   (real money)
apartado         = Σ savings_entries (month's savings + goals, everything accumulated)
disponible       = saldo − apartado
ahorro_faltante  = ahorro_arrastrado + ahorro de los sueldos cobrados − apartado_este_mes_sin_metas − lo que ya no se pide   (never below 0)
ahorro_pendiente = min(ahorro_faltante, disponible − fijos_pendientes − por_pagar − colchón)   (never below 0: savings never cause a shortfall)
fijos_pendientes = Σ UNPAID occurrences with due_date ≤ fin_ventana  (overdue ones included) + the part of later ones
por_pagar        = Σ card dues and own debts with due date ≤ fin_ventana  (overdue ones included) + the part of later ones
numerador        = disponible − ahorro_pendiente − fijos_pendientes − por_pagar − colchón
tope             = 1.5 × (numerador + gastado_en_el_periodo) / max(7, días_del_periodo)   (fixed income only)
presupuesto_hoy  = numerador ≥ 0 ? min(floor(numerador / días_a_cubrir), tope) : 0
sobrante         = numerador − presupuesto_hoy × días_a_cubrir, when the tope applies
falta            = numerador < 0 ? −numerador : 0         (the TOTAL shortfall, not per day)
te_queda_hoy     = min(presupuesto_hoy − gasto_del_día, numerador with everything recorded so far)   (never below 0 because of the second term)
```

`budget/application/savings-state.ts` is the only place that computes the savings of a month. The daily amount, Home, Categorías and Racha read it, so they always show the same figure.

Glossary: `saldo` balance, `saldo_inicial` opening balance, `ingresos` income, `gastos` expenses, `apartado` set aside, `disponible` available, `ahorro_pendiente` pending savings, `meta_ahorro_mes` monthly savings target, `ahorro_arrastrado` savings carried over from earlier months, `tope` daily cap, `gastado_en_el_periodo` spent since the last payday, `días_del_periodo` days in the pay period, `sobrante` surplus, `fijos_pendientes` pending fixed payments, `por_pagar` cards and debts to pay (stored together with `fijos_pendientes` in `pending_fixed_cents`), `préstamos` money lent (−) or borrowed (+) and its payments with the opposite sign, `fin_ventana` window end, `numerador` numerator, `colchón` cushion, `presupuesto_hoy` today's budget, `días_a_cubrir` days to cover, `falta` shortfall.

### Invariants

1. **Today's budget is live; spending only lowers what is left.**
   - It is computed every time it is shown, with everything recorded up to now. Income, savings, withdrawals, limits, the profile and reserved payments change it at that moment: nothing waits for the next day.
   - What was spent that same day is added back (`cashSpentOn`, and card purchases of that day are left out of the dues), so an expense lowers `te_queda_hoy` and never the day's amount. The order of the operations does not change the result.
   - Setting aside more than what was asked does not lower what a normal day is (`savedExtra` in `inputsAt`): the surplus can be saved without touching today.
   - It is stored in `daily_budget_snapshots` only when something changed, for the streak and for past days. Nothing is written for future days.
   - A closed day keeps its amount. It is computed again only if the income of that day changes or the profile did, and it never goes down unless income was deleted.
   - If days are missing (the app was not opened), their snapshots are computed when it opens again.
2. **All income counts the moment it is recorded.** One rule (`budget/domain/salary.ts`) decides which income is the salary: what the user marked as "Es mi sueldo" (It is my salary), or else at least half of it, from 3 days before payday. Income marked as not the salary never counts as one. It decides the window and "¿Ya cobraste?". `salary_cents` in the snapshot holds all the income of that day, to notice when it changes.
3. **Paying a reserved fixed payment does not count toward the day's spending and is not counted twice.**
   - Paying it lowers `saldo` and `fijos_pendientes` by the same amount, so the numerator does not change.
   - `gasto_del_día = Σ today's expenses without fixed_occurrence_id + Σ max(0, paid − reserved)` for fixed payments paid today.
   - If more than the reserved amount was paid, the excess does count as the day's spending.
4. **Savings are not counted twice.** Setting aside S/ X lowers `disponible` and `ahorro_pendiente` by X. The same happens with goal contributions, which come out of `disponible`.
5. **Unused money carries over to the following days with no special code:** tomorrow's budget is computed from the real balance. With fixed income the day never offers more than 1.5 times the average day of the period: otherwise the eve of payday would offer everything left. The surplus is shown in Home ("Te sobrarán S/ X") with a button to set it aside. Spending it is not overspending: "¿Me alcanza?" says so, and the streak compares the day with its amount plus its surplus.
6. **Rounding:** `floor` to the cent. The sum of the daily budgets never exceeds the available money.
7. **`días_a_cubrir` includes today:**
   - Fixed income: from today until the day before the next payday. If that salary already arrived early, until the day before the following one.
   - Variable income: the next 30 days, always. With an estimated payday, until the day before it, and never less than 7 days.
   - It is always ≥ 1.
8. **`fin_ventana` for pending fixed payments:**
   - Fixed income: the day before the next payday. What falls due later is saved in equal parts, one per payday since its previous due date (or one month before): otherwise a rent larger than a weekly salary would appear all at once.
   - On payday, before the salary is recorded, only what is due that day: the rest will be paid with that salary.
   - Variable income: the next **30 days**, even if an estimated payday comes earlier, because that payment is not guaranteed.
   - Occurrences are also created for the months in which the app was not opened.
9. **Savings target:**
   - Fixed income: stored as % or S/, and the other value is derived. In %, it applies to **every income of the month**, salary or not, once each: `ahorro_debido = floor(ingresos_mes × %)` and `meta_mes = floor(max(ingreso_esperado, ingresos_mes) × %)`. It never applies to the balance or to earlier savings. Loans, withdrawals and deleted income are not income. Months before 2027-01 keep the earlier rule (only up to the salary's target), so closed months do not show overdue savings. In S/, the target is that amount whatever comes in.
     - The monthly equivalent of the salary is: monthly ×1, biweekly ×2, weekly ×52/12. For the target of a given month, a weekly salary uses the paydays of that month (4 or 5).
     - Income dated before the account was opened is not counted: it was already in the opening balance.
     - A salary that comes up to 3 days early belongs to the month of its payday: with payday on the 1st, a holiday would put two salaries in one month and none in the next. A late one stays in the month it arrives and adds its own savings to that month's; if the previous month can still be completed, setting it aside completes that month.
     - Money set aside pays first what is overdue, then this month's target, and last the salary that came early. On days 1 and 2 the overdue part is dated in the month that ended, so Home and Racha never ask for the same money twice.
     - A withdrawal uses the savings of earlier months first, so setting money aside always lowers what is pending. If it touches this month's savings, the app asks whether it will be spent: then it is not asked for again this month. "Corregir mi ahorro" (Correct my savings) does the same.
   - What was not set aside carries over to the next month (`carriedSavings`): without it, day 1 would offer as spendable what was reserved the day before. It is deduced from the income and savings of each month since the last row of `savings_carry`. A row is written when the profile changes (the new target does not change the past, nor the month that just ended), when the user gives up part of it, when the only rows are of months that have not come yet (the clock was ahead), when the user taps "Ya no reservar eso" (Stop reserving that) and by migration 011 or an older backup, which start at 0. The monthly streak asks for the target of its month, after what is overdue has been paid.
   - Variable income: it is a % of each income received, so `meta_mes = floor(Σ ingresos_mes × %)`. See "When it is set aside".
   - **When it is set aside** (`savingsPlan` in the profile; "Cuándo se aparta" in Mi ahorro):
     - With every income (default): right after the income is saved, `setAsideAuto` records what is pending, up to what is left after the reserved payments. It is computed inside the transaction, so repeating it sets nothing aside. If it fails, the money is still reserved and the app completes it when it opens (`autoSave` in the root layout).
     - On fixed days: what was pending on the last of those days, minus what was set aside since. Income that arrives later waits for the next one.
     - By hand: the app only reserves it.
     - Deleting or changing an income gives back what came from it (`giveBack`), except what was already withdrawn. With automatic savings a withdrawal is never asked for again that month.
   - **Each month keeps its own target** (`savingsLog` in the profile): changing it does not rewrite earlier months in the history. Changes made before 2.10.6 were not stored, so their percentage is deduced from the amount.
10. **Profile change:** today's budget uses it at once. The streak keeps the lowest amount of that day (`cap_cents`). It applies from today, does not touch closed days or months and does not erase history.

### Numeric examples (the 4 combinations)

**A. Fixed income and fixed expenses.** Salary S/ 3,000 monthly, paid on 30/12. Today is 16/12.
- `días` = from the 16th to the 29th = **14**.
- Balance S/ 2,000.00 and set aside S/ 100.00, so available is **1,900.00**.
- Target 10 % = 300.00. 100.00 is already set aside, so pending savings are **200.00**.
- Fixed payments pending until 29/12: electricity 120.00 + internet 90.00 = **210.00**. Rent is due on 01/01, after payday, so it is not counted.
- Cushion **50.00**.
- Calculation: (1,900 − 200 − 210 − 50) / 14 = 1,440 / 14 = 102.857 → **S/ 102.85 per day**.

**B. Fixed income and fluctuating expenses.** Biweekly S/ 1,200, next payday 31/12. Today is 20/12.
- `días` = **11**.
- Available 900.00.
- Target S/ 150 already set aside, so pending savings are 0.
- Pending fixed payment: phone 49.90.
- Suggested cushion: 5 % of 2,400 = 120.00.
- Calculation: (900 − 0 − 49.90 − 120) / 11 = 730.10 / 11 = 66.372 → **S/ 66.37**.

**C. Variable income and fixed expenses.** Freelance, no estimated payday. Today is 10/12, so `días` = **30**.
- Available 1,300.00.
- Month's income 2,000.00 × 15 % = target 300.00. 200.00 is already set aside, so pending savings are 100.00.
- Fixed payments in the next 30 days: rent 600.00 + internet 90.00 = 690.00.
- Cushion 150.00.
- Calculation: (1,300 − 100 − 690 − 150) / 30 = 360 / 30 = **S/ 12.00**.

**D. Variable income, fluctuating expenses and a negative case.** Today is 12/12 and the estimated payday is 18/12: 6 days, so `días` = **7**, the minimum.
- Available 400.00, savings to set aside 60.00, fixed 350.00, cushion 100.00.
- 400 − 350 − 100 = −50: nothing is left to save, so pending savings are 0.
- The app shows **S/ 0.00** and "Te faltan S/ 50.00 para cubrir tus compromisos" (You are S/ 50.00 short of your commitments).
- Adjustment proposal: lowering the cushion to 50.00.

**Carrying the balance over two days.** Available 1,500, pending savings 200, fixed 450, cushion 100, `días` 15.
- Day 1: 750 / 15 = **S/ 50.00**. S/ 30.00 is spent, so the day is met.
- Day 2: (1,470 − 200 − 450 − 100) / 14 = 720 / 14 = **S/ 51.42**. The S/ 20 left over was spread across the remaining days.
- On day 2 the electricity bill is paid, reserved at 120.00:
  - The balance goes to 1,350 and fixed payments to 330. The numerator stays at 720.
  - Day 2's spending is 0.
  - Day 3: 720 / 13 = **S/ 55.38**.
- If electricity had cost 135.00, the **15.00 excess** would count as day 2's spending.

### Traffic light (proposed thresholds)

Home screen. It always shows color + icon + text:
- **Red** ("Crítico", critical):
  - today's spending exceeds the budget and its surplus, or
  - shortfall > 0, or
  - the month's Unnecessary spending is more than **20 %** of the month's spending.
- **Yellow** ("Excesivo", excessive): today's spending is between **80 % and 100 %** of the budget, or Unnecessary is between 10 % and 20 %.
- **Green** ("Vas bien", you're doing fine): in every other case.

### Category limits and real money
The monthly budget is not the money you have. Limits are a guide and never change the daily amount or the savings. Two sums, each with one source, meet in the last line:
- **Available** (`assignableMoney`, `budget/domain/assignable.ts`) = balance − savings (set aside and still to set aside) − pending payments and debts − cushion. The same subtraction as the daily amount, with everything recorded so far. Only money that exists: a salary counts when it is recorded.
- **Budget** (`budgetSummary`, `categories/domain/limits.ts`): monthly budget = sum of the limits. Left = monthly budget − spent + spent outside the limits. What goes over a limit, or has none, already lowered the balance, so it does not lower what is left in the other categories.
- **Unassigned** = available − left. Not "available − monthly budget": the monthly budget includes what was already spent, and the balance no longer does, so that would subtract it twice.
- What is left in the limits must not exceed what is available. `makeCategories` rejects raising a limit past it (`PRESUPUESTO_EXCEDIDO`), also during setup; lowering, or saving anything else about a category, is always allowed. Overspending, saving more or a new payment can break the balance later: Categorías says by how much and "Ajustar a lo que tengo" scales the limits, with undo. Savings come first: Ahorro del mes recalculates it while the goal moves and, if the limits no longer fit, offers to scale them when saving. Changing a limit never changes the savings goal.
- Fixed payments do not use up a category's limit: they are already reserved.

Per category: green ≤ 80 % of the monthly budget, yellow between 80 % and 100 %, red > 100 %.

### Streaks (Phase 2)

- **Daily streak.** Day *d* is evaluated when it ends:
  - Something recorded later than the next day does not rescue a day with no record, but an overspend always counts.
  - With movements: it is met if `gasto_del_día(d) ≤ the budget fixed for d + its surplus`. If the income that raised that day is deleted later, the day goes back to its own amount. Spending is measured as in the budget (of a reserved fixed payment only the excess counts). A day with only income is met.
  - Withdrawing savings after going over does not fix the day: `lockOverspent` keeps the amount it had before the withdrawal. Withdrawing first and spending later does count.
  - Without movements: it is met only if the user tapped "Hoy no gasté" (I didn't spend today) that day, or "¿Ayer no gastaste?" (Spent nothing yesterday?) in Home the next day: the same time there is to record an expense. An older day cannot be confirmed, and neither can one with movements. The daily notice works the same way.
  - Today is not evaluated until it ends: the streak shown runs up to yesterday.
- **Protectors.** At most 2 per month, reset every month and used **automatically** in date order. A protected day keeps the streak without adding to it. A protector is used only if there is a streak to save (with a streak of 0 none is spent). Approved example:
  - Budgets 50.00 / 51.42 / 55.38, spending 30 / 60 / 0 and day 3 not confirmed.
  - Day 1 is met (1). Day 2 goes over: protector 1 (1). Day 3 has no record: protector 2 (1). A third miss that month resets the streak to 0.
- **A day the app was not opened.** If it later receives an expense with a past date, its budget is computed and fixed once, with the data from before that day. Budgets are not computed for days without movements, so opening the app after several days stays fast.
- **Monthly streak.** A month closes from the 3rd of the next one (`month_closures`). Until the 2nd its last day can still be recorded and its target completed ("Apartar para {month}"). A month is met if the savings grew by at least `meta_mes`, without counting what paid earlier months and counting what was set aside in advance. The month that ended is judged with the target it had, even if it changes on days 1 or 2. With a target of 0 the month is not evaluated: the streak neither grows nor breaks.
  - Fixed income: the full monthly target is required, not the share proportional to what was paid.
  - A month without income breaks the streak, unless the target was saved anyway.
  - If setup happened mid-month, that month is not required: the monthly streak starts with the first full month.
  - Goal contributions do not count toward the month's savings target, so nothing is counted twice.
- **Editing past days.**
  - In the current month: the streak is recomputed in full from day 1 of the month, so protectors are reassigned in order.
  - In a closed month: nothing changes. The closure is final.
  - Each day is compared with its fixed budget, which is not recomputed because it is what the user saw.
  - Cost: 3 queries per range (spending per day, budgets, confirmations), with indexes.

### Goals (Phase 2)

- A contribution is a `savings_entries` row with `goal_id`. Only what can be set aside can be contributed (balance − what is already set aside).
- Money contributed stops being available from tomorrow's budget, because today's is already fixed.
- Withdrawing or deleting the goal returns the money to the available amount. Deleting can be undone.
- Expenses can use up money that was set aside. What is missing is taken from the general savings first and then from the goals, newest first. Goals show what is really there, and "Corregir mi ahorro" (Correct my savings) records it as withdrawals, with undo.
- **Estimated date:** `today + (remaining / pace)`, where the pace is what was contributed (net) in the last 90 days, divided by the days since the first contribution, with a minimum of 30 days. Example: S/ 100 today toward a S/ 1,000 goal gives S/ 100 every 30 days, so 270 days remain. With no contributions, or with withdrawals that cancel the pace, no date is shown.
- **Deadline (optional):** `remaining / whole weeks left`, rounded up, with a minimum of one week. Shown next to the estimated date.

---

## 4. Drivers: decision, effect and how to measure it

### Usability

| Decision | Effect on the driver | How to measure |
|---|---|---|
| A fixed "+" button on every tab, which opens Registrar (Register) with the app's own number pad already active | Tap 1 and the amount right away | Count taps in the manual test or in a Maestro flow |
| Defaults: GASTO, today, the category and payment method used last time, necessity "Necesario" | Can be saved in 2 taps (+ and Guardar). If the category changes, it is 3 | Time 10 registrations: p95 < 10 s |
| Categories are large chips with an icon (all visible, no dropdowns) | Choosing a category takes 1 tap | Same |
| Design tokens: touch area ≥ 48 dp, AA contrast, light/dark chosen by the user | Accessibility | Android accessibility inspector; review the tokens |
| States with color + icon + text. Domain errors with a code and their Spanish message | Understood without relying on color | Visual review |
| Soft delete with a 5 s "Deshacer" (Undo) notice | Undo on delete | Use case test |

### Performance

| Decision | Effect on the driver | How to measure |
|---|---|---|
| Home = 3 indexed queries (snapshot, today's spending, balance with `SUM`) in parallel; Poppins bundled (nothing is downloaded); the splash hides once data is ready | Startup < 2 s | Release build: `adb shell am start -W -n <pkg>/.MainActivity` (TotalTime) and a custom "start→data ready" mark in logcat |
| Tabs load lazily and the other screens are imported when opened | Less JS at startup | Same |
| `@shopify/flash-list` with *keyset* pagination `(local_date, id) < (?, ?)` of 50 rows (no OFFSET) | Smooth with 10,000 movements | Android performance monitor / RN Perf Monitor: no drops below 55 fps while scrolling |
| Totals and groupings with `SUM`/`GROUP BY` in SQL, never in JS | Same | `EXPLAIN QUERY PLAN`: must use the index (no `SCAN movements`); a test that times queries over 10,000 rows |
| Async expo-sqlite API, transactions for batch writes | Does not block the UI | Same |
| React Compiler on + zustand with selectors + static Context DI | No unnecessary renders | React DevTools Profiler: registering an expense re-renders only Home and the list |
| `seed` script (Perfil → Ayuda, long-press the version; release builds need `EXPO_PUBLIC_PERF=1`) that inserts 10,000 movements in one transaction | Makes the scenario reproducible | Measure the values above with that data |

---

## 5. Assumptions

1. **Credit** card: the expense counts on the day of the purchase (only the first instalment). The balance goes down when the card is paid; until then its dues are reserved.
2. **There is no password recovery**, because the app has no server. The user is warned when creating the account. The JSON backup lets the data be restored into a new account.
3. User = username + password (no email). Several accounts per device, with data separated by `user_id`.
4. The database is **encrypted** with SQLCipher (`shared/data/sqlite/open-device-database.ts`). The key is random and lives in Android Keystore. `encrypted-file.ts` moves an existing database: the original is deleted only when the encrypted copy opens in a later start, and any failure keeps the original. If the key is lost, only a backup brings the data back. `plugins/with-database-encryption.js` adds the OpenSSL library that SQLCipher needs. Receipt photos are not encrypted.
5. Time zone: Peru is a fixed UTC−5 with no daylight saving time since 1994. The local date is computed with a constant offset, without relying on `Intl` in Hermes, so it is deterministic in tests.
6. Currency format `S/ 1,234.50` (es-PE). Dates `dd/mm/yyyy`. Implemented by hand, with tests.
7. "Dinero disponible hoy" (money available today, variable income) **is** the current balance. In that profile the balance is not asked again at the end of setup.
8. If a fixed payment is marked "ya pagado este periodo" (already paid this period) during setup, the occurrence becomes `paid_outside_app`, with no movement, because the balance already reflects it.
9. If a category with movements is archived, they are kept. For new movements "Otros" (Other) is suggested. Deleting a category that has movements or fixed payments asks which active category they move to, and all of it happens in one transaction. One active category always remains.
10. Suggested values and where they come from:
    - Cushion: 5 % of monthly income (fixed) or 10 % of the reference average (variable). With no average: S/ 50.
    - Per-category budget: a split of the free money (income − fixed − savings, or what can be assigned this month if it is less): Food 35 %, Transport 15 %, Utilities 10 %, Health 8 %, Education 8 %, Clothing 7 %, Games 7 %, Other 10 %.
    - All of them can be edited.
11. "No estoy seguro" (I'm not sure):
    - Income: "¿En los últimos 3 meses recibiste casi el mismo monto en la misma fecha?" (In the last 3 months, did you receive almost the same amount on the same date?)
    - Expenses: "¿Más de la mitad de lo que gastas son pagos que se repiten con el mismo monto?" (Are more than half of your expenses payments that repeat with the same amount?)
12. Reminders with `expo-notifications`, local only. On Android 13+ permission is requested the first time a fixed payment is created, not at app startup.
13. If the salary (fixed income) is not registered on payday, the window moves to the next payday and the app reminds the user to register it, with the amount already filled in (1 tap).
14. Libraries:
    - expo-sqlite, expo-secure-store, expo-notifications, expo-print, expo-sharing, expo-file-system, expo-document-picker
    - @shopify/flash-list, zustand, zod (form validation and JSON import), date-fns
    - jest-expo for tests

---

## 6. Phase plan

- **Phase 1:**
  - Authentication, tutorial, setup (the 4 combinations, with saved progress), Home (budget, "?", traffic light, balance).
  - Register/edit/delete with undo, Movements (paginated FlashList), categories with a budget, fixed payments with reminders, synced savings target, monthly history, Profile.
  - `seed` script and domain tests.
- **Phase 2:** daily and monthly streaks, protectors, "Hoy no gasté", recomputation on edit, goals with contributions and an estimated date, help for those features.
- **Phase 3:** "¿Me alcanza?" (Can I afford it?), weekly summary, rule-based tips, PDF/CSV + sharing, validated JSON backup and import.

Domain tests (jest):
- daily budget (the 4 combinations, negative, rounding, carry-over, fixed payment paid with an excess, income received today)
- days to cover (end of month, 28/29 February, estimated payday, change of month and year)
- savings target sync in % ↔ S/
- traffic light
- setup plan per combination
- streaks and protectors (Phase 2)

---

## 7. Approved decisions

1. Passwords: **Argon2id** (RFC 9106), OWASP's first recommendation and more resistant than PBKDF2. OWASP minimum parameters: 19 MiB of memory, 2 passes, parallelism 1, a random 16-byte salt and constant-time comparison. It uses `react-native-quick-crypto` (native, off the JS thread), so it needs a *development build*: it does not work in Expo Go. Parameters are stored with each hash so they can be raised later.
2. Income received today shows up from tomorrow. The app shows a note when it is saved.
3. With fixed income, the days to cover run until the next payday. The user picks their paydays: monthly (one day), biweekly (two days, for example "15 and end of month" or "1 and 15") or weekly (one weekday). Day 31 means "end of month".
4. The traffic-light thresholds are approved.
5. Protectors are used automatically.
6. Goal contributions do **not** count toward the monthly savings target.
7. Editing a past day recomputes the daily streak against the stored budget. Closed months are not modified.
8. Withdrawing money from savings or from a goal is allowed, with a negative `savings_entries` row.

### Refinements found during implementation
- (Phase 2) A protector is used only if there is a streak to save: with a streak of 0, a missed day does not start a streak.

- **Savings with fixed income:** reserved in proportion to what has been paid in the month. Reserving the whole target on day 1, before the salary, would leave the budget at 0.
  - Fixed income with a target in S/: `ahorro_debido = min(meta, floor(meta × ingresos_mes / ingreso_mensual_esperado))`. In %: see invariant 9
  - Variable income: `ahorro_debido = floor(ingresos_mes × %)`
  - In both cases: `ahorro_pendiente = max(0, ahorro_debido − apartado_mes)`
  - The monthly streak (fixed income) is met if `apartado_mes ≥ meta`.
- **Payday starts the new period:** the next payday is the first payday **after** today. Until the salary is registered the budget on payday is low, and the app asks for it.
- **Movements from before setup:** the balance only adds movements dated ≥ the opening-balance date, because that balance already includes them. Earlier ones appear in the history.

## 8. Resolved questions (original text)

1. **Password hashing and Expo Go.**
   - expo-crypto has no PBKDF2.
   - **Option a:** PBKDF2 in pure JS (`@noble/hashes`). It works in Expo Go, but with the 600,000 iterations OWASP recommends it probably takes several seconds on a mid-range Android in Hermes (to be measured). Iterations would have to be lowered.
   - **Option b (recommended):** `react-native-quick-crypto`, which is native and fast. It needs a *development build* (`expo-dev-client`) instead of Expo Go. That build is needed anyway to measure startup in release.
2. **Income in the middle of the day.** Do you confirm it does not change today's budget and only shows up from tomorrow (invariant 2)? Changed in 2.9.6: it counts at once.
3. **Days to cover with fixed income.** Until the next payday (proposal) or always until the end of the month?
4. **Traffic-light thresholds.** Do you accept those in section 3 (80 %, 100 % and 20 % Unnecessary)?
5. **Protectors.** Are they used automatically (proposal) or does the user decide to use them?
6. **Goal contributions.** Do they count toward the monthly savings target and the monthly streak? I propose **no**: the monthly target is general savings and named goals are measured separately.
7. **Editing past days.** Do you accept recomputing daily streaks from the edited day, comparing against each day's stored budget, without touching closed months?
8. **Using set-aside savings.** Can money be withdrawn from savings or from a goal so it becomes available again? I propose yes, with a negative entry in `savings_entries`.

## 9. Phase 1: implementation status

### Differences from the original design
- **The profile is stored as JSON** in `user_settings.profile_json`, instead of one column per field. No query filters by those fields, so there is no need to normalize them.
- The due-date table is called `fixed_occurrences`.
- "Paid outside the app" is represented as `paid_date` with `paid_movement_id = NULL`. Those occurrences are never reserved, because they do not touch the balance.
- Streaks (`day_confirmations`, `month_closures`) and goals (`goals`) arrive with migration 002 (Phase 2). No row is stored per day: the current month is recomputed and closed months store only their result.
- Migration 005 adds `user_settings.last_seen_date` (last day the app was used, to notice a phone clock moved back) and removes unpaid occurrences duplicated in a month that was already paid.
- The dependency rule between layers is checked by ESLint with `no-restricted-imports` (`eslint.config.js`).

### How it is verified
| What | Where |
|---|---|
| Domain rules: budget (4 combinations, negative, rounding, carry-over), day window, monthly/biweekly/weekly paydays, February and year change, savings, traffic light, setup (4 combinations and validation) | `src/app/shared/domain/__tests__`, `src/app/features/*/domain/__tests__` |
| Full flow against real SQLite (migrations + repository SQL + use cases):<br>• budget fixed during the day<br>• fixed payment with an excess<br>• salary received today<br>• savings without double counting<br>• balance carry-over<br>• undo<br>• keyset pagination<br>• per-user isolation<br>• index use (`EXPLAIN QUERY PLAN`) | `src/app/main/__tests__/budget-flow.test.ts` (uses `node:sqlite`) |

### Reminders
- When reminders are scheduled, the occurrences for the next 45 days are created first, so they exist as soon as setup ends.
- They are rescheduled when the profile is finished or changed, when the app opens and 1 s after any data change (paying or settling an occurrence, creating or deleting a fixed payment, deleting or restoring an expense…). The root route does this by listening to `dataVersion`, so screens do not have to remember.
- Notification permission (Android 13+) is requested when setup closes only if there is fixed income or fixed payments, when a fixed payment is created, when saving Recordatorios with any reminder on, and from the card in Avisos, which explains what the reminders are for first and is offered once. The Android channel is also created on Android < 13.
- **Backup:** every 30 days without creating one (counted from the first day of use if there is none). It is added only when scheduling the phone, because Avisos has its own 7-day notice.
- Reminder keys are `kind-reference` (`pago-12`, `gastos-2026-12-16`). The same key names the system notification, its buttons and where a tap leads (`openNotice` in `src/app/main/session/notices.tsx`).
- Every notification button opens the app. There is no background task, so nothing is saved while the app is closed. "Hoy no gasté" only counts if the notification is from today. Amounts are left out of system notifications because they show on the lock screen.
- Avisos (the bell in Inicio) stores no notices: `inbox.ts` derives them from the reminders of the last 7 days that already fired and still apply, plus a backup older than 7 days. Read marks, the last streak shown, the profile photo and whether Inicio hides its amounts are phone preferences (`prefs.ts`), so they are not in the backup.

## 10. Phase 2: implementation status

- **New tables (migration 002):** `goals`, `day_confirmations`, `month_closures`, and the `ix_sav_goal` index.
- **Screens:**
  - Home: streak card with the month's days (color + icon + text), protectors left, "Hoy no gasté" with undo, monthly streak and a "?" with the rules.
  - Goals: a new tab. (Since section 12, streaks have their own screen and Profile is a tab.)
- **Tests:**
  - `features/streaks/domain/__tests__`: daily streak, protector cap and monthly reset, month change, month without income, recompute after editing a past day.
  - `features/goals/domain/__tests__`: validation, progress and estimated date.
  - `main/__tests__/streaks-goals-flow.test.ts`: the same end to end against SQLite, including closing a fixed-income month and that goals are not counted twice.

## 11. Phase 3: implementation status

### "¿Me alcanza?" (Can I afford it?) (Home → button below the budget)
- Simulates a purchase made today. **It saves nothing**: neither a movement nor tomorrow's budget (computed like the existing "tomorrow" notice, without fixing it).
- Verdict (`budget/domain/affordability.ts`):
  - **Green:** fits in what is left today.
  - **Amber:** does not fit today, but tomorrow there is still budget without touching reserved money. Shows tomorrow's budget before and after.
  - **Red:** would use reserved money (pending savings, fixed payments, cushion) or costs more than everything available.
  - **Red, "mañana ya está en 0"** (tomorrow is already at 0): if tomorrow has no budget even without the purchase (the day before payday), the text does not blame the purchase. What fits in what is left today stays green.
- Example: free S/ 1,610 for 13 days. S/ 1,500 gives amber (tomorrow drops from S/ 123.84 to S/ 8.46); S/ 1,700 gives red.
- From the result, "Registrar este gasto" (Register this expense) opens Registrar with the amount already filled in.

### Weekly summary and tips (Resumen tab)
- The week runs from Monday to today and is compared with **the same days** of last week (a Wednesday compares Mon–Wed with Mon–Wed). Comparing half a week with a full one is misleading.
- What is compared is **day-to-day spending**: expenses that pay a fixed payment (rent, electricity) are shown separately and do not count toward "up"/"down", because they fall in one week and not the other. A category's pace leaves them out too, as its limit does.
- Tips (`insights/domain/advice.ts`): at most 3, in this fixed order, and each one quotes the user's figures. With no data, none.
  1. **A category's pace:** from day 7 of the month, if at the current pace a category with a budget will exceed it by S/ 20 or more (and has not exceeded it yet: its traffic light already shows that).
  2. **The week goes up:** at least S/ 20 and 25 % more than last week at the same point; quotes the category that rose most.
  3. **Unnecessary this week:** at least S/ 20 and 20 % of the week's spending.
  4. **The week goes down:** at least S/ 20 less than last week.
- Totals come from `totalsBetween(from, to)`, which replaces `monthTotals` in the repository (the `monthTotals` use case is unchanged) and uses the partial indexes.

### Monthly trend (Resumen → Mes)
- Expenses and income of the six months ending in the chosen one. Hidden when the earlier five are empty.
- The current month is compared with the previous one **up to the same day**; a finished month, with the whole previous month.

### Search and repeat (Movimientos)
- Search covers the whole history, ignoring the month. It matches description, notes and category name without accents or case, or the amount (`12` finds 12.00 to 12.99; `12.50`, only that).
- Pages go through `shared/domain/pager.ts`: one pager per query, closed when the filter changes, so a late page never mixes in and a failed one can be retried.
- Repeating copies a movement with today's date. Payments of a fixed payment cannot be repeated: they are paid from their due date.

### Export (Resumen → chosen month)
- **PDF:** the month's report on A4: brand header, totals, share of fixed and unnecessary spending, spending per category (bar, budget, how much it went over) and movements grouped by day with the day's total. It says when the month is still open. It is built as HTML and `expo-print` converts it, with a fixed text size. It can be previewed in the system print screen (which also saves it to the phone) or shared. An empty month shows a message instead of a blank file. All user text is escaped.
- **CSV:** one row per movement. UTF-8 BOM (so Excel shows ñ and accents), dates dd/mm/yyyy, amounts `1234.50` with no thousands separator, quoted text and cells starting with `= + - @` neutralized so they do not run as formulas. Separator: comma.
- Shared files are written to the cache with a clear name (`dailywise-2026-12.pdf`) and the share sheet opens. Closing the sheet is not an error.
- Movements are read in pages of 500 with the same keyset as the list.

### JSON backup and import (Perfil → Respaldo)
- **Contents:** profile, categories (archived too), fixed payments (inactive too), occurrences, movements, goals (deleted ones too, because their contributions reference them), savings, budgets fixed per day, "Hoy no gasté" confirmations, closed months and help already seen.
- Fields added by migrations 007 and 008 have defaults, so older backups still restore.
- **Receipt photos** are optional ("Incluir fotos de recibos") and go inside the JSON in base64. If they do not fit, saving fails and says so; photos are never left out silently. Restoring writes the files first, with new names, and only then replaces the data.
- **Never included:** password, salt, session, or a half-finished setup. Deleted movements pending undo are not included either; a fixed payment paid with one of them is backed up as pending.
- **Validation before touching anything** (`backup/domain/backup-format.ts`, strict zod):
  - maximum size 40 MB, read from the picker before the file is opened;
  - known format and version, and a database no newer than the app;
  - integer amounts in cents within the cap, real dates, text with the same limits as the app, enums and unknown fields;
  - the complete profile (consistent income type, paydays matching the frequency, savings ≤ 100 %);
  - references between tables: category, occurrence, fixed payment, goal, and the movement that paid an occurrence. No repeated ids, dates or category names.
- **Import replaces** all of the user's data in a single transaction. It is confirmed first in plain words, on the same screen that saves a backup.
- The file's ids are internal: importing creates new ids (ids are global across users on the same phone).
- If any validation fails: the message "Ese archivo no es un respaldo válido…" (That file is not a valid backup…) with the detail, and nothing changes.
- **When saving** the same schema validates too: a backup that could not be restored is not handed over (a different message, because nothing was imported).

### Tests
- `budget/domain/__tests__/affordability.test.ts`: the three colors and the edges (exactly 0, already over today, more than what is available).
- `insights/domain/__tests__`: weeks (Monday, year boundary) and each tip rule, with its minimums and the cap of 3.
- `backup/presentation/__tests__/reports.test.ts`: CSV (BOM, format, quotes, formulas) and HTML escaping for the PDF.
- `main/__tests__/backup-flow.test.ts`: a round trip to another user (same data, budget, streaks and goals), the 4 profile types (biweekly, weekly, switched to variable, variable with an average), importing twice does not duplicate, and 14 damaged files rejected without changing anything.
- `main/__tests__/budget-flow.test.ts`: "¿Me alcanza?" does not write to the database, and the range totals query uses indexes.

## 12. Redesign: settings, language and account

The visual direction is in [DESIGN.md](DESIGN.md).

### Phone preferences (`shared/presentation/prefs.ts`)
- Theme, language, text size, reduced motion, which reminders to send and the date of the last backup. They live in `expo-sqlite/kv-store`, belong to the phone and not to the account, and are not part of the backup.
- They are read synchronously, so the first screen already has the right theme and language.
- `t()` is not reactive. When the language changes, the root remounts the screens and reschedules the reminders.
- What the user typed is never translated. Default categories are stored in Spanish and translated when shown (`categoryLabel`).

### Account
- **Change password:** checks the current one, then stores a new Argon2id hash.
- **Wrong passwords:** after 5 in a row for a username, login and change password wait 30 s, then 1 min after each further failure. Sign up waits the same way after 5 taken usernames. The count lives in secure-store, so closing the app does not reset it. The wait uses a clock that only moves forward, so changing the phone's time does not skip it; reopening the app starts the wait again.
- **Android copies:** `plugins/with-no-device-copy.js` excludes all app data from cloud backup and phone-to-phone transfer. It replaces the expo-secure-store rules, so do not remove it alone. To move to another phone, use the app backup.
- **Fingerprint** (Perfil → Seguridad): asks on a cold start and after 5 minutes in the background. It only covers the screen: the session stays open, so payments are still detected. The password always works, with the same wait after failures. Only Android class 3 (strong) biometrics are accepted, and the phone's PIN is not an alternative.
- **Delete my data** (Perfil → Borrar mis datos): the user types BORRAR (DELETE in English). Every table of that user and the account are deleted in one transaction, then the session and the scheduled reminders are cleared.

### Encrypted backup
- Optional password of at least 8 characters. The whole JSON is encrypted with AES-256-GCM; the key comes from Argon2id (19 MiB, 2 passes) with a random salt per file.
- A wrong password and an altered file give the same message, and nothing is restored.
- The password is not stored anywhere: without it the file cannot be opened.

### Setup and profile
- With no session the app opens at `(auth)/empezar`: create an account or log in. A new account goes to the setup questions, and from there `bienvenida` restores a backup instead.
- The financial profile is one list (`mi-perfil`) where each line opens its own step, and the savings target on another (`meta-ahorro`). Both save through `onboarding.changeProfile`.
- `ahorro` shows the accumulated savings, this month, a chart, each month and its operations. `budget.savingsHistory` builds it from `savings_entries` and the monthly ledger: nothing else is stored. Within a month, what was set aside counts first toward the target and the rest is extra (`budget/domain/savings-history.ts`). The total target (`savingsTotalCents` in the profile) only shows progress: it reserves nothing.

### Tests
- `main/__tests__/account-flow.test.ts`: changing the password and deleting an account.
- `backup/data/__tests__/aes-backup-cipher.test.ts`: the encrypted backup.
- `shared/i18n/__tests__/i18n.test.ts`: every text has an English version.
- `theme/__tests__/contrast.test.ts`: AA contrast in both themes.

## 12a. Accounts and transfers (`features/accounts`)
- Accounts split the balance; they never change it. The main account holds the total minus the others, so the sum always matches the balance and everything recorded before accounts existed stays in it. The budget, the limits and the savings keep using the total.
- Each income, expense, card payment, loan and loan payment can name its account. A card purchase has none: the card payment does.
- A new account takes its money from the main one. "No estaba en mi saldo" adds it to the opening balance instead: it is not income, so nothing is saved from it.
- Deleting an account archives it: its money goes back to the main one and its operations keep its name.
- With only the main account, no form asks for one.

## 12b. Cards, debts, receipts and widget

### Credit cards (`features/cards`)
- A purchase goes into the first closing date on or after it; the statement is due on the first payment day after that closing. Installment `k` goes into the `k`-th following statement, and leftover cents go into the first one.
- Payments cover the oldest statement first. Nothing about statements is stored: `cardDues` derives them from purchases and payments.
- In the day's spending a purchase counts as one installment; in the month's totals it counts in full.
- An expense with `CREDITO` and no card behaves as before migration 008: it lowers the balance the same day.
- No interest or fees: each bank computes them differently. The user adds them as an expense.
- A card with debt cannot be deleted.
- The name rejects every digit (form, use case and backup import), so a card number is never stored there. There is no field for the number, CVV or expiry date.

### Debts (`features/debts`)
- Lending lowers the balance and borrowing raises it, but neither is an expense or income. Payments do the opposite.
- What you owe is reserved if it falls due before payday. What others owe you is never counted, because it may not arrive.
- Closing a debt keeps the balance as it is. Deleting it undoes everything it moved.

### Receipt photos (`movements/data/expo-receipt-store.ts`)
- Resized to 1400 px and saved as WebP in the app's private folder (older photos stay in JPEG). Re-encoding also removes the location stored by the camera.
- On startup the app deletes photos that no movement uses and are more than 1 hour old.

### Profile photo (`auth/data/expo-profile-photo-store.ts`)
- Chosen from the gallery or taken with the camera, cropped in the system editor and saved as a 480 px WebP in the app's `perfil/` folder, under a new name each time. Reading and re-encoding the picture is shared with receipts (`shared/data/photo-file.ts`).
- The file name is a phone preference per user (`photo` in `prefs.ts`), so the photo is **not in the backup**; the "Tu foto" sheet says so. The file is deleted when the photo is replaced or removed, and with the account.

### Scan a receipt or screenshot (`features/scan`, `modules/receipt-text`)
- `scan.take` picks or takes the photo, reads its text and returns a draft. It never saves: the user checks it and taps "Guardar".
- The text is read on the phone with ML Kit's bundled Latin model, so it works with no internet. `plugins/with-quiet-reader.js` removes the service that would send the library's usage data to Google.
- `receipt-parser.ts` is plain TypeScript. It joins the pieces of each line by position, also when the photo is tilted, and looks for the total, place, date and payment method. If no line says "total" it offers up to 3 amounts to choose from.
- A place already used gets the category, method and necessity of the last time. Whatever was not in the photo is marked so the user confirms it.
- If nothing can be read, the photo is kept and passed to `registrar`. If a movement with the same type, amount and date exists, the app asks before saving.
- Screenshots of Yape, Plin and banks follow the wording known today: a new wording needs a new rule and a test.

### Widget (`modules/daily-widget`)
- The native side computes nothing. After each data change the app sends the text for today and the next 6 days (`budget.forecast`), and the widget picks today's in Lima time. After that it shows "Abre DailyWise".
- Android refreshes it every 30 minutes, so at midnight it can lag by that much. Signing out clears it.

### Tests
- `scan/domain/__tests__/receipt-parser.test.ts` and `main/__tests__/scan-flow.test.ts`: reading a photo, and from the photo to the saved movement.
- `cards/domain/__tests__/credit-card.test.ts`: closing and due dates, short months, installments.
- `main/__tests__/cards-debts-flow.test.ts`: balance, reserve, reminders, widget days, photos and backup.

## 13. Detected transactions (Android)

Reads notifications from payment apps and keeps each payment as **pending** until the user confirms it. Nothing becomes a movement on its own, and pending items do not enter the budget, totals, streaks or goals: they live in their own table.

### Path of a notification

1. `PaymentListenerService` (`modules/payment-notifications`) receives it. If the app is not in the allowed list, it stops there, before opening the content.
2. `PaymentTaskService` runs the `DetectarMovimiento` task registered in `index.ts`, also with the app closed.
3. `detections.process` checks the app again, then the security filter (`domain/security-filter.ts`), and only then parses the text. The filter drops anything with a word from `domain/security-words.ts` or an isolated number of 4 to 8 digits that is not an amount in soles, a date or a time. When in doubt, it drops. It stores nothing if there is no open session, detection is off, the notification is older than the activation, or it is not a clear payment.
4. When the app opens or comes back, `detections.catchUp` reads again what is still in the notification bar, in case Android stopped step 2.

### What is stored

`pending_movements` (migration 006) has the amount, type, source, time, counterparty, reason and a SHA-256 fingerprint. The notification text is never stored or logged. Once an item is confirmed or discarded, its counterparty and reason are erased; the fingerprint stays 30 days so the same notification does not come back. Pending items are not part of the backup.

### Rules

- **Duplicates:** the same fingerprint within a minute is ignored. The same amount within 10 minutes is kept and marked as a possible duplicate, unless one is income and the other an expense.
- **Confirm** uses the movements use case, with an idempotency key per item and attempt: if the app dies halfway, confirming again returns the same movement.
- **Whitelist and templates:** `features/detections/domain/parsers`. Package names and phrases are marked `SUPUESTO` until they are checked against real notifications.
- **Builds:** `plugins/with-payment-notifications.js` removes the listener service when `SIN_DETECCION=1`. The app then hides the feature.
- **Simulator:** `routes/simulador.tsx` only loads its screen in development.

### Why our own native module

Reviewed on 2026-12-20, reading each package's source without installing it. None was adopted.

| | `expo-notification-listener` | `expo-android-notification-listener-service` | `react-native-android-notification-listener` |
|---|---|---|---|
| Version, date | 0.1.3, 2026-07-10 | 1.1.0, 2025-01-20 | 5.0.1, 2022-12-22 |
| Reason to reject | Passes the text of every app to JavaScript | Loses notifications when JavaScript is not running | No release since 2022; asks for `READ_PHONE_STATE`, boot and foreground service permissions |

`modules/payment-notifications` has no third-party dependency and no network code.
