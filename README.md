<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="DailyWise: know what you can spend today. Offline personal finance for Peru. The home card reads 'Disponible hoy: S/ 102.85'.">
</p>

<p align="center">
  <a href="docs/ARCHITECTURE.md">Architecture and formulas</a> ·
  <a href="docs/DESIGN.md">Visual direction</a> ·
  <a href="docs/diagram/">Diagrams (Spanish)</a>
</p>

DailyWise turns your balance, your fixed payments and your savings target into **one number a day**: how much you can spend today without falling short before your next payday. It is built for Peru (soles, dd/mm/yyyy, America/Lima), runs offline (only the optional map to choose a place uses the internet) and keeps everything in SQLite on the phone. Android first. The app's interface is in Spanish or English, with a light and a dark theme.

## How today's number is made

```
today = (available − pending savings − pending payments − cushion) ÷ days until payday
```

With S/ 1,900 available, S/ 200 of savings still to set aside, S/ 210 of bills due before payday, a S/ 50 cushion and 14 days to cover, you can spend **S/ 102.85** today. The number is fixed when the day starts: what you spend today lowers what is left today, and tomorrow's number is recomputed from your real balance, so whatever you don't spend is spread across the remaining days.

The four income and expense profiles, the negative case and every invariant are worked through in [ARCHITECTURE.md](docs/ARCHITECTURE.md#3-formulas-and-invariants).

## What's in the app

- **Register in 2 or 3 taps:** the "+" button opens the number pad with last time's category and payment method already chosen.
- **Scan a receipt or a payment screenshot:** the amount, place, date and category fill themselves in. It is read on the phone, with no internet, and nothing is saved until you check it.
- **Search** your whole history by text or amount, and **repeat** a movement with one swipe.
- **Fixed payments** (weekly, monthly or yearly, with an optional end date) with due dates and local reminders, reserved before they fall due.
- **Credit cards:** closing day, payment day and installments. A card expense lowers your balance when you pay the card, and what falls due before payday is reserved. No interest is calculated.
- **Debts and loans:** who owes you and whom you owe. Lending is not spending and borrowing is not income.
- **Receipt photos** on an expense, stored on the phone and optional in the backup.
- **Android widget** with "Disponible hoy" and a "+" button, and **fingerprint unlock**.
- **Savings target and goals**, with how much to put away each week if you set a deadline, set aside without counting the same money twice.
- **Streaks:** a daily streak with 2 automatic protectors a month, and a monthly savings streak.
- **"¿Me alcanza?"** (Can I afford it?): tests a purchase against today and tomorrow without saving anything.
- **Weekly summary, six-month trend and tips** that quote your own figures.
- **PDF and CSV export, and a JSON backup**, encrypted with a password if you want, validated before anything is replaced.
- **Settings:** theme, text size, reduced motion, language, reminders, password change and deleting all your data.

## How it's built

Expo SDK 58, React Native 0.88, React 19.3, TypeScript and expo-router. Each feature is a bounded context with Clean Architecture layers (`domain`, `application`, `data`, `presentation`), wired in a single composition root, and ESLint enforces the dependency rule between them. Passwords use Argon2id; there is no server and no account recovery.

Details: [folder structure and dependency rule](docs/ARCHITECTURE.md#1-folder-structure), [data model](docs/ARCHITECTURE.md#2-data-model-sqlite), and the [diagrams](#diagrams) below.

## Tech stack

| Area | Technology | Used for |
|---|---|---|
| Platform | Expo SDK 58, React Native 0.88, React 19.3 | Android app, development build with React Compiler |
| Language | TypeScript 6 | Strict types across every layer |
| Navigation | expo-router, react-native-safe-area-context | File-based routes with session guards |
| Lists and motion | @shopify/flash-list, react-native-reanimated 4 | 10,000-row lists with keyset pagination, press and sheet motion |
| State and validation | zustand, zod | Session state; form validation and backup import |
| Storage | expo-sqlite (WAL, `PRAGMA user_version` migrations) | All data, local and offline |
| Security | react-native-quick-crypto (Argon2id), expo-secure-store | Password hashing and encrypted backups; session id and database key in the Android Keystore. The database is encrypted with SQLCipher |
| Device features | expo-notifications, expo-print, expo-sharing, expo-file-system, expo-document-picker, expo-image-picker, expo-image-manipulator, expo-local-authentication | Receipt photos, fingerprint unlock, payment reminders, PDF reports, CSV and backup sharing, restoring a backup |
| Icons | @expo/vector-icons (Material Community Icons) | Outline icons, filled for the active tab |
| Quality | jest-expo, `node:sqlite`, ESLint 9 | Domain and SQLite flow tests; the dependency rule between layers |

## Diagrams

Generated from the source code at commit `b7785de`, before the redesign: they do not show the settings screens, the encrypted backup, the fixed payments → categories dependency, credit cards, debts, receipt photos, the widget, the receipt scanner, or the current start and setup of a new account. The labels are in Spanish, like the app. Click an image to open it at full size.

**Architecture.** The JS process, its composition root, the use cases and the native services around them.

![Architecture Diagram - DailyWise app structure](docs/diagram/references/dailywise-diagrama-arquitectura.png)

**App flow.** From opening the app to registering an expense, including the session, profile and tutorial checks.

![Flow Diagram - From opening the app to registering an expense](docs/diagram/references/dailywise-diagrama-flujo.png)

**Daily budget.** How "Puedes gastar hoy" is computed once a day and fixed with `INSERT OR IGNORE`.

![Sequence Diagram - How the daily budget is computed](docs/diagram/references/dailywise-presupuesto.png)

**Classes.** The ports and data types behind the daily budget. The code has no classes except `DomainError`; the rest are TypeScript interfaces and records.

![Class Diagram - Daily budget ports and data types](docs/diagram/references/dailywise-diagrama-clases.png)

**Database.** The physical SQLite schema with only the foreign keys the migrations declare.

![Database Diagram - SQLite physical schema](docs/diagram/references/dailywise-diagrama-base-datos.png)

## Run it

You need:

- Node 22.5 or later (the tests use `node:sqlite`) and pnpm.
- Android SDK + JDK 17, and a phone with USB debugging or an emulator.
- **A development build. It does not run in Expo Go**, because Argon2id password hashing uses a native module.

```bash
pnpm install
pnpm android            # builds and installs the development build, then opens Metro
pnpm android:release    # release build on the device, for performance checks
pnpm android:apk        # small APK to share (Windows), in android/app/build/outputs/apk/release
pnpm android:apk:deteccion  # same APK with detected transactions; install it over USB (see below)
```

**Detected transactions need a development build, not Expo Go.** `pnpm android` and `pnpm android:release` include them. `pnpm android:apk` leaves them out on purpose: Google Play Protect can block an APK that reads notifications when it is installed from a browser, a chat or a file manager. To try that APK, install it with `adb install`.

**Sign the APK before you share it.** Without your own key, the release is signed with the public debug key, and anyone can build an "update" that reads the app's data. Create a key once and keep it outside the repository, then add these lines to `~/.gradle/gradle.properties`:

```properties
DAILYWISE_STORE_FILE=C:/path/outside/the/repo/dailywise.keystore
DAILYWISE_STORE_PASSWORD=...
DAILYWISE_KEY_ALIAS=dailywise
DAILYWISE_KEY_PASSWORD=...
```

Android does not update an app signed with a different key: save a backup from the app first, uninstall it, then install the new APK.

## Test it

```bash
pnpm test               # domain rules + full flow against real SQLite
pnpm typecheck          # strict TypeScript
pnpm lint               # ESLint, including the dependency rule between layers
```

<details>
<summary><strong>Measure the requirements (usability and performance targets)</strong></summary>

These are the targets and how to measure them on a device. They are not recorded results.

1. **Startup under 2 s** (release build, mid-range Android):
   - `adb shell am force-stop com.dailywise.app`
   - `adb shell am start -W -n com.dailywise.app/.MainActivity` → note `TotalTime`.
   - `adb logcat -s ReactNativeJS | grep "\[perf\]"` → shows `inicio usable: N ms`, from JS start until Home has data.
   - Repeat 5 times and use the median.
2. **10,000 movements:**
   - The tool is hidden in release builds. Build with `EXPO_PUBLIC_PERF=1` to show it.
   - Open Perfil → Ayuda and **long-press** the version text.
   - Tap "Generar 10 000 movimientos" (Generate 10,000 movements). They are dated before your opening balance, so they do not change your balance.
   - Repeat step 1, then scroll Movements and Summary in earlier months with the Perf Monitor (developer menu). Target: above 55 fps while scrolling.
3. **Register an expense in 3 taps and under 10 s:**
   - Count the taps: + → amount → (category, if it is not the usual one) → Guardar.
   - Time 10 registrations. Target: p95 under 10 s.
4. **Backup with 10,000 movements** (after step 2):
   - Perfil → Respaldo → "Crear respaldo": time it until the share sheet appears, and note the file size.
   - Create another account and on the welcome screen choose "Elegir archivo de respaldo": time the import.

</details>

<details>
<summary><strong>Manual checks the tests don't cover</strong></summary>

- **¿Me alcanza?:** Home → "¿Me alcanza?". Try an amount below what is left today (green), one above it (amber, with tomorrow's budget before and after) and a huge one (red). Check in Movements that nothing was registered.
- **Export:** Summary → pick a month with data → PDF and CSV. Open the CSV in Excel or Google Sheets on the phone and confirm that accents, ñ and amounts read correctly.
- **Backup:** save a backup, change something, restore the backup and confirm everything came back. Also try a file that is not a backup: it must say it is not valid and change nothing.

</details>
