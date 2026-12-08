---
name: delete-comment
description: Audit and delete code comments in this repo. Classifies each comment as tautology, stale, excuse or decision record, deletes them, files issues for excuses, moves decisions into docs/adr, and ratchets comments-baseline.json down. Use when asked to delete, audit or clean up comments, or when comments-baseline.json still lists files.
---

# /delete-comment

Comments are banned (`docs/adr/0001-no-code-comments.md`). This skill moves the
codebase toward zero. Run it on the whole repo, or pass paths to scope it
(`/delete-comment src/server`).

Everything below runs from the repo root on a branch off an up-to-date `main`.

## 0. Commit first

Commit or stash everything before step 1. Comment ids are `path:line`, so
`strip` must run once, on exactly the tree the inventory came from. Note the
commit (`BASE=$(git rev-parse HEAD)`): `verify` compares against it.

## 1. Inventory

```sh
node scripts/comments.mjs inventory > $SCRATCH/inventory.json
```

One entry per comment block (consecutive `//` lines merged), with an `id` of
`path:line`, the text and `directive`. It reads every tracked TS, JS, CSS,
JSONC, YAML, shell and ignore file except generated ones. Filter it to the
requested paths. `comments-baseline.json` lists the files that still have
comments, with their counts.

## 2. Classify

Split the inventory into chunks of about 200 blocks, by folder, and give each
chunk to a Sonnet subagent with `RUBRIC.md` (in this folder), its input path
and an output path. Subagents classify only; they never edit. Check that every
id has exactly one verdict.

Then review yourself:

- **Every `excuse` and `decision`.** These create issues and ADRs. Downgrade a
  "decision" that carries no reason the code cannot show.
- **Every `tautology` that gives a reason** (because, never, must, instead,
  otherwise, a browser or platform name). Classifiers that judge from the
  comment text alone miss decisions here. Sample the rest.
- **Every `stale`** has evidence (a grep, a missing doc section).

## 3. Record decisions

Group decisions by `theme`. Each theme has one ADR in `docs/adr/`
(`NNNN-slug.md`, format in the domain-modeling skill: a short title, then
what was decided and why). Add new decisions to the theme's existing ADR
rather than starting a new one; start one only for a new theme. Name the file
and symbol in each bullet so a reader can find the code. Where
`docs/architecture.md` already records the decision, link to its section
instead of repeating it.

## 4. File issues for excuses

Read `docs/agents/issue-tracker.md`. One issue per hacky implementation (merge
excuses that share a fix), titled with the symbol, with the deleted comment
quoted, the problem, the fix and the file. Label `needs-triage`. Search open
issues first (`gh issue list --search`) so you do not file a duplicate.
A directive whose reason is an excuse stays in code (the code needs it until
the fix lands) and gets an issue.

## 5. Delete

```sh
node scripts/comments.mjs strip $SCRATCH/verdicts.json
pnpm lint:fix && pnpm format
node scripts/comments.mjs verify $BASE
```

`strip` takes an array of `{ id, delete }`, removes the marked blocks (and the
braces of a JSX `{/* */}`) and never touches directives. `verify` proves every
changed file differs from `$BASE` only in comments and whitespace (TypeScript
compares emitted JavaScript; other files compare text). If it fails, find out
why before going on.

Then run `pnpm lint`. Deleting a comment can leave code a rule now rejects,
such as a block whose whole body was a comment. Fix the code, never by adding
a comment back. (`no-empty` already allows an empty `catch {}` for this
reason.)

Then `pnpm build`, and compare the built CSS and client JS in
`dist/client/assets` with a build of `$BASE` (a worktree): they should be
byte-identical, since the minifier drops comments. Tailwind scans every file's
text, `docs/` included, so ADR prose can add utilities: reword a bullet that
uses a bare utility name as an ordinary word.

`verify` cannot check non-JS files independently, and the finder sees only
full-line `#` comments. Read `git diff $BASE -- .github .githooks .gitignore
wrangler.jsonc` line by line, and look for trailing `# ...` comments by hand.

## 6. Ratchet

```sh
pnpm comments:ratchet
pnpm check
```

`ratchet` lowers each file's count in `comments-baseline.json` to what is left
and drops files at zero. It never raises a count or adds a file. Never edit
the baseline by hand to raise a count.

## 7. Report

Say how many comments were in scope, the count per category, the ADRs and
issues created, the lines removed (`git diff --shortstat main`), and what is
left in the baseline and why.
