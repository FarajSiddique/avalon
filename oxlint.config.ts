import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

const effectHooks = ["useEffect", "useLayoutEffect", "useInsertionEffect"];

const noEffectsMessage =
  "Effects are banned. Use useSyncExternalStore or a zustand store for subscriptions, a ref callback with cleanup for DOM work, or an event handler.";

const noEffects = [
  { name: "react", importNames: effectHooks, message: noEffectsMessage },
];

const noEffectProperties = effectHooks.map((property) => ({
  object: "React",
  property,
  message: noEffectsMessage,
}));

const noMathRandom = {
  object: "Math",
  property: "random",
  message:
    "Game and room logic take randomness from the injected Rng or from crypto, never Math.random.",
};

const noServerImports = [
  {
    group: ["@/server", "@/server/*", "**/server/room/*", "cloudflare:*"],
    message:
      "Browser code must not import server code. Talk to the room through @/client and @/shared/protocol, or call a server function in @/functions.",
  },
];

const sharedIsPure = [
  {
    group: [
      "@/server/*",
      "@/client/*",
      "@/components/*",
      "@/functions/*",
      "@/routes/*",
      "@tanstack/*",
      "react",
      "react-dom",
      "node:*",
      "cloudflare:*",
    ],
    message:
      "src/shared is plain TypeScript used by both sides. It may only import zod and other src/shared files.",
  },
];

export default defineConfig({
  ...cloudflare,
  jsPlugins: [
    ...(cloudflare.jsPlugins ?? []),
    { name: "@stylistic", specifier: "@stylistic/eslint-plugin" },
    { name: "comments", specifier: "./scripts/lint/comments-plugin.mjs" },
    { name: "e2e", specifier: "./scripts/lint/e2e-plugin.mjs" },
  ],
  ignorePatterns: [
    ...(cloudflare.ignorePatterns ?? []),
    "dist/**",
    ".wrangler/**",
    ".tanstack/**",
    "src/routeTree.gen.ts",
    "worker-configuration.d.ts",
    "playwright-report/**",
    "test-results/**",
  ],
  rules: {
    ...cloudflare.rules,

    "comments/no-comments": "error",
    "no-empty": ["error", { allowEmptyCatch: true }],
    "typescript/no-explicit-any": "error",
    "typescript/consistent-type-imports": [
      "error",
      { fixStyle: "inline-type-imports" },
    ],
    "import/consistent-type-specifier-style": "off",

    "no-console": ["error", { allow: ["error", "warn"] }],

    "no-restricted-imports": ["error", { paths: noEffects }],
    "no-restricted-properties": ["error", ...noEffectProperties],

    "import/no-default-export": "error",
    "unicorn/filename-case": ["error", { case: "kebabCase" }],

    "@stylistic/padding-line-between-statements": [
      "error",
      { blankLine: "always", prev: "*", next: "return" },
      { blankLine: "always", prev: ["const", "let"], next: "*" },
      { blankLine: "any", prev: ["const", "let"], next: ["const", "let"] },
      {
        blankLine: "always",
        prev: "*",
        next: ["multiline-block-like", "function", "class"],
      },
      {
        blankLine: "always",
        prev: ["multiline-block-like", "function", "class"],
        next: "*",
      },
    ],
    "@stylistic/lines-between-class-members": [
      "error",
      "always",
      { exceptAfterSingleLine: true },
    ],
  },
  overrides: [
    ...(cloudflare.overrides ?? []),
    {
      files: ["src/routes/**", "src/components/**", "src/client/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: noEffects, patterns: noServerImports },
        ],
      },
    },
    {
      files: ["src/routes/api/**"],
      rules: { "no-restricted-imports": ["error", { paths: noEffects }] },
    },
    {
      files: ["src/server/**", "src/shared/**"],
      rules: {
        "no-restricted-properties": [
          "error",
          ...noEffectProperties,
          noMathRandom,
        ],
      },
    },
    {
      files: ["src/shared/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: noEffects, patterns: sharedIsPure },
        ],
      },
    },
    {
      files: ["src/routes/**"],
      rules: { "typescript/only-throw-error": "off" },
    },
    {
      files: ["**/*.{test,spec,e2e,shots}.{ts,tsx}", "e2e/**"],
      rules: { "typescript/no-explicit-any": "error" },
    },
    {
      files: [
        "*.config.ts",
        "*.config.mts",
        "src/server.ts",
        "scripts/lint/*.mjs",
      ],
      rules: { "import/no-default-export": "off" },
    },
    {
      files: ["scripts/**", "e2e/**", "*.config.ts", "*.config.mts"],
      rules: { "no-console": "off" },
    },
    {
      files: ["e2e/**"],
      rules: {
        "e2e/no-clock-run-for": "error",
        "e2e/no-timer-promise": "error",
      },
    },
    {
      files: ["e2e/**/*.e2e.ts"],
      rules: {
        "no-restricted-properties": [
          "error",
          ...noEffectProperties,
          {
            object: "browser",
            property: "newContext",
            message:
              "Open a player with newPlayer from e2e/room-helpers.ts and close them with closePlayers in afterEach. A context closed only at the bottom of a test stays open when an assertion fails.",
          },
        ],
      },
    },
  ],
});
