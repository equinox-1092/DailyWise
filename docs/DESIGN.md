# DailyWise: visual direction

The direction comes from the mockups in `docs/nuevo_estilo/` (one folder per screen, light and dark). The sign-in screen, the logo and the brand animations come from `docs/propuesta de mejora/`. The values below come from `src/app/shared/presentation/theme/palette.ts` and `tokens.ts`; if they disagree, the code wins and this file gets updated.

## Character

- **An everyday tool, friendly and trustworthy.** Nothing competes with the "Disponible hoy" (Available today) amount.
- **Dial:** ENERGY 2 / RHYTHM 1 / MOTION 2. A predictable layout, rounded type, and motion that answers what the user did.
- **Own motif:** the amount in soles leads every screen, and the streak flame is the only warm accent.

## Color

<p align="center">
  <img src="../assets/readme/palette.svg" width="100%" alt="DailyWise color tokens: light and dark interface palettes and the fixed brand colors of the mark">
</p>

- **The user picks the theme** in Ajustes → Apariencia: Claro, Oscuro or Sistema (the default).
- **Greys carry a little teal**, so white cards lift off the background and nothing looks like a wireframe.
- **Teal is for actions.** First-time hints are grey (`surfaceAlt`) for that reason: they are help, not a button. Amber (`accent`) belongs to streaks and nothing else.
- **Status colors** (`good`, `warn`, `bad`) only communicate status, and always come with an icon or text.
- **AA contrast in both themes**, checked by `theme/__tests__/contrast.test.ts`: 4.5:1 for text and 3:1 for control outlines. Where a mockup value fell short (the dark `borderStrong`), the code uses a lighter one.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F3F6F5` | `#0F1413` | Screen background |
| `surface` | `#FFFFFF` | `#19201F` | Cards and sheets |
| `sheet` | `#FFFFFF` | `#1F2827` | Sign-in form sheet |
| `surfaceAlt` | `#E9EFED` | `#263130` | Tracks, filled fields |
| `text` | `#14201E` | `#ECF2F0` | Body text and amounts |
| `textMuted` | `#55625F` | `#A3B0AD` | Captions and secondary text |
| `border` | `#DBE3E0` | `#2C3735` | Dividers |
| `borderStrong` | `#7A8784` | `#74827F` | Outlines of controls |
| `primary` | `#0F766E` | `#5DBDB2` | Actions and focus |
| `primarySoft` | `#D9F2EE` | `#00504A` | Highlighted cards, icon tiles |
| `accent` | `#F59E0B` | `#FFB95F` | Streak flame, the one warm accent |
| `accentSoft` | `#FFEEDE` | `#472A00` | Streak tiles and pills |
| `good` | `#137333` | `#81C995` | Within the limit, income, "Guardado" |
| `warn` | `#B06000` | `#FFB95F` | Near the limit, due soon |
| `bad` | `#B3261E` | `#FFB4AB` | Over the limit, errors, deleting |

Each soft fill (`primarySoft`, `accentSoft`, `goodSoft`, `warnSoft`, `badSoft`) has its own text color (`on…Soft`).

## Brand

