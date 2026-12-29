# Design system: Starlit Vale

A painted storybook night: a camp on a hill above a sleeping valley, a deep blue sky full of stars, and one small warm fire where the secrets are told.

Starlit Vale is the app's design system (chosen by the owner on 16 November 2026, made the real one in Phase 0 on 22 November 2026). Every page gets its tokens, classes, motion and fonts with no wrapper class. The screens are the landing (`/`) and the room (`/room/$code`), which carries the lobby and the whole game, both on the 3D Star Table. The Starlit reference prototype was deleted in #96, once every screen it showed was built for real.

## Where it lives

| What                                                                              | Where                                                      |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Styles entry: Tailwind, then the four files below, then `@theme`                  | `src/styles/app.css`                                       |
| Tokens, on `:root` (primitive, semantic, component)                               | `src/styles/tokens.css`                                    |
| Fonts (Fontsource imports and the two font variables)                             | `src/styles/fonts.css`                                     |
| Component classes (`sl-*`, in the `components` cascade layer)                     | `src/styles/components.css`                                |
| Motion classes and keyframes                                                      | `src/styles/motion.css`                                    |
| Primitives: icons, switch, sound toggle, title mark, the app shell                | `src/components/ui`                                        |
| Large drawings: the night sky, star fields, clouds, constellations (browser only) | `src/components/art`                                       |
| The Star Table scene, three.js (loaded on demand, browser only)                   | `src/components/three`                                     |
| The shared stage that hosts the scene, and its store                              | `src/components/stage`                                     |
| Screens                                                                           | `src/components/landing`, `room`, `lobby`, `role`, `table` |
| Sound                                                                             | `src/client/sound`                                         |

Components use the Tailwind utilities generated from the semantic tokens (`bg-canvas`, `text-ink`, `border-line`, `font-display`) or `var(--token)`. No raw colour values in components.

## Rendering

The Worker sends a light page, and the large drawings render in the browser only:

- **The night sky** (`NightSky`, about 430 SVG circles) sits inside `ClientOnly` in `AppShell`. It is a fixed backdrop and reserves no space.
- **The stage and three.js.** `Stage` renders nothing until a screen claims it, and the scene is mounted in a ref callback after an `import.meta.env.SSR` guard, through a dynamic `import()` of `three/engine`. three.js is never in the Worker bundle (`rg -l WebGLRenderer dist/server` prints nothing). The landing band's size is in the server's HTML, so the form does not move when the scene appears.
- **The room route** (`/room/$code`) has `ssr: false`: the Worker sends only the shell, and the room screen (and its malformed-code check in `beforeLoad`) runs in the browser.

Why: server-rendering the drawings cost about 37 ms of Worker CPU per page against the free plan's 10 ms limit. See "Measured CPU time on the live Worker" in `docs/architecture.md`. The page the Worker sends is still readable without scripts: the title, the lead and the form on the canvas colour.

## Screens

| Screen  | URL           | What it shows                                                                                                                                                                   |
| ------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing | `/`           | Title, the 3D Star Table hero, name, create a room, join with a 4-letter code, and the fan-made note whose About link opens a sheet.                                            |
| Room    | `/room/$code` | The join form, then the lobby, the role reveal, the table (team, vote, quest, Lady of the Lake, assassination) and game over. The screen comes from the room view, not the URL. |

Screenshots at 390px and 1440px are written by `pnpm build && pnpm screenshots` (software WebGL in headless Chromium) to `docs/design/screenshots/app/` (landing, room and lobby) and `docs/design/screenshots/game/` (the game screens). They are not committed.

## Mood

Calm, wide and quiet. Most of every screen is open sky in deep blue. The only warm things are the campfire and whatever the player can act on, so amber always means "this is yours to press" or "this star is lit". Shapes are soft and round. The game's structure is drawn as constellations: seats are stars joined by fine dotted lines, the team is a brighter constellation inside the ring, and the five quests are five moons on a line.

Open air: no wood, no parchment, no pixels, no square frames.

## Palette

Blue dominant. All values live in `src/styles/tokens.css` on `:root`.

### Primitives

| Token                                     | Value                                                                 | What it is                                    |
| ----------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------- |
| `--starlit-night-950 / 900 / 700 / 600`   | `#060a1c` `#0a1030` `#14215a` `#1b2d6e`                               | The sky, zenith to horizon                    |
| `--starlit-indigo-900 / 800 / 700 / 600`  | `#070b22` `#19235a` `#222e70` `#33418c`                               | Wells, panels, raised panels, hairlines       |
| `--starlit-indigo-400 / 300`              | `#7f8fdc` `#b4bce0`                                                   | Control borders, muted text                   |
| `--starlit-cream-50 / 100`                | `#fffaf0` `#f7f0dc`                                                   | Starlight: focus ring, text                   |
| `--starlit-ice-200`                       | `#bcd0ff`                                                             | Blue stars                                    |
| `--starlit-amber-300 / 400 / 500 / 950`   | `#ffd27f` `#f7b955` `#f2933a` `#2b1703`                               | Campfire: hover, action, flame, text on amber |
| `--starlit-gold-300`                      | `#ffe08a`                                                             | Warnings                                      |
| `--starlit-pink-300 / 400 / 600`          | `#f4a9c8` `#e58bb4` `#a8628f`                                         | Cloud edges and the secondary colour          |
| `--starlit-teal-300`                      | `#6fdcec`                                                             | Good                                          |
| `--starlit-coral-400`                     | `#ff8a80`                                                             | Evil, Fail, Reject                            |
| `--starlit-green-400`                     | `#86dd8f`                                                             | Success, Approve, Ready                       |
| `--starlit-vale-400` to `-950`            | `#344e9c` `#2c4592` `#233a80` `#1a2d68` `#13224f` `#0e2440` `#081a2c` | Hills, far to near                            |
| `--starlit-grass-700 / 500 / 300`         | `#1c4648` `#3d6b47` `#8aa04e`                                         | Grass in the firelight, three flat steps      |
| `--starlit-river-400`                     | `#3d5fb0`                                                             | The river in the valley                       |
| `--starlit-cloud-700 / 600 / 500 / 400`   | `#1f2b66` `#2a3877` `#3b4c93` `#5265b4`                               | Cloud bodies, dark to light                   |
| `--starlit-ink-950`                       | `#050816`                                                             | Outlines on foreground art                    |
| `--starlit-canvas-200 / 400`, `-rose-500` | `#d8d0ea` `#8f8cc0` `#c0709b`                                         | The tent: cloth, shade, stripes               |
| `--starlit-plum-800 / 600`                | `#2a1f3f` `#4a3a63`                                                   | Logs, tree trunk                              |
| `--starlit-stone-500 / 700`, `-steel-200` | `#4a5590` `#2f3a72` `#cfd8f2`                                         | Stones, the sword                             |

### Semantic tokens (the shared contract)

| Token                   | Points at              | Value                                                           |
| ----------------------- | ---------------------- | --------------------------------------------------------------- |
| `--canvas`              | `--starlit-night-900`  | `#0a1030`                                                       |
| `--surface`             | `--starlit-indigo-800` | `#19235a`                                                       |
| `--well`                | `--starlit-indigo-900` | `#070b22`                                                       |
| `--ink`                 | `--starlit-cream-100`  | `#f7f0dc`                                                       |
| `--ink-muted`           | `--starlit-indigo-300` | `#b4bce0`                                                       |
| `--line`                | `--starlit-indigo-600` | `#33418c` (hairlines and dividers only)                         |
| `--line-strong`         | `--starlit-indigo-400` | `#7f8fdc` (control borders)                                     |
| `--focus`               | `--starlit-cream-50`   | `#fffaf0`                                                       |
| `--accent`              | `--starlit-amber-400`  | `#f7b955`                                                       |
| `--accent-strong`       | `--starlit-amber-300`  | `#ffd27f`                                                       |
| `--on-accent`           | `--starlit-amber-950`  | `#2b1703`                                                       |
| `--accent-cool`         | `--starlit-pink-300`   | `#f4a9c8`                                                       |
| `--good`                | `--starlit-teal-300`   | `#6fdcec`                                                       |
| `--evil`                | `--starlit-coral-400`  | `#ff8a80`                                                       |
| `--success`             | `--starlit-green-400`  | `#86dd8f`                                                       |
| `--fail`                | `--starlit-coral-400`  | `#ff8a80`                                                       |
| `--warning`             | `--starlit-gold-300`   | `#ffe08a`                                                       |
| `--display-font`        | Fraunces               | `var(--font-fraunces), ui-serif, Georgia, serif`                |
| `--body-font`           | Nunito Sans            | `var(--font-nunito-sans), ui-sans-serif, system-ui, sans-serif` |
| `--corner-sm / md / lg` |                        | `10px` `16px` `24px`                                            |

`--accent-cool` is the pink of the cloud edges. Here the "cool counterpart" to the fire is a soft pink, not a blue, because blue is already the whole page. It is used for eyebrows, the "You" marker and the Lady of the Lake tag.

### Component tokens

