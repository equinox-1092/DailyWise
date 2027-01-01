# DailyWise: visual direction

The direction comes from the mockups in `docs/nuevo_estilo/` (one folder per screen, light and dark). The sign-in screen, the logo and the brand animations come from `docs/propuesta de mejora/`. The values below come from `src/app/shared/presentation/theme/palette.ts` and `tokens.ts`; if they disagree, the code wins and this file gets updated.

## Character

- **An everyday tool, friendly and trustworthy.** Nothing competes with the "Disponible hoy" (Available today) amount.
- **Dial:** ENERGY 2 / RHYTHM 1 / MOTION 2. A predictable layout, rounded type, and motion that answers what the user did.
- **One figure, one action.** Each screen opens with one large amount (`BigAmount`, `Figure`) and has one primary button. Explanations sit behind a tap.
- **Own motif:** the day ring (`day-ring.tsx`), 60 marks around the figure. The lit ones are what is left, and an amber mark shows where they end. The text in the middle always says the same thing. Inicio uses its upper half (`half`, 45 marks) over the green scene.

## Color

<p align="center">
  <img src="../assets/readme/palette.svg" width="100%" alt="DailyWise color tokens: light and dark interface palettes and the fixed brand colors of the mark">
</p>

- **The user picks the theme** in Perfil → Apariencia: Claro, Oscuro or Sistema (the default).
- **Greys carry a little teal**, so white cards lift off the background and nothing looks like a wireframe.
- **Teal is for actions.** First-time hints are grey (`surfaceAlt`) for that reason: they are help, not a button. Amber (`accent`) belongs to the streak and to the mark on the day ring, and nothing else.
- **Status colors** (`good`, `warn`, `bad`) only communicate status, and always come with an icon or text.
- **AA contrast in both themes**, checked by `theme/__tests__/contrast.test.ts`: 4.5:1 for text and 3:1 for control outlines. Where a mockup value fell short (the dark `borderStrong`), the code uses a lighter one.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F3F6F5` | `#0F1413` | Screen background |
| `surface` | `#FFFFFF` | `#19201F` | Cards and sheets |
| `sheet` | `#FFFFFF` | `#1F2827` | Sheets that rise from the bottom |
| `surfaceAlt` | `#E9EFED` | `#2E3B39` | Secondary buttons, chips, filled areas |
| `track` | `#CBD6D3` | `#34413F` | The unlit part of a ring or bar |
| `text` | `#14201E` | `#ECF2F0` | Body text and amounts |
| `textMuted` | `#55625F` | `#A3B0AD` | Captions and secondary text |
| `border` | `#DBE3E0` | `#2C3735` | Dividers |
| `borderStrong` | `#7A8784` | `#74827F` | Outlines of controls |
| `primary` | `#0F766E` | `#5DBDB2` | Actions and focus |
| `primarySoft` | `#D9F2EE` | `#00504A` | Highlighted cards, icon tiles |
| `accent` | `#F59E0B` | `#FFB95F` | Streak flame and the ring mark |
| `onAccent` | `#472A00` | `#472A00` | Checks on an amber day of the week |
| `accentSoft` | `#FFEEDE` | `#472A00` | Streak tiles and pills |
| `good` | `#137333` | `#81C995` | Within the limit, income, "Guardado" |
| `warn` | `#8F4E00` | `#E6CC5C` | Near the limit, due soon |
| `bad` | `#B3261E` | `#F28B82` | Over the limit, errors, deleting |
| `scene` | `#0A524C` | `#07332F` | Green scene of the start, lock and scan screens and of a credit card. Its text uses `onScene` and `sceneMuted` |

Each soft fill (`primarySoft`, `accentSoft`, `goodSoft`, `warnSoft`, `badSoft`) has its own text color (`on…Soft`).

## Brand

