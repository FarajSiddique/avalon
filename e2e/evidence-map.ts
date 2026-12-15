export const ALL: ReadonlyArray<string> = [
  "src/styles/**",
  "src/components/ui/**",
  "src/components/stage/**",
  "src/components/art/**",
  "src/components/three/*.ts",
  "src/components/three/scenes/star-table*.ts",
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

const TABLE = [
  "src/components/room/game-screen.tsx",
  "src/components/role/role-peek.tsx",
  "src/components/table/{table-screen,table-shell,scoreboard,quest-track,team-list,vote-history,locked-note,panel-fold-bar}.tsx",
  "src/components/table/{game-words,summaries,timelines,use-table-players,use-sheet,use-table-reveal,use-leader-draft,use-panel-fold}.ts",
  "src/components/table/{table-stage,panel-fold-bar}.css",
  "src/components/three/scenes/table-*.ts",
];

const VOTE = [
  "src/components/table/vote-reveal-card.tsx",
  "src/components/table/use-vote-reveal.ts",
];

const TIMER = [
  "e2e/timer.shots.ts",
  "e2e/lady-table.ts",
  "e2e/game-capture.ts",
  ...TABLE,
  ...VOTE,
  "src/components/lobby/{lobby-screen,host-settings,turn-timer-setting}.tsx",
  "src/components/lobby/summaries.ts",
  "src/components/table/{quest-hand-panel,quest-reveal-card,turn-timer,timeout-notice,timed-out-mark}.tsx",
  "src/components/table/{timer-words,history-rows,use-quest-hand}.ts",
  "src/components/table/turn-timer.css",
];

const ENDING = [
  "e2e/end.shots.ts",
  "e2e/mock-room.ts",
  "src/components/table/table-fixtures.ts",
  "e2e/quest-table.ts",
  "e2e/game-capture.ts",
  ...TABLE,
  "src/components/table/{end-screen,candidate-list,hold-confirm-button,ending-sky,game-over-panel}.tsx",
  "src/components/table/end-words.ts",
];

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
    "src/components/table/{end-screen,ending-sky,game-over-panel}.tsx",
    "src/components/table/end-words.ts",
  ],
  "@3b-vote": [
    "e2e/vote.shots.ts",
    "e2e/panel-fold.shots.ts",
    "e2e/game-capture.ts",
    ...TABLE,
    ...VOTE,
  ],
  "@3c-quest": [
    "e2e/quest.shots.ts",
    "e2e/quest-table.ts",
    "e2e/game-capture.ts",
    ...TABLE,
    ...VOTE,
    "src/components/table/{quest-hand-panel,quest-reveal-card,played-cards}.tsx",
    "src/components/table/{quest-cards,use-quest-hand}.ts",
  ],
  "@3d-ten": [
    "e2e/ten-seats.shots.ts",
    "e2e/game-capture.ts",
    ...TABLE,
    ...VOTE,
    "src/components/table/quest-hand-panel.tsx",
    "src/components/table/use-quest-hand.ts",
  ],
  "@3e-long-names": [
    "e2e/long-names.shots.ts",
    "e2e/long-table.shots.ts",
    "e2e/long-table.ts",
    "e2e/game-capture.ts",
    "src/components/role/**",
    ...TABLE,
    "src/components/table/{candidate-list,cut-text}.tsx",
    "src/components/table/cut-names.ts",
  ],
  "@4c-end": ENDING,
  "@4c-end-more": ENDING,
  "@4c-charm": ENDING,
  "@5c-lady": [
    "e2e/lady.shots.ts",
    "e2e/lady-table.ts",
    "e2e/quest-table.ts",
    "e2e/game-capture.ts",
    ...TABLE,
    "src/components/table/{end-screen,hold-confirm-button}.tsx",
    "src/components/table/lady-*.{ts,tsx}",
    "src/components/table/use-lady-pick.ts",
  ],
  "@stats": [
    "e2e/stats.shots.ts",
    "e2e/scene-stats.ts",
    "src/components/stage/stats-overlay.tsx",
    "src/client/scene-stats.ts",
  ],
  "@8-recovery": [
    "e2e/recovery.shots.ts",
    "e2e/lose-context.ts",
    "e2e/mock-room.ts",
    "src/components/table/table-fixtures.ts",
    "src/components/table/{end-screen,game-over-panel}.tsx",
  ],
  "@199-lighting": [
    "e2e/lighting.shots.ts",
    "e2e/lose-context.ts",
    "src/components/three/scene-settings.ts",
  ],
  "@7-timer": TIMER,
  "@7-timeout": TIMER,
  "@201-finish": [
    "e2e/finish.shots.ts",
    "e2e/quest-table.ts",
    "e2e/game-capture.ts",
    "src/components/three/scenes/{round-table,table-patterns}.ts",
  ],
} satisfies Record<string, ReadonlyArray<string>>;

export const GAME_GROUPS: ReadonlyArray<keyof typeof GROUPS> = [
  "@3a-role",
  "@3b-vote",
  "@3c-quest",
  "@4c-end",
  "@4c-end-more",
  "@4c-charm",
  "@5c-lady",
  "@7-timer",
  "@7-timeout",
  "@201-finish",
];

export const WIDTHS = [390, 1440] as const;