Defined after the semantic layer and built only from it or from primitives: `--panel-bg` (the surface at 92% opacity), `--panel-border`, `--panel-highlight`, `--panel-shadow`, `--scrim` (the night at 72%, behind a sheet), `--scrim-light` (the night at 45%, behind the game menu below 1024px), `--surface-raised`, `--glow-fire`, `--glow-star`, `--button-height` (52px), `--button-radius`, `--input-height` (54px), `--seat-size`, `--moon-size`, `--skycard-height`, `--ease-out`, `--ease-in`, `--ease-spring`, `--ease-travel`, `--dur-control` (250ms), `--dur-part` (560ms), `--dur-close` (280ms), and one `--art-*` token for every colour used in the illustrations. Seat, moon and card sizes are overridden once at 1024px.

### Contrast

Measured with `node scripts/contrast.mjs`. "Worst case" rows are for the two see-through surfaces: the colour is the panel blended over the brightest thing that can be behind it (a cream star).

| Pair                                           | Foreground | Background | Ratio   | Result                    |
| ---------------------------------------------- | ---------- | ---------- | ------- | ------------------------- |
| ink on canvas                                  | `#f7f0dc`  | `#0a1030`  | 16.33:1 | AAA                       |
| ink on surface (panel)                         | `#f7f0dc`  | `#19235a`  | 12.91:1 | AAA                       |
| ink on panel, worst case over a star           | `#f7f0dc`  | `#2b3364`  | 10.48:1 | AAA                       |
| ink on well                                    | `#f7f0dc`  | `#070b22`  | 17.09:1 | AAA                       |
| ink on star chart, worst case                  | `#f7f0dc`  | `#1f2235`  | 13.79:1 | AAA                       |
| ink on surface-raised                          | `#f7f0dc`  | `#222e70`  | 10.90:1 | AAA                       |
| ink on sky at the horizon                      | `#f7f0dc`  | `#1b2d6e`  | 11.20:1 | AAA                       |
| ink on farthest hill (landing, wide)           | `#f7f0dc`  | `#344e9c`  | 6.79:1  | AA                        |
| ink-muted on canvas                            | `#b4bce0`  | `#0a1030`  | 9.92:1  | AAA                       |
| ink-muted on landing ground (fan note, phone)  | `#b4bce0`  | `#081a2c`  | 9.39:1  | AAA                       |
| ink-muted on lit grass (fan note, wide)        | `#b4bce0`  | `#1c4648`  | 5.55:1  | AA                        |
| ink-muted on surface (panel)                   | `#b4bce0`  | `#19235a`  | 7.84:1  | AAA                       |
| ink-muted on panel, worst case                 | `#b4bce0`  | `#2b3364`  | 6.37:1  | AA                        |
| ink-muted on well                              | `#b4bce0`  | `#070b22`  | 10.38:1 | AAA                       |
| ink-muted on star chart, worst case            | `#b4bce0`  | `#1f2235`  | 8.38:1  | AAA                       |
| ink-muted on sky at the horizon                | `#b4bce0`  | `#1b2d6e`  | 6.81:1  | AA                        |
| on-accent on accent (primary button, lit seat) | `#2b1703`  | `#f7b955`  | 9.80:1  | AAA                       |
| on-accent on accent-strong (hover)             | `#2b1703`  | `#ffd27f`  | 12.05:1 | AAA                       |
| on-accent on success (won quest moon)          | `#2b1703`  | `#86dd8f`  | 10.40:1 | AAA                       |
| accent on surface                              | `#f7b955`  | `#19235a`  | 8.41:1  | AAA                       |
| accent on panel, worst case                    | `#f7b955`  | `#2b3364`  | 6.83:1  | AA                        |
| accent on well                                 | `#f7b955`  | `#070b22`  | 11.13:1 | AAA                       |
| accent-cool on canvas (eyebrow)                | `#f4a9c8`  | `#0a1030`  | 10.05:1 | AAA                       |
| accent-cool on sky at the horizon              | `#f4a9c8`  | `#1b2d6e`  | 6.89:1  | AA                        |
| accent-cool on surface                         | `#f4a9c8`  | `#19235a`  | 7.94:1  | AAA                       |
| accent-cool on panel, worst case               | `#f4a9c8`  | `#2b3364`  | 6.45:1  | AA                        |
| accent-cool on well (seat tags)                | `#f4a9c8`  | `#070b22`  | 10.51:1 | AAA                       |
| good on surface                                | `#6fdcec`  | `#19235a`  | 9.18:1  | AAA                       |
| good on panel, worst case                      | `#6fdcec`  | `#2b3364`  | 7.46:1  | AAA                       |
| good on well                                   | `#6fdcec`  | `#070b22`  | 12.15:1 | AAA                       |
| evil / fail on surface                         | `#ff8a80`  | `#19235a`  | 6.44:1  | AA                        |
| evil / fail on panel, worst case               | `#ff8a80`  | `#2b3364`  | 5.23:1  | AA                        |
| evil / fail on well                            | `#ff8a80`  | `#070b22`  | 8.52:1  | AAA                       |
| evil / fail on star chart, worst case          | `#ff8a80`  | `#1f2235`  | 6.87:1  | AA                        |
| success on surface                             | `#86dd8f`  | `#19235a`  | 8.92:1  | AAA                       |
| success on panel, worst case                   | `#86dd8f`  | `#2b3364`  | 7.24:1  | AAA                       |
| success on well                                | `#86dd8f`  | `#070b22`  | 11.81:1 | AAA                       |
| success on canvas (sticky bar)                 | `#86dd8f`  | `#0a1030`  | 11.29:1 | AAA                       |
| warning on surface                             | `#ffe08a`  | `#19235a`  | 11.39:1 | AAA                       |
| warning on panel, worst case                   | `#ffe08a`  | `#2b3364`  | 9.25:1  | AAA                       |
| warning on canvas (sticky bar icon)            | `#ffe08a`  | `#0a1030`  | 14.41:1 | AAA                       |
| ink on Approve button                          | `#f7f0dc`  | `#283d61`  | 9.56:1  | AAA                       |
| ink on Approve button, hover                   | `#f7f0dc`  | `#355368`  | 7.13:1  | AAA                       |
| ink on Reject button                           | `#f7f0dc`  | `#39315f`  | 10.37:1 | AAA                       |
| ink on Reject button, hover                    | `#f7f0dc`  | `#553e64`  | 8.17:1  | AAA                       |
| ink on pressed Ready button                    | `#f7f0dc`  | `#2a4162`  | 9.09:1  | AAA                       |
| UI: line-strong on surface                     | `#7f8fdc`  | `#19235a`  | 4.80:1  | AA                        |
| UI: line-strong on well (inputs, switch)       | `#7f8fdc`  | `#070b22`  | 6.36:1  | AA                        |
| UI: line-strong on canvas                      | `#7f8fdc`  | `#0a1030`  | 6.08:1  | AA                        |
| UI: line-strong on panel, worst case           | `#7f8fdc`  | `#2b3364`  | 3.90:1  | AA large text and UI only |
| UI: success border on surface                  | `#86dd8f`  | `#19235a`  | 8.92:1  | AAA                       |
| UI: fail border on surface                     | `#ff8a80`  | `#19235a`  | 6.44:1  | AA                        |
| UI: switch thumb (ink-muted) on well           | `#b4bce0`  | `#070b22`  | 10.38:1 | AAA                       |
| UI: switch thumb (on-accent) on accent         | `#2b1703`  | `#f7b955`  | 9.80:1  | AAA                       |
| UI: accent ring on well (current moon)         | `#ffd27f`  | `#070b22`  | 13.68:1 | AAA                       |
| UI: focus ring on canvas                       | `#fffaf0`  | `#0a1030`  | 17.87:1 | AAA                       |
| UI: focus ring on surface                      | `#fffaf0`  | `#19235a`  | 14.12:1 | AAA                       |

Every text pair is at least 4.5:1 and every UI pair at least 3:1. `--line` (`#33418c` on the surface, 1.59:1) is deliberately faint: it only draws dashed dividers and panel hairlines, never the edge of a control and never anything that carries meaning.

Colour is never the only signal:

| Meaning            | Shape or icon                                      | Text                                                    |
| ------------------ | -------------------------------------------------- | ------------------------------------------------------- |
| Good / Evil        | Shield / dagger                                    | "Good" / "Evil"                                         |
| Approve / Reject   | Tick in a circle / cross in a diamond              | "Approve" / "Reject"                                    |
| Success / Fail     | Sun / cracked moon                                 | "Success" / "Fail"                                      |
| On the team        | The star gains four rays and a solid fill          | "Chosen" while picking, and the team is listed in words |
| Leader             | A crown above the star                             | "Leader"                                                |
| Quest won / lost   | Filled moon with a tick / ringed moon with a cross | "Success" / "Failed"                                    |
| Rejected team      | A round pip becomes a four-point star              | "Rejected 1 of 5"                                       |
| Ready / not / away | Tick / dashed ring / crescent moon                 | "Ready" / "Not ready" / "Away"                          |
| Switch on / off    | Thumb position and a star in the thumb             | "On" / "Off"                                            |

## Fonts

| Role    | Family      | Weights used                  | Used for                                                                            |
| ------- | ----------- | ----------------------------- | ----------------------------------------------------------------------------------- |
| Display | Fraunces    | 500, 600 (variable)           | Wordmark, headings, the room code, numbers in stars and moons, vote and card labels |
| Body    | Nunito Sans | 400, 600, 700, 800 (variable) | Everything else                                                                     |

