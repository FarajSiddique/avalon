/**
 * Which screenshot groups a pull request's changed files affect. CI's
 * evidence job runs only those groups (`scripts/evidence-select.mjs`);
 * `pnpm screenshots` still runs every group.
 *
 * A group is a Playwright tag on tests in `e2e/*.shots.ts`. A changed file
 * that matches:
 * - a glob in `ALL` runs every group (shared look, helpers, tooling);
 * - a glob of one or more groups runs those groups;
 * - nothing, but sits under `src/components`, `src/routes` (not `api`) or `src/styles`,
 *   runs every group (better too many screenshots than a missed screen);
 * - nothing else runs no group (server, docs).
 * Unit tests (`*.test.*`) never run a group.
 *
 * To add a screen: tag its test, for example
 * `test.describe("night 390", { tag: "@4c-night" }, ...)`, and add
 * `"@4c-night": [its shots file, the files that draw it]` below. List a file
 * under every group whose screens show it. `evidence-select.test.mjs` fails
 * if a test has no group, or a group here has no test.
 *
 * Globs: `*` matches within one folder, `**` across folders, and `{a,b}`
 * either name.
 */

/** Files every screen depends on. */
export const ALL: ReadonlyArray<string> = [
  "src/styles/**",
  "src/components/ui/**",
  "src/components/stage/**",
  "src/components/art/**",
  "src/components/three/*.ts",
  "src/components/three/scenes/star-table*.ts",
  // Shown by name on almost every screen.
  "src/components/lobby/{names,alignment-tag,disclosure}.{ts,tsx}",
  "src/client/**",
  "src/shared/**",
  "src/routes/__root.tsx",
  "src/routes/_app/route.tsx",
  "src/router.tsx",
  "src/routeTree.gen.ts",
  "public/**",
  "e2e/room-helpers.ts",
  "e2e/no-webgl.ts",
  "e2e/evidence-map.ts",
  "scripts/evidence-select.mjs",
  "playwright.config.ts",
  "vite.config.ts",
  "package.json",
  "pnpm-lock.yaml",
  ".github/workflows/ci.yml",
];

/**
 * The table every game screen stands on, from the role card on: its shell,
 * its scene, and team building with the vote history (3a's first table
 * screen already shows both). The Starlit prototype draws its table steps
 * with the same shell and scene.
 */
const TABLE = [
  "src/components/room/game-screen.tsx",
  "src/components/role/role-peek.tsx",
  "src/components/table/{table-screen,table-shell,holding-panel,scoreboard,quest-track,team-list,vote-history,locked-note}.tsx",
  "src/components/table/{game-words,summaries,timelines,use-table-players,use-sheet,use-table-reveal,use-leader-draft}.ts",
  "src/components/table/table-stage.css",
  "src/components/three/scenes/table-*.ts",
];

/** The vote reveal. */
const VOTE = [
  "src/components/table/vote-reveal-card.tsx",
  "src/components/table/use-vote-reveal.ts",
];

/** Each group's tag, and the files its screens show. */
export const GROUPS = {
  "@landing": [
    "e2e/app.shots.ts",
    "src/components/landing/**",
    "src/routes/_app/index.tsx",
  ],
  "@room": [
    "e2e/app.shots.ts",
    "src/components/lobby/**",
    "src/components/room/**",
    "src/routes/_app/room.$code.tsx",
  ],
  "@3a-role": [
    "e2e/game.shots.ts",
    "e2e/game-capture.ts",
    "src/components/role/**",
    ...TABLE,
  ],
  "@3b-vote": ["e2e/vote.shots.ts", "e2e/game-capture.ts", ...TABLE, ...VOTE],
  "@3c-quest": [
    "e2e/quest.shots.ts",
    "e2e/quest-table.ts",
    "e2e/game-capture.ts",
    ...TABLE,
    ...VOTE,
    "src/components/table/{quest-hand-panel,quest-reveal-card,played-cards}.tsx",
    "src/components/table/{quest-cards,use-quest-hand}.ts",
  ],
  // The Starlit prototype draws its screens with some of the real ones.
  "@design": [
    "e2e/design.shots.ts",
    "src/routes/design/**",
    "src/design/**",
    "src/components/landing/**",
    "src/components/lobby/**",
    "src/components/role/{role-face,sky-card}.tsx",
    ...TABLE,
    "src/components/table/quest-hand-panel.tsx",
    "src/components/table/{quest-cards,use-quest-hand}.ts",
  ],
} satisfies Record<string, ReadonlyArray<string>>;
