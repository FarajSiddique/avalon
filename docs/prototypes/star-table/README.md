# Star Table showcase

This prototype explores an ending for the last guess. The seven seats and roles are scripted. It has no room connection and never receives live game state.

**[Watch both endings](./both-endings.webm)** or try the interactive version. On the PR preview, append `/prototypes/star-table/` to the site address. You can also download [the standalone page](../../../public/prototypes/star-table/index.html) and open it in Chrome with WebGL 2 enabled.

1. Use **Meet the players** to look around. The arrow keys cycle through the portraits. Escape returns to the table.
2. Choose Mira and hold **Name Mira as Merlin** for one second. Try Tobias to see the other outcome. Sound is optional.
3. Use **Replay**, **Choose again**, or **See the other ending** to compare. Reduced motion jumps to the result.

| Scene                 | Desktop                        | Phone                        |
| --------------------- | ------------------------------ | ---------------------------- |
| The Assassin's choice | [1440 px](./table-1440.jpg)    | [390 px](./table-390.jpg)    |
| Player portrait       | [1440 px](./portrait-1440.jpg) | [390 px](./portrait-390.jpg) |
| Merlin found          | [1440 px](./evil-1440.jpg)     | [390 px](./evil-390.jpg)     |
| Merlin survives       | [1440 px](./good-1440.jpg)     | [390 px](./good-390.jpg)     |

## What to review

- Can you still recognize each player's look from the overhead camera? Check the cloak hems, emblems, expressions and headwear up close.
- Does the lantern light draw attention to the table? Are the seats easy to pick against the trees and distant keep?
- Does the suspense last long enough? Both guesses begin with a travelling star. One breaks Merlin's halo under an eclipse. The other rebounds from a shield and reveals Merlin in a burst of light.

The recording uses the scene with captions, sound and the controls hidden. The standalone page includes the interactive controls.

## Source reference

The [source patch](./source.patch) captures the prototype against `3ad7ccd8d49ba018361534bb47625575f7a5df0f`. Its paths refer to an isolated copy. The PR does not apply it to the app.

| Area                                                | Files inside the patch                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Cast, mock game view and preview actions            | `src/preview.tsx`, `src/director.ts`, `src/preview.css`                                        |
| Faces, accessories, gestures and materials          | `src/components/three/avatar.ts`, `src/magic.ts`                                               |
| Lanterns, plants, castle, lights, terrain and table | `src/meadow.ts`, `src/components/three/scenes/star-table*.ts`, `src/components/three/props.ts` |
| Camera, effects and timing                          | `src/magic.ts`, `src/components/three/engine.ts`, `src/components/three/scenes/table-shots.ts` |
| Selection and result panel                          | `src/components/table/end-screen.tsx`, `src/components/table/table-shell.tsx`                  |

To rebuild the experiment in a disposable folder, run the following from this branch after installing the locked dependencies. The checked-in showcase also embeds third-party notices.

```sh
repo=$(pwd)
scratch=$(mktemp -d)
git archive 3ad7ccd8d49ba018361534bb47625575f7a5df0f src | tar -x -C "$scratch"
cd "$scratch"
git apply "$repo/docs/prototypes/star-table/source.patch"
ln -s "$repo/node_modules" node_modules
cp node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2 display.woff2
cp node_modules/@fontsource-variable/nunito-sans/files/nunito-sans-latin-wght-normal.woff2 body.woff2
node node_modules/vite/bin/vite.js build --config prototype.config.mjs --configLoader runner
node bundle.cjs
```

Open `Avalon-3D.html` in the scratch folder. The fixed identities, seven-seat layout, browser-local animation clock and scripted outcomes are demo shortcuts. A production implementation must keep the room authoritative and wait for the viewer's permitted game-over data before revealing the outcome.