Both are under the SIL Open Font License 1.1. They are variable fonts, self-hosted from Fontsource packages (`@fontsource-variable/fraunces`, the `full.css` cut with the weight, optical size, `SOFT` and `WONK` axes; `@fontsource-variable/nunito-sans`, the weight axis). `src/styles/fonts.css` imports them and names them `--font-fraunces` and `--font-nunito-sans` on `:root`. `tokens.css` wires those to `--display-font` and `--body-font`. Fraunces is set with `"SOFT" 100, "WONK" 0`: the fully soft cut, without the leaning "wonky" letters, with optical sizing on. Both families were legible in every screenshot at both widths, so the pairing from the brief was kept.

Sizes: wordmark `clamp(68px, 19vw, 152px)`; room code `clamp(52px, 15vw, 76px)`; page titles 30 to 32px (phone) and 40 to 48px (wide); panel titles 22 to 24px; body 16 to 17px with line height 1.4 to 1.6; buttons 17px. The only text under 16px is short labels at 13px, always at weight 700 or 800: eyebrows, chips, the tags and status under a seat, the captions under a quest moon on a phone, and the On / Off word under a switch.

## Texture and illustration

The landing hero and the game are the 3D Star Table (see "The 3D stage" below). Everything else is flat, cel-shaded vector art: solid fills in two or three steps of one colour, no blur, no photographic texture, and a fine dark outline on foreground objects only. All of it is original work created for this repo (inline SVG and CSS, no image files, no icon package), so it is covered by the repo's licence.

| Piece               | Where                                         | How it is made                                                                                                                                                                                                                                                 |
| ------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sky                 | Every screen (`art/night-sky.tsx`)            | A fixed layer: a CSS gradient from near-black blue to indigo, plus an SVG of 430 stars placed by a seeded generator (`art/seeded.ts`, mulberry32), so the server and the browser draw the same sky. Four star colours, three sizes, a few four-point sparkles. |
| Horizon             | Every screen, along the bottom                | One SVG: three hills in receding blues, wisps of cloud with pink undersides, seeded village lights, and a far-off tent and fire.                                                                                                                               |
| Clouds              | Landing, horizon, role card (`art/cloud.tsx`) | Round lobes drawn in three passes (lighter copies nudged up, pink copies nudged down, the body on top), which leaves a thin light rim on top and a pink rim underneath.                                                                                        |
| Role constellations | Role card (`art/constellation.tsx`)           | Star points and lines per role: the Sage's Hat for Merlin, the Dagger for the Assassin, and a Shield or a Thorn for roles without their own figure yet.                                                                                                        |
| Icons               | Everywhere (`icons.tsx`)                      | 18 icons on a 24px grid with 1.9px round strokes, coloured by `currentColor`.                                                                                                                                                                                  |
| Panels              | Everywhere                                    | CSS only: the surface at 92% opacity, a 1px border, a 1px inner highlight, 24px corners. No backdrop blur.                                                                                                                                                     |
| Quest moons         | Table                                         | CSS discs.                                                                                                                                                                                                                                                     |

Glow is reserved for light sources: the fire, the moon, a lit star, the current quest moon, the primary button (it is firelight) and the role card while it is held open.

## Motion

Motion in the vale has one job: say what just happened, whose turn it is, or that the game is waiting on someone. Decoration lives only in the sky. The motion gallery that showed every moment below was removed once the 3D table was picked; rows marked "Gallery" are not on any screen now, and their cues are kept in `src/client/sound` for the real game. Rows about the flat seat ring (seat stars, lines, the crown pass) and the drawn camp (fire, sparks, pennant) describe screens and CSS that were removed with it; the 3D table acts the same moments out in the scene and on its tags.

### Rules

- Only `transform` (and the single `translate`, `scale` and `rotate` properties), `opacity` and SVG stroke are animated. No layout property moves. CSS keyframes and transitions only; no animation library.
- An element's normal style is its end state. Keyframes describe where it comes from, so anything skipped, at rest or under reduced motion simply shows the end. Things that leave (a "Voted" chip turning over, a card back) are hidden in their normal style.
- Sequences are timed by custom properties set from the components (`--at`, `--turn-at`, `--settle-at`, `--score-at`, `--crown-at`), and the quest result's numbers live in one file (`table/result-timeline.ts`), so sound and motion read the same clock. Cues are scheduled on the audio clock, not with timers. The one exception is the end of the game: its cues fire from the ending script's wall clock as each beat is reached, so nothing about the winner is queued before the strike, and a cue more than 250ms late (a hidden tab) is dropped (ADR 0015).
- Small responses take 150 to 300ms, reveals 400 to 700ms, a sequence under 3 seconds. The one exception is the end of the game after an assassination: a 2.2s opening that is the same whoever was named, then the strike and the verdict, 5.5 seconds in all, with Skip, Escape or a tap to end it. It plays once, with no replay (ADR 0015). A game that ends without an assassination (three failed quests or five rejected teams) plays a 2.5s eclipse instead. The quest result (2.95s) can be skipped with one tap anywhere on the table; in the gallery any moment over 1.2s can be skipped by tapping the scene or its Skip button.
- Motion never blocks input. State changes at once; animation follows it. The vote, the card and the propose button all change state on the tap, and the animation plays over the new state.
- Exits are quicker than entrances: the clouds close in half the time they take to part.
- Apart from the campfire in the middle of the ring, the only loops on the table are the slow turning ring on a seat that is still to vote or play, and the reconnecting stars. Both mean "waiting".

### Tokens and curves

`src/styles/tokens.css` holds the motion tokens; `src/styles/motion.css` holds the classes and keyframes.

| Token           | Value                               | Used for                                             |
| --------------- | ----------------------------------- | ---------------------------------------------------- |
| `--ease-out`    | `cubic-bezier(0.22, 1, 0.36, 1)`    | Things arriving: rises, rings opening, lines growing |
| `--ease-in`     | `cubic-bezier(0.55, 0, 1, 0.45)`    | Things leaving: chips turning away, clouds closing   |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Small pops with a hair of overshoot: labels, crown   |
| `--ease-travel` | `cubic-bezier(0.4, 0, 0.2, 1)`      | Things that travel: clouds parting, crown, eclipse   |
| `--dur-control` | 250ms                               | Controls and small responses                         |
| `--dur-reveal`  | 420ms                               | Fades of state (a seat going away)                   |
| `--dur-part`    | 560ms                               | Clouds parting                                       |
| `--dur-close`   | 280ms                               | Clouds closing                                       |

### Moments

"Wired" says whether the moment plays in the click-through or only in the gallery. Every row has a static end state under reduced motion: `src/styles/app.css` cuts durations to almost nothing, and `components.css` also zeroes every delay, so a timed sequence lands on its end at once (sound may still play).