- The mark is a D with a flame inside. On a tile it uses **fixed brand colors** (`brand`): teal `#0F766E`, deep teal `#0A524C`, flame `#F59E0B`. Without a tile the D uses `primary`, because the brand teal is too dark on the dark background.
- The mark appears on the icon, the notification icon, the splash, the intro (3 s, once per cold start, skipped on tap), the loading animation, the headers and the welcome screen.
- **The raised logo** (`brand-badge.tsx`) is used by the splash, the intro, the loading animation and the welcome screen. It is a still plate (`badge.webp`) with only the flame area animated on top, from two WebP frame sheets: `badge-flame-ignite.webp` (32 frames, the flame lights) and `badge-flame-loop.webp` (78 frames, the flame sways). The frames come from video, but the app has no video player. The alpha works on both themes, and reduced motion shows one still frame.
- Everything else in the brand stays in vectors: icons and headers.
- The 3D illustration (`savings-illustration.webp`) is only for sign-in and the first tutorial page. Four smaller ones in the same style (`empty-*.webp`) replace the icon when Metas, Deudas, Tarjetas or Movimientos have nothing yet; a search or filter without results keeps its icon.
- **Celebrations** (`celebration.tsx`) are frame sheets too, played once and left on the last frame: `goal-reached.webp` (56 frames, coins stack up and a flag rises) and `streak-flame.webp` (48 frames, the flame flares and settles). Reduced motion shows only the last frame. Like every frame sheet, neither side passes 2048 px.
- **Spinning coins** (`GoalReachedCoins`): after the coins land, the stack makes one turn and then follows a sideways drag, with inertia. `goal-spin.webp` holds the same stack at 60 angles; its frame 0 matches the last frame of `goal-reached.webp`.
- **Robot** (`robot.tsx`): shows with its body how the money is going, on Home and in "¿Me alcanza?". The text next to it always says the same thing. Each pose has its own cropped sheet (`robot-celebrate`, `-despair`, `-sad`, `-asleep`, `-wave`), and only the visible one is loaded: 60 frames per second for fast poses, 30 for slow ones. Poses that swing back and forth store half the loop. `robot-look.webp` has 75 head angles with a blank screen; two neighbouring angles are blended, and the eyes are views drawn on top. No sheet side may pass 2048 px: Android halves larger images and they look blurry. Each pose plays four loops and stops. The rules for Home live in `robot-mood.ts`: urgent things first, good news last.
- **Launcher icon** (`modules/app-icon`, Android only): it ages when the app is not opened. Dust and a cobweb after 3 days, cracks after 7, broken in half after 14. Opening the app restores it. Android can only switch between `activity-alias` entries, and it closes any task started from an entry that gets disabled, so aged entries go through `WakeActivity`.
- The icon PNGs are generated from the vector mark with `python assets/brand/generate-icons.py`. `splash-icon.png` is the unlit raised logo, so the splash and the first intro frame match.

## Typography

- **Poppins**, bundled in four weights (400, 500, 600, 700), because the mockups use it and its round shapes set the friendly tone. On Android each weight is its own family, so styles set `fontFamily`, never `fontWeight`.
- **Text size** is Normal or Grande (×1.18) in Apariencia, on top of the phone's own setting.
- **Letter spacing depends on size**: it closes on large text (-1.4 in `display`) and opens slightly on `caption` (+0.1). It scales with the text size setting.
- **Amounts use `AppText money`** (tabular figures), so digits line up.

| Style | Size / line height | Weight | Use |
|---|---|---|---|
| `wordmark` | 36 / 46 | 700 | "DailyWise" in the intro and sign-in |
| `display` | 42 / 50 | 700 | Today's amount |
| `hero` | 30 / 37 | 700 | Sign-in headline |
| `headline` | 24 / 31 | 600 | One main figure or question per screen |
| `title` | 20 / 27 | 600 | Screen and sheet titles |
| `heading` | 16 / 22 | 600 | Card headings, amounts in rows |
| `body` | 15 / 22 | 400 | Body text |
| `label` | 14 / 20 | 600 | Buttons and field labels |
| `caption` | 12 / 17 | 500 | Notes and hints |

## Shape and surfaces

- **Depth is a soft two-layer shadow in light and a thin border in dark.** Never both.
- **Content runs under the floating bar** and dissolves into the background, there and under the header once scrolled (`ScrollEdge`). Sections reserve the space with `useTabBarSpace`.
- **Radii** 8 / 12 / 16 (`sm` / `md` / `lg`), 24 for sheets, 32 for the sign-in sheet; pills only for status, the streak and the active tab. Spacing steps 4 / 8 / 12 / 16 / 20 / 24 / 32.
- **Touch areas of at least 48 dp**, and the app's own number pad for amounts.
- The tab bar floats: 64 dp high, 12 dp from the sides and bottom, with a `primarySoft` pill behind the active tab (`tabActive`). Tabs show only their icon; the active one also shows its name below. All five have the same width and never move, so targets stay in place. TalkBack reads every name. It only shows on the five sections.
- **The "+" button** floats over Movimientos, Metas, Resumen and Perfil. Not on Inicio, which already has "Registrar gasto": there it would repeat the button and cover amounts.
- Settings are grouped rows (`ListGroup` / `ListRow`) that show their current value. Inside one group the icons share a column: a row that warns or deletes colors its icon (`iconColor`), and `tone` tiles are for groups where every row has one.
- **Necessity** on a movement is an icon with its own shape (check, minus, alert), not a colored dot.