- The mark is a D with a flame inside. On a tile it uses **fixed brand colors** (`brand`): teal `#0F766E`, deep teal `#0A524C`, flame `#F59E0B`. Without a tile the D uses `primary`, because the brand teal is too dark on the dark background.
- The mark appears on the icon, the notification icon, the splash, the intro (2.5 s, every time the app opens, skipped on tap), the sign-in welcome, the loading animation, the headers and the welcome screen.
- **The raised logo** (`brand-badge.tsx`) is used by the splash, the intro, the loading animation and the welcome screen. It is a still plate (`badge.webp`) with only the flame area animated on top, from two WebP frame sheets: `badge-flame-ignite.webp` (32 frames, the flame lights) and `badge-flame-loop.webp` (78 frames, the flame sways). The frames come from video, but the app has no video player. The alpha works on both themes, and reduced motion shows one still frame.
- Everything else in the brand stays in vectors: icons and headers.
- Four small 3D illustrations (`empty-*.webp`) replace the icon when Metas, Deudas, Tarjetas or Movimientos have nothing yet; a search or filter without results keeps its icon.
- **Celebrations** (`celebration.tsx`) are frame sheets too, played once and left on the last frame: `goal-reached.webp` (56 frames, coins stack up and a flag rises) and `streak-flame.webp` (48 frames, the flame flares and settles). Reduced motion shows only the last frame. Like every frame sheet, neither side passes 2048 px.
- **Spinning coins** (`GoalReachedCoins`): after the coins land, the stack makes one turn and then follows a sideways drag, with inertia. `goal-spin.webp` holds the same stack at 60 angles; its frame 0 matches the last frame of `goal-reached.webp`.
- **Medal of the month** (`medal.tsx`): fixed gold with a ribbon in the brand teal (`medal` in `tokens.ts`), drawn in vectors. It follows the rule that closes the month (`monthOutcome`), so it locks again if savings drop below the goal. On Mondays the week card shows the week that just ended, because a day only counts once it is over.
- **Robot** (`robot.tsx`): shows with its body how the money is going, on Home and in "¿Me alcanza?". The text next to it always says the same thing. Each pose has its own cropped sheet (`robot-celebrate`, `-despair`, `-sad`, `-asleep`, `-wave`), and only the visible one is loaded: 60 frames per second for fast poses, 30 for slow ones. Poses that swing back and forth store half the loop. `robot-look.webp` has 75 head angles with a blank screen; two neighbouring angles are blended, and the eyes are views drawn on top. `robot-look-large.webp` is the same at twice the detail, without legs or vertical looks, for sign in and sign up. A `-2` file holds the frames that do not fit in the first sheet. Draw the robot at no more than about 1.3 times the pixels of its sheet, or it looks pixelated. No sheet side may pass 2048 px: Android halves larger images and they look blurry. Each pose plays four loops and stops. The rules for Home live in `robot-mood.ts`: urgent things first, good news last.
- **Launcher icon** (`modules/app-icon`, Android only): it ages when the app is not opened. Dust and a cobweb after 3 days, cracks after 7, broken in half after 14. Opening the app restores it. Android can only switch between `activity-alias` entries, and it closes any task started from an entry that gets disabled, so aged entries go through `WakeActivity`.
- The icon PNGs are generated from the vector mark with `python assets/brand/generate-icons.py`. `splash-icon.png` is the unlit raised logo, so the splash and the first intro frame match.

## Typography

- **Poppins**, bundled in four weights (400, 500, 600, 700), because the mockups use it and its round shapes set the friendly tone. On Android each weight is its own family, so styles set `fontFamily`, never `fontWeight`.
- **Text size** is Normal or Grande (×1.18) in Apariencia, on top of the phone's own setting.
- **Letter spacing depends on size**: it closes on large text (-1.4 in `display`) and opens slightly on `caption` (+0.1). It scales with the text size setting.
- **Amounts use `AppText money`** (tabular figures), so digits line up.

| Style | Size / line height | Weight | Use |
|---|---|---|---|
| `wordmark` | 36 / 46 | 700 | "DailyWise" in the intro and on the start screen |
| `display` | 40 / 46 | 700 | Base of the big amounts (`BigAmount` shrinks to fit one line) |
| `hero` | 32 / 39 | 700 | Start screen headline |
| `headline` | 28 / 35 | 700 | The question or message of a screen |
| `title` | 20 / 27 | 600 | Screen and sheet titles |
| `heading` | 16 / 24 | 600 | Card headings, amounts in rows, buttons |
| `body` | 16 / 24 | 400 | Body text |
| `row` | 16 / 24 | 500 | Row titles |
| `label` | 14 / 20 | 600 | Field labels, group titles |
| `note` | 14 / 20 | 400 | Row details |
| `caption` | 13 / 18 | 500 | Hints |

