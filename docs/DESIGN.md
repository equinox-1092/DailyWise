# DailyWise: visual direction

Recorded in Phase 2 from what was built in Phase 1. Every new screen follows it. The values below come from `src/app/shared/presentation/theme/tokens.ts`; if the two disagree, the code wins and this file gets updated.

## Character

- **An everyday tool, sober and trustworthy.** Nothing competes with the "Puedes gastar hoy" (You can spend today) number.
- **Dial:** ENERGY 1 / RHYTHM 1 / MOTION 1. Calm, a predictable layout, and motion only as a response: pressing scales buttons to 0.97 and chips and icons to 0.96, and sheets rise from the bottom.
- **Own motif:** the amount in soles is the protagonist of every screen, and the day grids (streaks) show progress as facts, not as prizes.

## Color

<p align="center">
  <img src="../assets/readme/palette.svg" width="100%" alt="DailyWise color tokens: light and dark interface palettes and the fixed brand colors of the mark">
</p>

- **One accent, teal**, for actions and focus: `primary` `#0F6E66` in light, `#3CC4B5` in dark.
- **Status colors** (`good`, `warn`, `bad`) only communicate status, and always come with an icon and text. Each has a soft fill (`goodSoft`, `warnSoft`, `badSoft`) for pills and banners.
- **Warm near-white background** (`#F6F6F3`) and near-black (`#0E0F10`). The theme follows the system.
- **AA contrast in both modes.** Control outlines (`borderStrong`: `#8F938D` light, `#6B7075` dark) reach 3:1 on the surface so chips and options look tappable.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F6F6F3` | `#0E0F10` | Screen background |
| `surface` | `#FFFFFF` | `#18191B` | Cards and sheets |
| `surfaceAlt` | `#EEEEEA` | `#232528` | Tracks, secondary fills |
| `text` | `#16181A` | `#F1F1EE` | Body text and amounts |
| `textMuted` | `#5E6267` | `#A3A7AC` | Labels and captions |
| `border` | `#E2E2DD` | `#2C2E31` | Card outlines |
| `borderStrong` | `#8F938D` | `#6B7075` | Unselected chips and options |
| `primary` | `#0F6E66` | `#3CC4B5` | Actions and focus |
| `primarySoft` | `#DDEFEC` | `#123430` | Secondary button fill |
| `good` | `#17733A` | `#5BD38A` | "Vas bien", income |
| `warn` | `#9A5B00` | `#F2B84B` | Near the limit |
| `bad` | `#B42318` | `#FF8A7E` | Over the limit, errors |

## Brand

- The mark (a D with a flame over a stack of coins) and the wordmark use **fixed brand colors** (`brand`): teal `#0F766E`, deep teal `#0A524C`, flame `#F59E0B`, glow `#FCD34D`. They are separate from the interface accent and do not change with the theme.
- In the wordmark, "Daily" uses `wordmark` (`#0F766E` light, `#3CC4B5` dark) and "Wise" uses the flame.
- The mark appears on the icon, the splash, the intro (3 s, once per cold start, skipped on tap) and the sign-in header.
- The PNGs are generated from the vector mark with `python assets/brand/generate-icons.py`.

## Typography

- **The system font** (Roboto on Android), because it loads instantly and reads well on mid-range phones. No custom fonts are bundled.
- **Hierarchy comes from size and weight**, never from extra colors. Nothing goes below 13.
- **Amounts use `AppText money`**, which switches to tabular figures so digits line up.

| Style | Size / line height | Weight | Use |
|---|---|---|---|
| `wordmark` | 36 / 42 | 800 | "DailyWise" in the intro and sign-in |
| `display` | 40 / 46 | 700 | Today's amount |
| `title` | 22 / 28 | 600 | Screen titles |
| `heading` | 17 / 22 | 600 | Card headings, amounts in rows |
| `body` | 16 / 22 | 400 | Body text |
| `label` | 14 / 18 | 500 | Field and card labels |
| `caption` | 13 / 18 | 400 | Notes and hints |

## Shape and surfaces

- **Flat cards with a thin border.** No shadows: modal sheets are separated by the dimmed background (`scrim`).
- **Radii** 8 / 12 / 16 (`sm` / `md` / `lg`), 28 for sheets. Spacing steps 4 / 8 / 12 / 16 / 24 / 32.
- **Touch areas of at least 48 dp**, and the app's own number pad for amounts.

## Buttons

- **Primary:** filled with the accent.
- **Secondary:** soft accent fill with an accent border.
- **Tertiary (ghost):** accent outline.
- No button is left grey on white. Unselected chips and options carry a `borderStrong` outline (3:1).

## Icons

Material Community Icons in outline; the filled version marks the active state (tabs).

## Exception: the sign-in screen ("Ingresar" / "Crear cuenta")

- Dial ENERGY 2 / MOTION 2.
- A header with the brand gradient (`#0F766E` → `#0A524C`) and a wavy edge, its own illustration (coins, flame, chart) and a sheet that rises over it. The main button uses the same gradient (`Button kind="brand"`, the only place it is used).
- A cascading entrance when the intro ends, and a shake on error.
- Less text: titles of 3 words or fewer, hints of 6, errors of 8.

## README assets

`assets/readme/hero.svg` and `assets/readme/palette.svg` are hand-written SVG and reuse the mark paths from `generate-icons.py` and the tokens above. Update them when the tokens change.
