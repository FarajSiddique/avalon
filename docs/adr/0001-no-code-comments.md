# No code comments

Code in this repo carries no comments. A comment either repeats the code
(tautology), outlives it (stale), excuses a hack that then spreads (excuse),
or records a decision. Decisions live here in `docs/adr/`, where they are
read on purpose and kept up to date. Everything else is said in code: names,
types and tests. A hack gets a GitHub issue, not a comment.

The only comments allowed are tool directives: `oxlint-disable` (which names
the rule and gives a reason after `--`), `@ts-expect-error`, `/// <reference>`,
`@__PURE__`, `@vite-ignore`, `@vitest-environment`, `prettier-ignore`,
shellcheck and YAML language server hints, and template-literal language tags
such as `/* glsl */`. The full list is `isDirective` in
`scripts/lib/comments.mjs`.

`no-empty` allows an empty `catch {}`. Its default wants a comment inside, which
the ban forbids. An empty catch means the failure is deliberately ignored
(storage blocked, audio unavailable, a server not up yet); where the reason is
not obvious, it is in the area's ADR.

## Enforcement

- `comments/no-comments` (a local oxlint plugin in
  `scripts/lint/comments-plugin.mjs`) covers every file oxlint lints.
- `pnpm comments:check` (`scripts/comments.mjs check`, part of `pnpm lint`)
  covers CSS, `wrangler.jsonc`, workflow YAML, the git hook and `.gitignore`.
- Both read `comments-baseline.json`, a per-file count of the comments that
  were still there when the ban started. The baseline is a ratchet: a file
  may not go above its count, and when a file goes below it, lint fails until
  `pnpm comments:ratchet` lowers the count. `ratchet` only ever lowers counts
  and never adds files, so a raised count in review is a red flag.
- `/delete-comment` (`.claude/skills/delete-comment`) repeats the clean-up.

## Considered options

- **Ban only some kinds** (for example `no-warning-comments` for TODOs).
  Rejected: the hard part is telling a decision from an excuse, and a partial
  ban leaves that judgement in every review.
- **Delete everything in one pass with no baseline.** Rejected: a few
  comments guard real decisions that still need an ADR, so the ban had to
  land before the last of them was moved.
- **Bruno `docs { }` blocks** are Bruno's request documentation, not code
  comments, and stay.