## Shape and surfaces

- **Depth is a soft two-layer shadow in light and a thin border in dark.** Never both.
- **Content runs under the floating bar** and dissolves into the background, there and under the header once scrolled (`ScrollEdge`). Sections reserve the space with `useTabBarSpace`.
- **Radii** 8 / 12 / 16 / 20 / 24 (`sm` / `md` / `control` / `lg` / `xl`), 28 for sheets, 32 for the sheet over the green scene (`hero`); pills only for status, the streak and the active tab. Spacing steps 4 / 8 / 12 / 16 / 20 / 24 / 32.
- **Touch areas of at least 48 dp.**
- **Numbers use the app's own pad**, never the phone's: amounts, percentages, counts and typed dates. `NumberField` looks like a field and opens it in a sheet; on a full screen, `KeypadPanel` can be hidden and `TypedAmount` brings it back. It hides by itself when the phone's keyboard appears, which is only for text.
- **Details are rows, not boxes**: `MovementDetails` always shows what has a default (payment, date, necessity) and keeps the optional fields behind "Agregar detalles", open from the start when one has data. A value opens a sheet; what is typed uses `TextRow`, Android's filled field inside a row: on focus the name moves up and the row takes a fill and a full-width accent line. The whole receipt row responds: it opens a sheet with "Tomar foto" and "Elegir de la galería", or the photo.
- **Expense or income is a pair of tabs** (`TypeSwitch`): two names and a line that slides under the chosen one. Boxed segments are for settings.
- The tab bar floats: 64 dp high, 12 dp from the sides and bottom, with a `primarySoft` pill behind the active tab (`tabActive`). Tabs show only their icon; the active one also shows its name to the right, inside the pill. The active tab takes the width of its name and the other four share the rest (`tab-slots.ts`), at least 48 dp each on a 360 dp phone. The name does not grow with the system font size. TalkBack reads every name. It only shows on the five sections.
- **The "+" button** floats over Movimientos and, as a circle, over Categorías. Inicio already has "Registrar", and the other sections have their own action.
- **Inicio opens with a green scene** (`home-scene.tsx`): who you are, the figure of the day in its half ring, and the balance. The three most used actions overlap its edge. Once the figure scrolls away, a compact bar drops from the top with the same figure and "Registrar".
- **Amounts in Inicio can be hidden** with the eye next to the figure. Every amount becomes the same four dots, so its size gives nothing away, and TalkBack says "Monto oculto". It is remembered on the phone.
- **Profile photo** (`profile-photo.tsx`): a circle in Inicio and Perfil that opens "Tu foto". Without a photo, Inicio shows the logo and Perfil the initial.
- **Dates are picked on a wheel** (`date-wheel.tsx`): day, month and year, with the usual answers as chips, or typed. A screen reader moves it one step at a time.
- Settings are grouped rows (`ListGroup` / `ListRow`) that show their current value. Inside one group the icons share a column: a row that warns or deletes colors its icon (`iconColor`), and `tone` tiles are for groups where every row has one.
- **Necessity** on a movement is an icon with its own shape (check, minus, alert), not a colored dot.

## Buttons

- `primary` (solid teal), `secondary` and `neutral` (grey), `ghost` (text only), `danger`, `dangerSoft` and `dangerGhost`. One primary per screen, in the footer when it saves.
- `soft` (`primarySoft`) is for an action inside a row, such as "Pagar".
- `scene` and `sceneGhost` are for the green scene, where the button is light in both themes.
- **Switches and one-tap choices apply at once** (Idioma, Apariencia, Recordatorios, Seguridad), with no save button. Forms with typed values do have one.
- **Any form that saves uses `SaveButton`**: the icon turns into a spinner, then the button turns green while the check draws itself and the phone vibrates. If validation fails it shakes. The data is already stored when the check appears; only leaving the screen waits (600 ms). Taps after the first one are ignored.

## Motion

Values live in `motion` (`tokens.ts`). Interface motion stays under 300 ms with one ease-out curve; exits are faster than entrances. What the finger moves uses `spring`: it keeps its speed when released or redirected, and only bounces when it was thrown. Only transform and opacity move.