| Stage        | Moment                      | What moves                                                                                                                                                                                                                        | Duration                                                                       | Easing              | Cue                                                                            | Wired                                 | Reduced motion                              |
| ------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------------ | ------------------------------------- | ------------------------------------------- |
| Landing      | The living sky              | One star in five twinkles, clouds drift, fire breathes and flickers, sparks rise, pennant stirs, a shooting star now and then                                                                                                     | Loops of 0.9 to 7.5s; clouds 110 and 160s; shooting star 1.1s                  | ease-in-out         | none                                                                           | Yes (loops)                           | Loops off; sparks and shooting star removed |
| Landing      | The title arriving          | Eyebrow rises, the word rises and fades in, the line and the form follow, a star lights above the last letter                                                                                                                     | 250ms; 900ms from 120ms; 360ms; 520ms; star 520ms at 880ms                     | ease-out, spring    | none (no gesture yet on a first visit)                                         | Yes                                   | Title, line and star shown at once          |
| Landing      | A button press              | Button sinks 2%; a ring of firelight tightens while held, opens back to the edge and fades on release                                                                                                                             | Press 60ms, release 450ms                                                      | ease-out            | `tap` (Continue buttons)                                                       | Yes, every primary                    | Ring appears and goes without travel        |
| Landing      | The About sheet             | The sheet rises 24px and fades in over a blurred, dimmed backdrop; a bottom sheet on phones, a centred panel from 640px                                                                                                           | 560ms; backdrop 250ms                                                          | ease-out            | none                                                                           | Yes                                   | Shown at once                               |
| Lobby        | A player joins              | An empty dashed seat becomes a star, one ring opens round it, the count pops                                                                                                                                                      | Star 420ms, ring 640ms                                                         | spring, ease-out    | `join` (one ripple per new seat)                                               | Gallery                               | Full table shown                            |
| Lobby        | Ready, away and back        | The new state pops in where the old one was (ring to tick, Ready to Away with a moon)                                                                                                                                             | 250ms                                                                          | spring              | `ready`, `unready`, `away`, `back`                                             | Yes (your ready)                      | New state shown                             |
| Lobby        | The link copied or shared   | A wave runs through the four letters; the copy or share icon pops into a tick                                                                                                                                                     | 440ms a letter, 55ms apart; tick 250ms                                         | ease-out, spring    | `copy`                                                                         | Yes                                   | "Copied" shown                              |
| Lobby        | Everyone ready              | Stars link up round the ring (gallery); the stars by each name flare in turn (lobby); status line rises; Start wakes                                                                                                              | Lines 380ms, 70ms apart; flare 520 to 640ms, 70ms apart; bloom 900ms           | ease-out            | `all-ready`                                                                    | Yes                                   | Linked and ready, no bloom                  |
| Lobby        | The game starting           | The lobby gives way and the clouded role card rises into place                                                                                                                                                                    | Card 600ms after 80ms                                                          | ease-out            | `start`                                                                        | Yes                                   | Card in place                               |
| Role         | The clouds part             | Two banks of cloud slide apart, three layers at different speeds, then thin; the rim warms; the role rises                                                                                                                        | 560ms (fade starts at 196ms); role 250ms after 90ms                            | travel, ease-out    | `clouds-part`, the role's stars                                                | Yes                                   | Opens at once                               |
| Role         | The constellation           | Lines draw one after another, each star lights as a line reaches it, the bright star last with its glow                                                                                                                           | Line 240ms, 120ms apart from 160ms; star 320ms; bright 640ms                   | ease-out, spring    | The role's stars                                                               | Yes                                   | Whole figure shown                          |
| Role         | Letting go                  | The role is removed at once; the clouds close                                                                                                                                                                                     | 280ms                                                                          | ease-in             | `clouds-close`                                                                 | Yes                                   | Closes at once                              |
| Role         | Confirming                  | Button blooms, your pip turns from a ring into a star, the count pops                                                                                                                                                             | Pip 520ms, count 250ms                                                         | spring              | `confirm`                                                                      | Sound only (the link moves on)        | Star shown                                  |
| Role         | Everyone confirmed          | The last pips light in turn, the row swells once, the line rises                                                                                                                                                                  | 220ms apart; swell 520ms; about 1.6s                                           | spring, ease-out    | `vote-in` each                                                                 | Gallery                               | All lit                                     |
| Proposal     | The crown arrives           | The crown drops onto the leader's star and settles                                                                                                                                                                                | 600ms after 200ms                                                              | spring              | `crown`                                                                        | Yes (step opens)                      | Crown in place                              |
| Proposal     | Picking a seat              | Star fills, four rays turn out, one ring flares, a line grows from the star lit before, "Chosen" pops                                                                                                                             | 250ms; ring 560ms; line 420ms; label 250ms                                     | ease-out, spring    | `pick` (one step higher each pick)                                             | Yes                                   | Lit, lines drawn                            |
| Proposal     | Unpicking                   | Rays fold back, fill fades, its lines go                                                                                                                                                                                          | 250ms                                                                          | ease-out            | `unpick`                                                                       | Yes                                   | Unlit                                       |
| Proposal     | The team complete           | Last line closes the shape, count pops, Propose wakes with one bloom                                                                                                                                                              | Line 420ms; bloom 900ms from 120ms                                             | ease-out            | `pick` then `team-complete`                                                    | Yes                                   | Complete, no bloom                          |
| Proposal     | Proposing                   | Button blooms; the team's stars flare and lines redraw as the vote step opens                                                                                                                                                     | 450ms; 420 to 560ms                                                            | ease-out            | `propose`                                                                      | Yes                                   | Shown at once                               |
| Vote         | Locking your vote           | Choices give way to the locked line, which rises; the shackle drops shut; your seat pops to Voted                                                                                                                                 | Rise 250ms; shackle 340ms after 120ms                                          | ease-out, spring    | `vote-lock` (+ 14ms buzz)                                                      | Yes                                   | Locked line shown                           |
| Vote         | Votes arriving              | Each seat's dashed ring pops into a tick and "Voted"; the count pops                                                                                                                                                              | 250ms each                                                                     | spring              | `vote-in`                                                                      | Gallery (pops wired)                  | All voted                                   |
| Vote         | The wait                    | Only seats still to vote move: their dashed ring turns and breathes                                                                                                                                                               | One turn in 9s, one breath in 2.4s, looping                                    | linear, ease-in-out | None                                                                           | Yes                                   | Still                                       |
| Reveal       | Approved                    | A held breath (each "Voted" swells once), then every chip turns over at the same instant, then the tally rises                                                                                                                    | Breath 700ms; turn 160ms out, 240ms in; tally at 1.0s; done 1.3s               | ease-in, ease-out   | `suspense`, `votes-turn`, `approved`                                           | Yes (step opens)                      | Votes and tally shown                       |
| Reveal       | Rejected                    | The same turn, then the rejected-team pip spins into a star and the crown flies on                                                                                                                                                | Pip 520ms at 1.45s; crown 620ms from 1.75s                                     | spring, travel      | `rejected`, `track-advance`, `crown-pass`                                      | Gallery (the mock vote is approved)   | End shown                                   |
| Quest cards  | The cards arriving          | Success and Fail slide up with a slight turn, one after the other                                                                                                                                                                 | 380ms each, 90ms apart                                                         | ease-out            | `deal`                                                                         | Yes (step opens)                      | Cards in place                              |
| Quest cards  | Playing a card              | Both cards turn face down together, merge into one, which rises toward the fire and fades; the locked line rises                                                                                                                  | 820ms; line at 520ms                                                           | ease-out            | `card-play` (+ 16ms buzz)                                                      | Yes                                   | Locked line shown, no cards                 |
| Quest cards  | The others' cards           | A face-down card drops onto the pile by the fire for each player who has played; the count pops                                                                                                                                   | 520ms each                                                                     | ease-out            | `card-in`                                                                      | Gallery                               | Pile shown                                  |
| Quest result | Shuffled and turned         | Face-down cards slide over each other, turn one at a time; the last lifts and waits (the held breath) before it turns                                                                                                             | Shuffle 520ms; turns at 0.6, 0.95 and 1.7s; outcome at 2.05s                   | ease-out, ease-in   | `shuffle`, `card-success` / `card-fail`, `quest-fail`                          | Yes (step opens, tap skips)           | Faces and outcome shown                     |
| Quest result | Success / fail on the moon  | The quest's moon grows into its outcome with one ring of light, the badge pops, its words fade in, the next moon brightens                                                                                                        | 560ms; ring 760ms; badge after 260ms; next at 420ms                            | spring, ease-out    | `quest-success` / `quest-fail`                                                 | Yes                                   | Outcome shown                               |
| Quest result | The score                   | The old number rolls up and away, the new one rolls in                                                                                                                                                                            | 260ms out, 340ms in                                                            | ease-in, spring     | `score`                                                                        | Yes                                   | New score                                   |
| Quest result | The crown passes            | The crown lifts, arcs over and lands on the next seat clockwise                                                                                                                                                                   | 620ms (at 2.35s in the result)                                                 | travel              | `crown-pass`                                                                   | Yes                                   | Crown on the new leader                     |
| End of game  | The Assassin choosing       | A dashed coral ring moves from Good seat to Good seat, then snaps solid on the one named                                                                                                                                          | 320ms moves about 450ms apart; strike 420ms                                    | ease-out, spring    | `assassin-aim`, `assassin-strike`                                              | Gallery (no screen yet)               | Ring on the named seat                      |
| End of game  | The opening                 | The Assassin's charm, a gold ring of rune lights, rises from the named figure and turns over the table; the seal at its heart tightens; a caption says who named whom, alike for a hit or a miss; the title says only game over   | 2.2s; the strike at 2.2s; none when nobody was named                           | ease-out, travel    | `charm-rise` at 0                                                              | Yes                                   | Final frame of the branch shown, still      |
| End of game  | Good wins                   | A teal shield closes round the named figure, the charm recoils and flies to the real Merlin, the seal re-forms, its shards split away, a dawn glow rises behind the trees, the winners hop, the verdict rises                     | From the strike: shield at once; Merlin at 0.7s; verdict at 1.8s; end at 3.3s  | ease-out, spring    | `rebound` at the strike, `good-wins` at the verdict                            | Yes                                   | Dawn shown                                  |
| End of game  | Evil wins                   | The seal collapses into coral shards, three coral rings pulse out, Merlin dissolves and re-forms, an eclipse rises over the trees with a coral ring, the camera pulls back to the whole table, the winners hop, the verdict rises | From the strike: eclipse at 0.3s; Merlin at 0.7s; verdict at 1.8s; end at 3.3s | ease-in, travel     | `assassin-strike` at the strike, `eclipse` at 0.3s, `evil-wins` at the verdict | Yes                                   | Eclipse and wide table shown                |
| End of game  | Evil wins, no assassination | The eclipse rises over the trees, the verdict rises                                                                                                                                                                               | 2.5s; verdict at 1.0s                                                          | travel              | `eclipse` at 0, `evil-wins` at 1.0s                                            | Yes                                   | Eclipse shown                               |
| Connection   | Away, and back              | The seat's star dims and its edge turns dashed, "Away" with a moon pops in; on return it brightens                                                                                                                                | 420ms fade; label 250ms                                                        | ease-out, spring    | `away`, `back`                                                                 | Tags support it; mock has nobody away | Shown at once                               |
| Connection   | Reconnecting                | Table dims, a banner drops in with three stars pulsing in turn; on return it turns to a tick and the table brightens                                                                                                              | Banner 320ms; pulses 1.2s, 200ms apart (loop); fade 420ms                      | ease-out            | `reconnected` on return only                                                   | Gallery                               | Banner, no pulse                            |

### Privacy in the motion

