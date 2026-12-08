# Tooling and CI

GitHub Actions builds, tests, previews and deploys; scripts measure the live Worker; oxlint enforces the house style. The principle: untrusted pull request code never holds a write token, and tooling reads machine output rather than trusting what a tool prints for people.

## Decisions

- **Read-only workflow, one write scope per job.** `ci.yml` is read-only by default (deploy uses Cloudflare's token). Only `evidence-publish` (`contents: write`) and `evidence-comment` (`pull-requests: write`) add a permission, one each, and neither checks out or runs the pull request's code. `.github/workflows/ci.yml` (`permissions`, `evidence-publish`, `evidence-comment`).
- **Evidence on an orphan branch.** `evidence-publish` writes PR evidence to the `ci-evidence` branch (no shared history with `main`) under `pr-<N>/<short sha>/`, so the comment can show it inline. It takes only the expected flat file names from the artifact and writes them with git plumbing, and each push replaces the branch with one parentless commit so old binaries do not pile up. Fork pull requests are skipped. `.github/workflows/ci.yml` (`evidence-publish`).
- **One edited evidence comment.** `evidence-comment` posts the evidence in a single comment, edited on every push, and checks out nothing. `.github/workflows/ci.yml` (`evidence-comment`).
- **Preview URL from Wrangler's output file.** Wrangler prints notices on stdout even with `--json`, so the address is read with `jq` from the ndjson file at `WRANGLER_OUTPUT_FILE_PATH`. `.github/workflows/preview.yml` (`preview`).
- **Cleanup checks who opened the PR.** `github.actor` on close is a person even for a Dependabot pull request, so cleanup checks the opener: Dependabot PRs never got a preview to delete. `.github/workflows/preview.yml` (`cleanup`).
- **Preview bindings repeated.** `wrangler.jsonc` (`previews`). See [Deployment](../architecture.md#deployment).
- **CPU check paces its requests and fails on thin data.** `wrangler tail` drops events that arrive faster than about one a second (a burst of about ten gets through, then it goes quiet), so requests are spaced `--interval-ms` apart (default 1 s). Each request reads the whole body so the Worker finishes before the next starts, and too few samples exits 2, a failure, never a pass. `wrangler tail` runs in its own process group so stopping it also stops the wrangler child under pnpm. `scripts/cpu-check.mjs` (`hit`, `tail`).
- **Inline type imports.** The preset's `import/consistent-type-specifier-style` (prefer top-level) is off because it fights the `inline-type-imports` autofix the repo uses. `oxlint.config.ts`.
- **Routes may throw non-Errors.** `typescript/only-throw-error` is off in `src/routes/**` because TanStack Router stops a load by throwing `redirect()` or `notFound()`, which are not `Error` objects by design. `oxlint.config.ts`.
- **Default exports for config files.** Config files and the Worker entry may default-export because the tools that load them require it. `oxlint.config.ts`.
