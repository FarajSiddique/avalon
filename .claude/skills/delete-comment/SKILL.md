---
name: delete-comment
description: Audit and delete code comments in this repo. Classifies each comment as tautology, stale, excuse or decision record, deletes them, files issues for excuses, moves decisions into docs/adr, and ratchets comments-baseline.json down. Use when asked to delete, audit or clean up comments, or when comments-baseline.json still lists files.
---

# /delete-comment

Comments are banned (`docs/adr/0001-no-code-comments.md`). This skill moves the
codebase toward zero. Run it on the whole repo, or pass paths to scope it
(`/delete-comment src/server`).

Everything below runs from the repo root on a branch off an up-to-date `main`.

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
- **A sample of `tautology`**, about one in ten. Look for a hidden decision.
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
node scripts/comments.mjs verify main
```

`strip` takes an array of `{ id, delete }`, removes the marked blocks (and the
braces of a JSX `{/* */}`) and never touches directives. `verify` proves every
changed file differs from `main` only in comments and whitespace (TypeScript
compares emitted JavaScript; other files compare text). If it fails, find out
why before going on.

Then run `pnpm lint`. Deleting a comment can leave code a rule now rejects,
or a file whose only remaining comment was a block's whole body. Fix the code,
never by adding a comment back. (`no-empty` already allows an empty `catch {}`
for this reason.)

The git hook file is not formatted by Prettier: check it by eye.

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