- The face-down and face-up role card look the same for every role, and `clouds-part` sounds the same. The stars that play while the card is held are the one chosen exception: Merlin hears Oracle glass, Percival Golden harp, every Evil role Frost stars, and the rest of Good the Star harp (`roleStars`). A speaker heard on the call can give the role away, so they play only on the role screen at the start; a peek during the game plays the Star harp for everyone. See ADR 0002.
- Approve and Reject lock with the same motion and the same `vote-lock` sound and buzz.
- Playing a card moves both cards the same way (both turn face down and merge into one before it rises), and `card-play` is the same for both. The motion does not show which card was played.
- Card backs in the quest result are one neutral design and colour; the face is only drawn as it turns.
- A quest's words ("Failed", the fail count) fade in with its moon, so the side panel does not give the result away while the cards are still turning.

### Reduced motion

`src/styles/app.css` cuts every animation and transition to almost nothing. `components.css` adds two things: every animation and transition delay is set to zero (the sequences are timed with delays, which `src/styles/app.css` leaves alone), and the decorative loops are switched off or removed. Because every element's normal style is its end state, each screen and each gallery scene shows its final state at once. The gallery's timed scenes (counts, players joining) also jump to their last step under reduced motion. Sound still plays if it is switched on. This was checked: with reduced motion emulated, no finite animation is still running 400ms after any Starlit screen opens, and every gallery scene matches its resting end state 200ms after Play.

## Sound

Every sound is made in code with the Web Audio API (`src/client/sound/`), so there are no audio files, nothing to license and no new dependency. The folder does not import from `src/routes`, so the real game can keep it.

**The sounds are the player's picks from three listening rounds (December 2026).** 24 moments were replaced with the chosen studies and the copy cue was kept. The ports were checked against the approved study renders sample by sample (see [How it was checked](#how-it-was-checked)). The mix was chosen by ear by the player; everything said below about timing, level and silence is measured.

### Design