| Where | What moves | Why |
|---|---|---|
| Buttons, cards, chips | Scale to 0.97 while pressed | The touch was heard |
| `SaveButton` | Spinner, green fill, drawn check | Confirms the save |
| Notice card (`ToastHost`) | Drops from the top (240 ms), leaves upward (160 ms) on its own after 5 s or when flicked up, at the speed of the finger. The bottom bar shrinks with the time left; touching the card pauses it | Confirms an action, gives time to undo |
| Sheets | Rise from the bottom, follow the finger and can be caught midway. A short flick closes them (`project`); the backdrop clears along with the drag | Shows where they leave to |
| Segmented control, switches | The thumb slides | Shows the change |
| Swipe actions | The phone ticks when the action locks open | You feel it is ready |
| Bars, rings, charts | Fill once (500 ms) | Draws a figure |
| Tab bar | Starts on tap, before the section loads: the pill slides and stretches to the new name, the icon hops 9 dp and fills, the other icons make room, and the old name leaves first (160 ms) | Shows the change |
| Compact bar in Inicio | Drops from the top when the figure scrolls out of view, leaves faster | The figure stays at hand |
| Tab bar and "+" | Slide down when another screen opens, back up on return | Inner screens have no bar |
| Tab sections | The old one fades out, the new one fades in with a 24 dp slide from its tab's side (240 ms) | Softens the change, shows direction |
| Setup and tutorial steps | The new step slides over the old one; header and footer stay still | Forward or back, never an empty screen |
| Movement rows | Swipe left to delete, right to repeat today, both with undo | Shortcut; editing also does both |
| Intro | The logo grows and its flame lights, the brand green spreads from it as a circle, the name appears, and a circle opens onto the app. With reduced motion, a still logo that fades | Presents the brand while data loads, and links it to the first screen |
| Welcome (`EntradaAnimada`) | Only after signing in or creating an account (1.7 s, skipped on tap): the D and its flame assemble on the brand green, then the camera goes through the opening of the D into the next screen. With reduced motion, a still logo that fades | Marks the way into the account and covers the screen change |
| `Skeleton` | Gray blocks shaped like the cards about to arrive, still at first, with one soft opacity pulse after 1 s; no pulse with reduced motion | The screen is loading and nothing will jump; hidden for the first 120 ms so short waits do not flash |
| `LoadingOverlay` | The logo stays still and its flame sways, in a loop; on the brand green while signing in, so the welcome follows without a color change | Something that blocks the screen is taking a while; hidden for the first 300 ms |
| Start and lock screens | The flame inside the ring of marks sways, and the marks light one by one (900 ms) | Presents the idea: one figure a day |
| Day ring | Fills when it mounts (900 ms), then follows the figure | Draws how much is left |
| Date wheel | Follows the finger with inertia and ticks on each value | You feel each step |
| Scan | A light crosses the photo while it is read; then each value lands in its row (110 ms apart) and its place is marked on the photo | Shows what was found and where |
| Streak flame | Flares once in the streak notice and on opening Rachas | The streak went up |
| Rachas | One thing after another (`streakIntro`): the days of the week are marked, the number rolls up from the day before, and then the medal. With reduced motion, all still | Shows what added up |
| Medal of the month (`medal.tsx`) | The first time it is seen open: the grey face turns to gold, sparks fly, a light crosses it and the phone vibrates. After that it is simply gold | The savings goal of the month was met |
| Metas: choosing another goal | Its name and figures rise 12 dp from the list (240 ms), the ring moves to its progress and the screen goes back to the top | The tapped goal is now the main one |
| Goal reached | Coins stack up and a flag rises, in a sheet with undo | A goal got to its amount |

- The number pad has no motion: it is used many times a day.
- **Reduced motion** (the phone's setting or "Reducir animaciones") replaces movement with short fades.

## Icons

Material Community Icons in outline. The filled version marks what is active or already has a value: the current tab, the chosen category (`CategoryDiscs`) and the rows of a movement (`RowMark`, a circle that turns teal).

## Language

Spanish is the source text and the key: `t('Guardar')`. English lives in `shared/i18n/en.ts`, and a test fails if a text is missing, unused or loses a variable. No em dashes, middle dots or exclamation marks in interface text; parts of a line are joined with commas. The device is always "teléfono".

## README assets

`assets/readme/hero.svg` and `assets/readme/palette.svg` are hand-written SVG and reuse the mark paths from `generate-icons.py` and the tokens above. Update them when the tokens change.
