# Starlit Vale in code

How the design system (tokens, component classes, fonts, art) is wired into the code. The principle is that every layer can be adjusted from the one above it without fighting it: utilities over component classes, animation beside placement, overlays above anything that could clip them.

## Decisions

- **Three token layers.** Primitives, the semantic contract read by `@theme`, then component tokens, all on `:root`; components use the utilities or `var(--token)`, never primitives. `src/styles/tokens.css`. See [Palette](../design-system.md#palette).
- **Component classes in the `components` cascade layer.** The `.sl-*` classes live in that layer so the Tailwind utilities in `.tsx` files can still override them. `src/styles/components.css`.
- **Fraunces with every axis.** Loaded from Fontsource's full cut, because the theme sets `SOFT` and `WONK`. `src/styles/fonts.css`. See [Fonts](../design-system.md#fonts).
- **An animation never writes the property that places its element.** `Cloud` puts `className` on its inner group because the outer group carries the placement `transform`, which a drift animation on the same element would override; the phone sheet slides with the individual `translate` property, not `transform`, so its arrival animation does not fight it. `src/components/art/cloud.tsx` (`Cloud`), `src/components/table/table-stage.css` (`.sl-sheet`).
- **The role card opens in the app shell.** `RolePeek` mounts its card in the `[data-app-shell]` host, over the whole scene but outside any header or panel, so no ancestor can clip or move it. `src/components/role/role-peek.tsx` (`RolePeek`).
- **Muted text at the page bottom sits on a panel.** The hills and clouds behind the bottom of the page are too light for muted text, so the connection status there is drawn on `sl-panel`. `src/components/room/connection-status.tsx` (`ConnectionStatus`), `src/components/room/room-screen.tsx` (`RoomSession`).
- **The sound switch sits in the bar's empty end.** Under the prototype bar on a phone, inside its empty right end on wider screens. During a game the game menu holds it instead (ADR 0017). `src/styles/motion.css` (`.sl-soundtoggle`). See [Design](../design-system.md#design).
- **Layout shift is measured with reduced motion.** On a phone the landing hero is a band in the flow, and the panel's 8px rise would count as a shift, so the test runs with reduced motion: any jump left means the band's space was not reserved. `e2e/shell.e2e.ts` ("measuring layout on a phone").
- **Stable looks for existing seat ids.** The two newer avatar traits use a second hash mix, so the first three traits keep the looks they already had for every existing player id. `src/shared/avatar.ts` (`avatarFor`).
