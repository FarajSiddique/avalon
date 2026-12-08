# Comment classification brief

Repo root: the current working directory (Avalon, a real-time multiplayer game: TanStack Start + Cloudflare Worker + Durable Objects, three.js scene, Playwright tests). Read CLAUDE.md first. `docs/architecture.md` and `docs/design-system.md` hold the existing design docs.

We are deleting every code comment. Your job is ONLY to classify. Do NOT edit any repo file. Do not run git commands that change state.

## Input

A JSON array of comment blocks: `{ id: "path:line", lines: "start-end", directive, text }`. Consecutive `//` lines are already merged into one block. Read each WHOLE file the comments are in (not just the line) so you judge the comment against the code around it.

## Categories (pick exactly one per block)

- `tautology`: repeats what the code, names or types already say. JSDoc that restates a function name or param types. Section headers. "Increment the counter".
- `stale`: references code, files, docs sections, phases, behaviour or plans that no longer exist or are no longer true. You MUST prove it: give evidence (e.g. "grep for `fooBar` finds nothing", "docs/architecture.md has no section X", "the code now does Y"). Without proof, it is not stale.
- `excuse`: the comment explains away a hack, workaround, magic number, cast, duplicated logic, timing fudge, "for now", "until X", "the one exception", "not ideal but", a test sleep or retry, a known limitation left in place, a lint-disable justified by a type workaround. The code it guards should be fixed. Only pick this if there is a real, nameable fix. Write the issue.
- `decision`: documents an important, non-obvious choice among real alternatives, with a reason the code cannot show (a constraint, a platform quirk, a security/secrecy rule, a measured trade-off, a browser bug, why NOT the obvious approach). If deleting it would let the next engineer "fix" the code into a bug, it is a decision. A decision that docs/architecture.md already records verbatim is still `decision`, but set `inArchitectureDoc` to the section heading.
- `directive`: ONLY for blocks with `directive: true` (oxlint-disable, @ts-expect-error, etc.). They stay in code. Still judge the reason after `--`: if the reason excuses a workaround that has a real fix, add an `excuse` object.

Be strict: most comments are tautology. Do not upgrade a comment to `decision` just because it is well written; it must carry a WHY that the code cannot show.

## Output

Write a JSON array to the output path you are given, one object per input block, same order, every id exactly once:

```json
{
  "id": "src/x.ts:12",
  "category": "tautology|stale|excuse|decision|directive",
  "delete": true,
  "why": "one short sentence justifying the category",
  "evidence": "stale only: the proof",
  "theme": "decision only: one of the theme slugs below",
  "decision": "decision only: the decision restated as a self-contained sentence or two (what was chosen, over what, and why), naming the file/symbol so an ADR reader can find it",
  "inArchitectureDoc": "decision only, optional: architecture.md heading that already records it",
  "excuse": {
    "title": "imperative issue title naming the symbol",
    "problem": "what the hack is and why it is a hack",
    "fix": "the proper fix",
    "symbol": "function/component/file the hack lives in",
    "quote": "the comment text"
  }
}
```

`delete` is true for every category except `directive` (false).

Theme slugs: `room-durable-object` (persistence, alarms, sockets, hibernation, restarts), `game-rules` (reducer, rule interpretations, roles, Rng), `secrecy-and-projection` (projectView, what a client may see, reveals), `protocol-and-validation` (messages, zod, schemas, server functions), `client-state-and-connection` (stores, reconnect, seat token, hydration, no-effects patterns), `three-scene` (three.js engine, WebGL, performance, fallbacks, scene composition), `motion-and-reveal-ui` (animation, timing, reduced motion, hold-to-reveal, sound), `design-system` (tokens, CSS, typography, colour, contrast, layout), `accessibility` (a11y, touch targets, screen readers, focus), `routing-and-ssr` (TanStack routes, SSR, loaders, links), `testing` (e2e and unit test strategy, flakiness choices, screenshot runs), `tooling-and-ci` (lint, build, vite, wrangler, workflows, scripts, git hooks), `other`.

When done, reply with only: counts per category, and the 3 decisions you think are most important (one line each).