- **One root:** every note is counted in semitones from D (`frequency` in `scale.ts`). Good outcomes rise through D major (to F#); Evil outcomes and failures sink through D minor (to F). Cues can overlap.
- **Instruments** (`instruments.ts`): plucked lute and harp, bells, glass, water drops and wood knocks built from tuned partials; drums, wood blocks; horn, viol and choir voices made from harmonic tables with slow vibrato; and breaths of band-passed noise for air, paper and leather. Every voice has a short linear attack and its own release, so nothing clicks.
- **Seeded:** every cue draws its noise offsets and vibrato rates from its own xorshift seed (`seeded` in `room.ts`), so a cue sounds the same every time it plays and matches its study render.
- **Three rooms** (`room.ts`): each cue goes through one of three shared convolution reverbs made from a seeded impulse: Hearth (1.1s, warm, low send), Moonlake (2.65s, open) and High Keep (3.1s, dark, most send). A few reveal sounds are dry. The rooms are built once per output, so cues share them.
- **Level:** a master gain of 0.7 into a compressor set as a gentle limiter (threshold -10dB, ratio 12:1, 2ms attack). The loudest single cue (`evil-wins`) peaks at 0.379; four copies of any cue at once stay under 0.81.
- **Voices:** at most 12 cues sound at once (a five-card quest result schedules eight); the oldest fades out in 50ms to make room. The same cue asked for twice within 40ms plays once. The ending scripts keep at most 72 oscillators alive at any moment (`table/ending-cues.test.ts` counts them in an offline render). The picked endings peak at 58 each on their own (their horn, choir and bell voices are built from partials), so the old cap of 32 was raised rather than thin the sounds; the scripts peak at 64 (Merlin found) and 65 (no naming).
- **Off until switched on.** Sound starts off on every device, because browsers block audio before a tap, and players may be on a call. The choice is stored in `localStorage` (`avalon:sound`), and every storage access is guarded. The `AudioContext` is created on demand and only after the page has had a gesture (`navigator.userActivation`), and resumed on the first tap. On the server, or in a browser without Web Audio, every call does nothing and never throws.
- **The studies' soft opening is kept.** A Web Audio limiter that has just been made starts about 16dB quiet and settles over 150ms, and every study was rendered through a fresh one, so each study's first sound opened softly. In a running game the limiter has long settled, so the cues that opened a study (`opensStudy` in `cues.ts`) replay that measured 150ms rise on their own bus; cues that came later in a study, and any cue on an output made under 150ms earlier, play without it.
- **Off is off at once.** Switching sound off fades every voice and drops the whole output stage, reverb tails included, within 150ms, so nothing scheduled earlier (a reveal's later cues, a ringing room) comes back when sound is switched on again.
- **The switch** is on every Starlit screen outside a game: a small pill labelled "Sound" with a speaker icon and the level ("70%") or "Off". The pill is 32px tall, drawn inside a button that is the 44px tall touch target. On a phone it sits just under the prototype bar beside each screen's eyebrow; from 640px wide it sits in the empty right end of the bar. It comes after the page in the DOM, so the page's own controls come first by keyboard and in tests.
- **During a game** the pill gives way to the game menu (`src/components/room/game-menu-sheet.tsx`), whose Sound row has the same switch and slider (`SoundControls`). A controller's menu has no Sound row, because a controller is always quiet.
- **Volume.** Tapping the pill opens a small panel under it (`aria-expanded`): a 44px speaker button that is the on/off `switch` (named "Sound"), and a "Volume" slider from 0 to 100 in steps of 5. A press outside, Escape or tabbing away closes it. The level is stored in `localStorage` (`avalon:volume`, full by default, so 100% is the mix described above) and sets the master gain to 0.7 times the level squared, so half way sounds about half as loud; the gain glides over about 30ms so dragging never clicks. Moving the slider makes no sound of its own. Dragging it while off turns sound on silently; dragging it to 0 turns sound off. Turning sound back on keeps the level, or brings back the last level heard if it was at 0, even after a reload. The speaker shows one wave under 40%, two above, and a cross when off, beside the text level, so the state is never colour alone.
- **Buzz:** `vote-lock` (14ms) and `card-play` (16ms) also call `navigator.vibrate`, guarded, and only when sound is on. It works on Android. iPhones have no Vibration API, so on an iPhone nothing happens.

### API

```
play(cue, { delay?, index? })   one cue; returns { stop() }
setEnabled(on) / isEnabled()     the remembered on/off preference
setVolume(0..100) / getVolume()  the remembered level
useSoundToggle()                 { enabled, volume, setEnabled, setVolume, toggle }
useAmbience(on)                  the hearth bed while on and shown
renderCue(context, out, cue, at, index)  any BaseAudioContext, for offline renders
createMasterChain(context)       the same output stage, for offline renders
```

`CueName` is a union of the 50 names below. Effects that play cues stop them in their clean-up, so a sound never outlives the screen that started it. `index` picks a variant: the seat for `join`, the pick for `pick`, the arrival for `vote-in`.

### When cues play

- **Room cues** are decided by one pure function, `roomCues` (`src/client/room-cues.ts`), from the view before and after each snapshot. `join` plays once for each new seat: on your own phone only when you just took the seat (joined or created the room), never when a reload reopens it, and on everyone else's when a new player id appears. `start` plays on every phone when the server has moved the room into the game, not on the host's press. `all-ready` plays on the host's phone only. On a new socket the only cue is `reconnected`.
- **Count and change cues** (`useCountCues`, `useChangeCue`) take the socket's `link`: a count or key that arrives on a new socket is adopted without a sound, so a reconnect never plays the votes, cards, Lady passes or departures it missed.
- **Reveal cues** are timed lists on the reveal clocks: the vote (`suspense`, `votes-turn` at 700ms, the verdict at 1000ms, then the track and the crown after a rejection) and the quest (`shuffle`, one card cue per real card at its turn, the outcome at 2050ms, `score` at 2200ms) in `use-table-reveal.ts`, and the ending in `endingScript` (`timelines.ts`). The ending opens with `charm-rise`, the same for a hit or a miss; at the strike (2200ms) Good hears `rebound` and Evil hears `assassin-strike` (its hit 420ms in) and `eclipse`. `verdictCue` starts `good-wins` 1.2s and `evil-wins` 1.3s before the verdict beat, so each cue's main accent lands with the verdict title; neither starts before the strike shows the result. Nothing tells one result from the other before the card, tally or strike that shows it.
- **New leader:** `crown` plays when a team-building round is on screen with no reveal open, so the first leader and each later one hear it once, after the reveal that moved the crown closes. `lady-pass` is its own cue and never plays the crown.

### Ambience

Hearth & lute (`useAmbience`), in the lobby and the game while a seat is shown. It fades in over 0.84s and out over 1.2s (80ms when muted or hidden), and stops while the tab is hidden.

- **A 20.35s phrase:** eleven slow swells of low firelight hiss, 88 crackles of different sizes, sparse lute notes around D and A, and two very quiet viol drones, all in the Hearth room.
- **Never the same twice:** each phrase is scheduled 2s before the last one ends, from a new seed, and after the first leaves out about a third of the lute notes, so the crackle and the melody change every phrase.
- **The scheduler** is a silent `ConstantSourceNode` per phrase, connected into the bed, whose `onended` schedules the next one; stopping fades the bed, stops the marker and disconnects the bed, so nothing plays after it.

Measured over a 45s offline render: peak 0.121, steady level (RMS per 5s) 0.007 to 0.012. In a real-time `AudioContext` it played without a gap through three phrases (52s) and was exactly silent once stopped.

### Cues

Length is the scheduled length; peak is the measured peak of one cue rendered alone through the output stage once its limiter has settled, as in a running game (1.0 is full scale). Every cue is audible (above 0.001) within 55ms of its start.

| Cue                      | When it plays                                                              | Pick and what it sounds like                                                                           | Length | Peak         |
| ------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ | ------------ |
| `tap`                    | Not played now                                                             | Kept: one small high harp pluck                                                                        | 0.30s  | 0.104        |
| `copy`                   | Room link copied or shared                                                 | Kept: two bright high notes                                                                            | 0.36s  | 0.124        |
| `sound-on`               | Sound switched on                                                          | Wood: a knock and three lute notes rising                                                              | 1.25s  | 0.119        |
| `toggle-on`              | A switch turned on                                                         | Wood: two knocks stepping up                                                                           | 0.28s  | 0.131        |
| `toggle-off`             | A switch turned off                                                        | Wood: two knocks stepping down                                                                         | 0.28s  | 0.124        |
| `join`                   | A new seat is taken                                                        | Ripples: a water drop and a glass note; seats rise through three ripples, then start again             | 1.55s  | 0.053        |
| `ready`                  | You mark yourself ready                                                    | Reed pair: a drop and two glass notes rising                                                           | 1.00s  | 0.093        |
| `unready`                | You take it back                                                           | Reed pair: a drop and one low glass note                                                               | 0.70s  | 0.100        |
| `all-ready`              | The last blocker clears (host only)                                        | Herald: two horn notes over a bell and a drum                                                          | 2.35s  | 0.175        |
| `start`                  | The game has started                                                       | Lift the gates: two low drums, a bell, two horn calls over a low choir                                 | 3.80s  | 0.206        |
| `clouds-part`            | The role card opens                                                        | Star harp: a rising rush of air (the same for every role)                                              | 0.54s  | 0.032        |
| `constellation`          | The role card is held open: Loyal Servants, and every peek during the game | Star harp: harp notes climbing to a high D with a glass glint                                          | 2.20s  | 0.118        |
| `constellation-merlin`   | The role card is held open on the role screen, as Merlin                   | Oracle glass: glass stars falling from very high over a held lydian choir, then a low harp and a glint | 2.60s  | 0.098        |
| `constellation-percival` | The role card is held open on the role screen, as Percival                 | Golden harp: the Star harp in bright major, climbing the home chord to a warm bell                     | 2.40s  | 0.110        |
| `constellation-evil`     | The role card is held open on the role screen, as any Evil role            | Frost stars: the Star harp's rhythm slipping down a dark scale over two tones a half step apart        | 2.60s  | 0.107        |
| `clouds-close`           | The role card closes                                                       | Ebb & pearl: a falling rush and a drop                                                                 | 0.52s  | 0.074        |
| `confirm`                | "I have seen my role"                                                      | Ebb & pearl: two drops and two glass notes rising                                                      | 1.13s  | 0.147        |
| `crown`                  | A new leader's round opens                                                 | Coronet: two bells, D then A, and a horn                                                               | 1.95s  | 0.123        |
| `pick`                   | The leader lights a seat                                                   | Fireflies: a soft glowing tone and a spark, rising D, F#, A                                            | 0.42s  | 0.028        |
| `unpick`                 | The leader unlights a seat                                                 | Fireflies: a lower tone with a spark bending up                                                        | 0.42s  | 0.033        |
| `team-complete`          | The last seat of the team is lit                                           | Summons: three bells rolled, D, E, A                                                                   | 1.28s  | 0.113        |
| `propose`                | The team goes to the vote                                                  | Summons: a drum and two horn notes                                                                     | 1.67s  | 0.189        |
| `vote-lock`              | You vote (either way)                                                      | Choir breath: two breathy choir notes over a low lute; the same for Approve and Reject                 | 0.67s  | 0.065        |
| `vote-in`                | Someone else's vote (or role check) lands                                  | Choir breath: one short breath, panned by arrival                                                      | 0.31s  | 0.045        |
| `suspense`               | The vote reveal opens                                                      | A soft double drum, a viol swell and air                                                               | 0.84s  | 0.075        |
| `votes-turn`             | Every vote turns over                                                      | Four quick paper flicks                                                                                | 0.32s  | 0.030        |
| `approved`               | The team is approved                                                       | Choir rises: a choir chord to F#, a high voice and a bell                                              | 2.00s  | 0.140        |
| `rejected`               | The team is rejected                                                       | Choir falls: a low choir chord, a lower voice and a drum                                               | 2.10s  | 0.146        |
| `track-advance`          | The rejected-team track moves on                                           | One wood knock                                                                                         | 0.24s  | 0.069        |
| `crown-pass`             | The crown moves after a rejection                                          | A rising breath and a bright clink                                                                     | 0.94s  | 0.038        |
| `deal`                   | Quest cards arrive in your hand                                            | Parchment: two paper slides and a knock                                                                | 1.20s  | 0.106        |
| `card-play`              | You play a quest card (either card)                                        | Oak table: a slide, a breath and a knock as it lands; the same for both                                | 0.84s  | 0.151        |
| `card-in`                | Another player's card lands                                                | Oak table: a short slide and a knock                                                                   | 0.41s  | 0.080        |
| `shuffle`                | The quest's cards are shuffled                                             | Five leather flicks, the same for every result                                                         | 0.58s  | 0.066        |
| `card-success`           | A Success card turns over                                                  | A flick, a bright bell and a tick                                                                      | 0.82s  | 0.127        |
| `card-fail`              | A Fail card turns over                                                     | A flick, a low drum and a dark bell                                                                    | 0.86s  | 0.175        |
| `quest-success`          | A quest succeeds                                                           | Rising standard: a bell and a drum, two horn calls over a choir                                        | 2.45s  | 0.305        |
| `quest-fail`             | A quest fails                                                              | Sunken bell: a deep drum, two falling bells and a sinking low choir                                    | 2.45s  | 0.332        |
| `score`                  | A side's score goes up                                                     | A tick and a small bell                                                                                | 0.50s  | 0.050        |
| `lady-pass`              | The Lady of the Lake passes                                                | Strummed arc: five lute notes arcing up and back                                                       | 2.10s  | 0.113        |
| `assassin-aim`           | The Assassin's mark moves to a seat                                        | Night frost: two cold glowing tones, a breath and a glass note                                         | 1.40s  | 0.071        |
| `charm-rise`             | The ending opens after an assassination                                    | Not yet replaced: a slow rising slide, three chimes and a breath of air (the same for a hit or a miss) | 1.30s  | not measured |
| `assassin-strike`        | Evil wins at the strike                                                    | Table quake: a tap and a breath, then at 420ms a heavy block, a drum and two splinters                 | 2.20s  | 0.336        |
| `rebound`                | Good wins at the strike (the shield)                                       | Not yet replaced: a flick, a high chime and harp note, an upward slide                                 | 1.20s  | not measured |
| `eclipse`                | The eclipse rises                                                          | Not yet replaced: a dark low pad, a falling slide and a low knock                                      | 1.60s  | not measured |
| `good-wins`              | Good wins, accent on the verdict                                           | Royal fanfare: drums and horn calls, then at 1.2s a big drum, bells and a choir chord                  | 5.40s  | 0.286        |
| `evil-wins`              | Evil wins, accent on the verdict                                           | The last toll: drums, a falling horn and dark air, then at 1.3s two deep bells and a low choir         | 5.50s  | 0.379        |
| `away`                   | A player's phone goes to sleep                                             | Knocks: two wood knocks falling                                                                        | 0.39s  | 0.120        |
| `back`                   | They come back                                                             | Knocks: two wood knocks rising                                                                         | 0.36s  | 0.130        |
| `reconnected`            | Your own connection returns                                                | Knocks: three wood knocks rising                                                                       | 0.50s  | 0.136        |

The study renders grouped some moments; in the game each part is its own cue on its own event: ready and unready, the role card's three parts, pick and unpick, team complete and propose, the lock and each arriving vote, a played card and each card in, the quest's shuffle and each real card, and away, back and reconnect. Both Lady answers stay silent.

### How it was checked

- **Against the picks, as rendered:** each study was rendered from the player's standalone listening page and the same moment was rendered from the game's cues at the study's offsets, both through a fresh output stage in a stereo 44.1kHz `OfflineAudioContext` in Chromium. 17 moments match to the sample (correlation 1.000, same level to 0.1dB), the knocks to 0.9997, the strike followed by either ending matches too, and `copy` and `tap` are unchanged. The rest differ on purpose: the vote reveals (0.96) because the study played its opening a few milliseconds early, past the limiter; the quest results (0.99) and the votes coming in (0.999) because every card and every arrival replays its cue's seed; and the ambience (0.97) because the crackles are spread over the 20.35s phrase rather than the 22s study.
- **Against the picks, as played:** the same moments were rendered again 3s into an output whose limiter had settled, as in a running game, with the soft opening on. Waveforms cannot be compared there (oscillator phases depend on the start time), so the loudness was compared in 20ms windows: on average every moment is within 0.05 to 0.9dB of its study (overall level within 0.6dB). Without the soft opening the first 50ms of each opening cue came out 7 to 11dB louder than the study.
- **Timing and silence:** `src/client/sound/cues.test.ts` records every node a cue or the ambience schedules (no audio in Node) and checks that every voice starts at or after the cue and ends inside its length, that the strike lands at 420ms and the endings at 1.2s and 1.3s, that cues repeat exactly, and that the ambience schedules its next phrase and nothing after a stop. `e2e/sound.e2e.ts` listens to the built page's real output: silent before the switch and before a gesture after a reload, sound after it, exactly silent 300ms after switching off, and silent after leaving.
- **Not checked:** how it sounds on phone speakers, and whether the mix of overlapping cues in a real game is pleasant. That needs a listen.

## Privacy treatment

The idea: the role is written in the stars, and the sky is clouded over.

- The role screen opens with a notice ("Keep this screen to yourself. Look only when no one else can see.") and a card that is a patch of sky under two banks of cloud, with one instruction on it: "Press and hold to part the clouds".
- While the card is held (finger, mouse, or Space / Enter), the clouds slide apart, the card gains a warm rim, and the role appears: its constellation, the role name, Good or Evil with a shield or dagger, the one-line summary, and what the role knows with names ("These players are Evil: Tobias and Kay. Mordred is in this game and stays hidden from you.").
- On release the content is removed at once (it is not just covered: the elements are unmounted) and the clouds close over 280ms (twice as fast as they part). It also hides when the tab loses focus, through the shared `useHoldToReveal` hook.
- The card is sized so the whole revealed role fits on a 390 by 844 phone without scrolling, because you cannot scroll while holding.
- The face-down and face-up states use the same cloud colours for Good and Evil, so a glance at a closed card says nothing.
- Quest cards: after playing, the screen only says "Your card is played and locked." It does not keep or show which card it was. The copy says the cards are shuffled and nobody learns which was yours.
- Votes: before the reveal, seats only show "Voted" or "Waiting". Your own locked vote is shown on your own screen.

## How it maps to the inspiration

Closest to image 02 (the starry night camp). Taken from it: a deep blue sky dense with small stars of different sizes and tints, clouds with pink-lit undersides, hills fading into blue distance with tiny lights in the valley, a big dark tree framing one side, flat cel-shaded colour with fine outlines, and one pool of warm firelight on the grass.

Deliberately not copied: the composition is mirrored and redrawn from scratch (tree on the right, camp below it, valley to the left); there is no van, luggage, folding chair or any modern object. In their place is a medieval camp: a striped pavilion with a pennant, a banner, shields on crossed spears, a castle on the ridge and a sword in a stone. The hatched ink shading of the reference is replaced by flat two-tone shapes, and a crescent moon was added. No pixel of the image is used and it is not in the repo.

From the common thread of all three images: night, warm firelight against cool blue, cosy but secretive.

## What came from the ui-ux-pro-max skill

Searches were run with the skill's `scripts/search.py`, and its `quick-reference.md` and `pro-rules.md` were read.

Used:

- **Product match "Card & Board Game"**: recommends "3D & Hyperrealism + Flat Design" with Dark Mode (OLED) as a secondary style. The Flat Design half was taken (flat fills, simple shapes, clean lines). Its palette advice (felt green and dark wood) was not: wood does not fit the open-air night.
- **Style "Dark Mode (OLED)"** (returned for the night-sky query): midnight blue base, glow used sparingly, text contrast of 7:1 or more where possible. Followed: every ink pair is above 10:1 and most coloured text is above 7:1.
- **Style "Aurora UI"** (night-sky gradients): depth by layering colour, and slow ambient loops. Used loosely for the sky gradient and the slow loops; its mesh gradients and saturation were not used.
- **Font pairing "Soft Rounded"** (Varela Round + Nunito Sans, "soft, friendly, warm"): supports Nunito Sans as the body face. The `google-fonts` data confirmed Fraunces has the `SOFT`, `WONK` and `opsz` axes.
- **Colour results "Alarm & World Clock" and "Weather App"**: both pair a dark navy with amber, which supports the blue-plus-amber scheme. The actual values were picked by hand.
- **UX guidelines**: fixed bars must respect safe areas (the sticky bar pads with `env(safe-area-inset-bottom)`), reduced motion, press feedback on every control, no gesture-only actions (the hold has a keyboard equivalent).
- **Quick reference rules** applied throughout: 4.5:1 contrast, visible focus, colour-not-only, 44px touch targets with 8px or more between them, visible labels and helper text on inputs, `aria-live` for status changes, one primary action per screen, `min-h-dvh`, no decorative blur, 16px body text, semantic colour tokens.
- **Pro rules**: one icon family with one stroke width, no emoji, pressed states that do not shift layout.
- **design-system skill**: the three-layer token structure (primitive, semantic, component).

No database match, chosen by hand:

- A storybook or painted-illustration style. The query "storybook illustration night sky flat vector" returned only Dark Mode (OLED), Flat Design and Neubrutalism.
- The Fraunces + Nunito Sans pairing (a search for Fraunces in the pairing data returned nothing).
- The constellation motif, the moon quest track, the cloud-covered role card and all artwork.
- A press-and-hold privacy pattern. The nearest results were about press feedback and drag alternatives.
- All colour values.

For the motion and sound pass, the skill's `quick-reference.md` animation rules were read and `--domain ux` searches were run for motion timing and easing, reduced motion, and sound and haptic feedback. Taken from it:

- **`motion-meaning`**: every animation answers what happened, whose turn it is, or what we are waiting on. This is the test each moment in the gallery is captioned against.
- **`easing`** (decelerate on arrival, accelerate on leaving, linear for constant rotation): `--ease-out` for arrivals, `--ease-in` for chips turning away and clouds closing, linear for the slow turning "waiting" ring.
- **`exit-faster-than-enter`**: the clouds close in 280ms against 560ms to part. Here it also serves privacy.
- **`transform-performance`** and **`layout-shift-avoid`**: only transform, opacity and SVG stroke move; the Assassin's mark travels with `translate` in container units, not `left` and `top`.
- **`no-blocking-animation`** and **`interruptible`**: state changes on the tap; long sequences can be skipped with a tap.
- **`stagger-sequence`**: staggers of 55 to 120ms (code letters, constellation lines, lobby stars, quest cards).
- **`scale-feedback`**: the 2% press on buttons, kept from before.
- **Reduced motion** (High severity in the ux data): every moment has a static end state, and delays are zeroed as well as durations.
- **Continuous animation** ("infinite animations only for loading indicators"): on the table the only loops are the waiting ring and the reconnecting stars, both of which are waiting indicators.
- **Haptic feedback** ("confirmations and important actions, do not overuse"): a buzz on vote lock and card play only.
- **`duration-timing`** says not to treat 150 to 300ms as universal; the brief's ranges were used as a guide and the reveals take what they need (the quest result 2.95s, skippable).

Not taken: **`spring-physics`** (real springs need a library or WAAPI maths; a single overshoot curve, `--ease-spring`, is used for small pops instead). **`excessive-motion`** ("1 or 2 key elements per view") is followed on each functional moment, but the ending vignettes and the result sequence move several things in a planned order, because the sequence is the point.

One place the skill's advice was not followed: "animate one or two key elements per view". The sky has many small ambient animations. They are slow, low-contrast, opacity or transform only, and off under reduced motion; the functional motion on each screen is still one thing at a time.

## The 3D stage

The landing hero and every game screen are one WebGL scene, The Star Table: a
round stone table for ten in a clearing, seat runes, a moonbeam and a turning
dome of constellations, built with three.js. Code is in `src/components/three`:
`engine.ts` (renderer, bloom, pointer parallax, pausing off-screen, a still
frame under reduced motion), `kit.ts` and `props.ts` (sky, stars, flame,
embers, pine, castle, campfire) and `scenes/`. Every colour is read from the
`--art-*` tokens at runtime. three.js is about 143 KB gzip, in a chunk loaded
only in the browser, never in the Worker. On a wide screen the camera's film
offset slides the subject right of the title. Not yet checked on a real phone
or Safari: frame rate and battery there are the open question.

Without WebGL (or when the GPU drops the context) every game screen shows
one short notice instead (`src/components/ui/no-webgl-notice.tsx`):
"This game needs 3D graphics. Try another browser, or turn on hardware
acceleration in this one." In the real app this is the 3D gate: the
landing shows the notice in place of its form, and a room link shows it
without joining (see "3D gate" in `docs/architecture.md`). A context lost
after joining adds a Reload button.

- **Lobby table and avatars.** The lobby opens on The Star Table
  framed from above, with every player standing at a seat as a small
  low-poly figure in their own look: a body (male or female), a skin, a
  cloak colour (art tokens only, never the Good or Evil colours), headwear
  (bare, hood, helm, circlet, feathered cap, plain wizard hat) and a chest emblem (star, moon,
  sun, leaf, key). There are twelve skins: six
  everyday tones (porcelain, peach, honey, bronze, umber, ebony) and six
  fantastical ones, picked on purpose for fun (bog troll, frost giant, fae
  lilac, ghostly, gilded, starborn). Each is an `--art-skin-*` token, and
  none sits near `--good` (teal) or `--evil` (coral), so a skin never hints
  at a side. The picker ("Your look") keeps the live figure as the only preview:
  skins are round swatches in two rows (natural and fantasy), cloaks are
  swatches, headwear and emblems are line icons with their names, and body
  is two text buttons. On a phone it is a bottom sheet of fixed height with
  five tabs (Skin, Headwear, Cloak, Emblem, Body; it opens on Skin) showing
  one part at a time. On a short landscape screen (under 1024px wide, at most 30rem tall) the
  same tabbed sheet docks on the right, full height below the sound switch,
  with the figure beside it; under 640px the sound switch is pinned to the
  top corner while the sheet is open and Undo shows as its icon. On a wide screen every
  group sits in the right panel. A scroll arrow that would hide the focused
  headwear moves focus to one still in view.
  Headwear is one row that scrolls sideways when it does not fit, with faded
  edges and, for a mouse, edge arrows. Undo (one change per press, for the
  open session) and Done sit in the header. A chosen swatch has a tick and a
  firelight ring, a chosen button a tick and a firelight border, and the
  chosen name sits beside the group title, so the choice never rests on colour. Nothing in a look may
  hint at a role. Players rise out of a column of light as they arrive (one
  by one when the lobby opens), sink away when they leave, and idle with a
  gentle sway; away players are greyed. A gold ring at their feet and their
  seat's rune light when they are ready. Name tags are HTML over the canvas,
  placed every frame above each head (nearer figures first, a tag that would
  overlap moves up), and say the state with an icon as well as the list
  does. "Your look" picks your figure and is saved in the browser
  (`src/client/use-avatar.ts`). The model is `src/client/avatar.ts`, shaped
  to become `avatar` on `SeatView` and the join input; mock players get a
  stable look from their id. Code: `src/components/three/avatar.ts` (the
  figure), `seating.ts` (seats, arrivals, tags) and `scenes/star-table.ts`. Player changes go to the running scene, so it is
  never rebuilt.
- **Landing to lobby: one stage, one flight.** The landing and the lobby
  share one live scene, mounted in
  the layout by `AppShell` (`src/components/stage/`), so going from one to the other
  is a camera flight rather than a page change. The canvas is always the
  size of the screen. The scene frames itself for a "focus" box (the landing
  band, or the open space beside the lobby's panels), and the camera's view
  offset places that frame in the canvas. A CSS mask (`--reveal-*`, set by
  the engine) shows only the band on the landing and opens to the whole
  screen as the camera flies, so the renderer is never resized mid-flight.
  On the way the seat stones sink, the front light comes up, the runes hand
  over from their landing cycle to who is seated, and name tags fade in as
  the camera arrives. **Create a room**: the camera rises over the table and
  drops onto it through the moonbeam (3s); the room opens with only you,
  you rise once the camera lands, and friends arrive one by one. **Join**:
  the camera sweeps round low inside the clearing (3.4s), everyone is
  already standing, and you rise last at your seat as a guest (no Start,
  settings read-only). Going back flies out again (1.9s). Flights run on
  the wall clock, so a slow device drops frames rather than slowing down.
  The landing steps aside (360ms) before the lobby mounts mid-flight, and
  the lobby's overlays rise in as the camera lands. A direct load or reload
  of the lobby starts settled, with no flight; under reduced motion every
  change is a cut. How you arrived is in the address (`?via=create|join`,
  with `name` and `code`).
- **Lobby over the scene.** The table fills the screen. On a phone, the
  title sits over the sky and a bottom sheet holds the room code, the
  sections and the action bar; on a wide screen the title and code sit top
  left and a rail on the right holds the sections. "Around the fire", "Your
  look" and "Host settings" (a guest's "Game settings") open and close; each
  says its state in words when closed ("7 of 10, 5 ready, 1 away"), since
  the canvas and tags are decorative. The room code, the start blockers, I'm
  ready and Start are always in view. On a phone every section starts
  closed so the table shows; a wide screen opens the player list.
- **The game at the table.** The same stage carries on past the lobby
  (spec: `docs/superpowers/specs/2026-11-21-starlit-table-3d-design.md`).
  - _Role card._ The camera settles low behind your seat and the cloud card
    sits over the scene: press and hold to part the clouds, let go and they
    close. The scene never changes while you hold
    (no marks over the heads of players you know). "Continue to the table"
    unlocks after the first hold. On every table step, "Your role" is the
    same hold in a small button.
  - _The round, acted out._ The leader's ring is lit with a crown; the team
    glows and arcs of light join it. Tags over the heads are the screen's
    own buttons and say each state with an icon and a word (crown, Chosen,
    Voted or Waiting, Approve or Reject, Played). Votes stay Voted or Waiting
    until every tag turns in the same frame. When you lead, tap a figure, its
    tag or a name in the Team list to pick; a drag never picks. The quest
    draws the camera in on the team; the result lays the shuffled cards face
    down by the fire and turns them one at a time.
  - _The quest track on the table._ (`scenes/quest-track.ts`.) Five quest
    moons lie flat on the far side of the fire from your seat (r 2.35, Quest
    1 to 5 left to right from your camera), with five rejection stones
    between them and the fire (r 1.7). A moon to come is a dim disc engraved
    with its team size; the current one is lit (static); a success is an
    `--art-success` disc with a check, a fail an `--art-fail` disc, cracked,
    with a cross; an unplayed quest at game over is dark and empty. A
    two-fail quest has a double rim. The rim is the finish's inlay metal and
    follows the Gold inlay setting; the result colours do not change with the
    finish. A filled stone holds an ember; at four rejections the fifth stone
    is ringed as a warning. When a quest resolves, the face-up cards fly into
    its moon, which lights or cracks when they land. Nothing loops; a direct
    load, reduced motion and the lite tier cut to the end state.
  - _Panels._ Quests and Vote history are collapsible, with a one-line state
    when closed ("Good 1, Evil 1 · 1 of 5 rejected", "Last:
    rejected 4 to 3"). On a phone both start closed; a wide screen opens
    Quests. The step panel and action bar are always in view.
  - _Camera._ Each step to the next is a 1.2s move (1.6s from the lobby to
    the role card), swinging round the table. Any other jump, a direct load
    and reduced motion cut.
  - _The ending._ The Assassin's charm (`scenes/ending-view.ts`): the charm,
    its seal, the shard pool, the teal shield, the eclipse and the coral pulse
    rings are built when the table mounts. The whole scene, both branches
    included, is compiled then against an offscreen render target like the
    composer's and drawn once with nothing culled, so nothing compiles or
    uploads its first buffers at the strike. The script is driven by the
    ending's clock, on every phone the same way. The camera holds on the named figure, then on
    Merlin, then pulls back wide for the eclipse (`table-shots.ts`). The
    first 2.2s draw the same pixels for a hit and a miss. Colours come from
    `--art-good` (teal), `--art-evil` (coral, never pink) and `--art-charm`
    (gold). Under reduced motion the scene shows the branch's final frame,
    still. If WebGL is lost, the Reload notice replaces the room, as on
    every room screen.
  - _Draw calls._ Each pine is one mesh with vertex colours (its trunk and
    three tiers merged), so the treeline in the wide end shot costs one call
    a tree. `e2e/scene-cost-budget.json` records `ending_peak`, the most calls
    and the most triangles in any frame of a hit or a miss, at 5, 7 and 10
    seats. The `?stats=1` readout carries them as `busiest` (each its own
    maximum since the last readout).
- **Tuning values.** Values that were hardcoded are tokens at their old
  values, in the "Tuning values" block of `src/styles/tokens.css`: Fraunces SOFT and
  WONK, display, eyebrow, button and label weights and tracking, panel
  opacity, highlight and border, fire and star glow, sky gradient stops,
  star and cloud visibility, horizon height, and every ambient animation
  duration with one `--ambient-tempo` multiplier.

## Known gaps

- The not-found page (an unknown address, or a malformed room code) is drawn by the root route, outside `AppShell`: it has Starlit's colours and fonts but no sky.
- The real room is flat. The 3D lobby on the shared stage, and the camera flight from the landing into it, are Phase 1.
- Built and looked at with the 7-player mock only. The table seats 5 to 10, but other counts have not been viewed in the game screens.
- Screens not designed yet: Lady of the Lake, assassination, game over, the table as seen by someone who is not the leader or not on the team, a rejected vote, and error or reconnecting states.
- The disabled Fail card with "Good players can only play Success" (required by the brief) tells anyone looking over a shoulder that the player is Good. The real game should think about this, for example by keeping both cards behind a hold.
- On a 1440 by 900 window the quest-card and quest-result steps are 945px and 923px tall, so they scroll slightly. The other table steps, the lobby, the role screen and the landing fit exactly.
- On a phone the 3D table's open space is about 210 to 280px tall between the header and the sheet, so figures are small and seven tags crowd. Picking by the Team list is the dependable way there.
- The 3D table's frame rate was not measured, on a laptop or a phone.
- Bright sparkle stars in the fixed sky can pass behind a page title while scrolling. They are a few pixels wide and titles stay readable, but text that must be guaranteed sits on a panel.
- With three start blockers at once (someone away, someone not ready, too many Evil roles) the sticky bar in the lobby is about 190px tall on a phone. It still works, but a long list of reasons should probably collapse to the first one plus "and 2 more".
- The sounds were picked by ear from rendered studies, and the game's cues were checked against those renders by measurement. How they sound on a phone speaker, and the mix of overlapping cues in a real game, still need a listen.
- Motion was checked in headless Chromium (video and still frames). Not yet on a real phone, in Safari, or on a slow device: the result sequence animates about twenty elements at once.
- The real screens for the assassination, the end of the game and a lost connection do not exist yet.
- A page's entrance replays every time it is opened. The game should animate on changes in the room view, not on page open.
- Checked in Chromium through Playwright only. Not yet checked on a real phone, in Safari, with the on-screen keyboard open over the sticky bar, or with a screen reader.
- The sky is about 430 SVG circles with around 90 animating opacity. It was smooth on a laptop; it has not been profiled on a low-end phone.