## Buttons

- `brand` (teal gradient, the same in both themes) is only for the sign-in button.
- `primary` (solid teal), `secondary` (soft teal), `neutral`, `ghost`, `danger` and `dangerSoft`. One primary per screen, in the footer when it saves.
- **Switches and one-tap choices apply at once** (Idioma, Apariencia, Recordatorios, Seguridad), with no save button. Forms with typed values do have one.
- **Any form that saves uses `SaveButton`**: the icon turns into a spinner, then the button turns green while the check draws itself and the phone vibrates. If validation fails it shakes. The data is already stored when the check appears; only leaving the screen waits (600 ms). Taps after the first one are ignored.

## Motion

Values live in `motion` (`tokens.ts`). Interface motion stays under 300 ms with one ease-out curve; exits are faster than entrances. What the finger moves uses `spring`: it keeps its speed when released or redirected, and only bounces when it was thrown. Only transform and opacity move, except the sign-in sheet, which changes its margin.

| Where | What moves | Why |
|---|---|---|
| Buttons, cards, chips | Scale to 0.97 while pressed | The touch was heard |
| `SaveButton` | Spinner, green fill, drawn check | Confirms the save |
| Notice card (`ToastHost`) | Drops from the top (240 ms), leaves upward (160 ms) on its own after 5 s or when flicked up, at the speed of the finger. The bottom bar shrinks with the time left; touching the card pauses it | Confirms an action, gives time to undo |
| Sheets | Rise from the bottom, follow the finger and can be caught midway. A short flick closes them (`project`); the backdrop clears along with the drag | Shows where they leave to |
| Segmented control, switches | The thumb slides | Shows the change |
| Swipe actions | The phone ticks when the action locks open | You feel it is ready |
| Bars, rings, charts | Fill once (500 ms) | Draws a figure |
| Tab bar | Starts on tap, before the section loads: the pill slides and stretches to the new name (300 ms spring), the icon rises and fills, and the old name leaves first (160 ms) | Shows the change |
| Tab bar and "+" | Slide down when another screen opens, back up on return | Inner screens have no bar |
| Tab sections | The old one fades out, the new one fades in with a 24 dp slide from its tab's side (240 ms) | Softens the change, shows direction |
| Setup and tutorial steps | The new step slides over the old one; header and footer stay still | Forward or back, never an empty screen |
| Movement rows | Swipe left to delete, right to repeat today, both with undo | Shortcut; editing also does both |
| Intro | The unlit logo grows, the flame lights, the mark slides left and the name appears | Presents the brand while data loads |
| `Skeleton` | Gray blocks shaped like the cards about to arrive, still at first, with one soft opacity pulse after 1 s; no pulse with reduced motion | The screen is loading and nothing will jump; hidden for the first 120 ms so short waits do not flash |
| `LoadingOverlay` | The logo stays still and its flame sways, in a loop | Something that blocks the screen is taking a while; hidden for the first 300 ms |
| Welcome screen | The raised logo lights its flame once | The account was created |
| Sign-in sheet | Slides up over the header while the keyboard is open (240 ms); the headline and illustration fade | Leaves room for the form |
| Streak flame | Flares once in the streak notice and on opening Rachas | The streak went up |
| Goal reached | Coins stack up and a flag rises, in a sheet with undo | A goal got to its amount |

- The number pad has no motion: it is used many times a day.
- **Reduced motion** (the phone's setting or "Reducir animaciones") replaces movement with short fades.

## Icons

Material Community Icons in outline; the filled version marks the active tab.

## Language

Spanish is the source text and the key: `t('Guardar')`. English lives in `shared/i18n/en.ts`, and a test fails if a text is missing, unused or loses a variable. No em dashes, middle dots or exclamation marks in interface text; parts of a line are joined with commas. The device is always "teléfono".

## README assets

`assets/readme/hero.svg` and `assets/readme/palette.svg` are hand-written SVG and reuse the mark paths from `generate-icons.py` and the tokens above. Update them when the tokens change.
