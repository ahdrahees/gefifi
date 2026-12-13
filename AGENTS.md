# AGENTS.md — V2 Demo Repo Contract (Track 1 active)

This repo is on **Track 1: V2 contractor demo**. Track 2 (V3 rewrite) is parked.

## Read order

1. `docs/demo/DEMO-PLAN.md` — the active plan. Start here.
2. The code in the area you are about to change.

Do not load `docs/plan/made-by-opencode/` by default. Those 10 V3 files are parked reference for Track 2 only. Load one only when the task explicitly says `Track 2`.

## Hard rules

- Reuse the V2 stack: SvelteKit, Express routes in `backend/src/routes/`, Firestore, Python ADK in `agents/build_assist_agent/`. No new framework, DB, or auth provider without a written decision.
- Every mutation goes through an Express route with `authenticateToken`. No direct DB writes from UI or agent. Agent produces drafts; a human confirms before publish/accept/sign.
- No secrets, Aadhaar, or real PII in prompts, logs, tests, or commits.
- Small slices, tests with the change, demo after each slice.
- V3 hard rules (`docs/plan/made-by-opencode/AGENTS.md`) do not apply here — that file is a template for the future `gefifi-v3` repo.

## Change hygiene

- Never run a repo-wide formatter (`bun run format`, `prettier --write .`) while preparing a PR; format only the files you changed.
- Before committing, run `git status`; stage explicit paths; check `git diff --cached --stat`. Leave unrelated changes and other sessions' work untouched.

## Validation

- Backend: `cd backend && bun x tsc --noEmit && bun test`
- Frontend: `bun run check && bun run test && bun run build`
- Add regression tests with each fix. A green Cloudflare upload is not a deploy check.

## Ship and merge

For a finished slice that the user explicitly asks you to ship, this is standing authorization to commit, push, and open the PR. Otherwise leave changes unstaged.

1. Rebase on `main`, commit, push, open the PR with `gh`.
2. Greptile and CodeRabbit are advisory; validate every finding against current code before editing.
3. Push fixes until no blocking findings remain, then run validation and the merge gate.
4. Never merge without an explicit request.

Use the `pr-review` skill for reviewer fallback, OCR scoring, and merge mechanics.

## Merge readiness

Merge only when tests/type-check/build pass, deployment checks are green, no blocking review findings remain, the latest unreviewed delta scores 4/5+ on the local gate with no high/critical blockers (or the user accepts an exception), and the user explicitly asks.

## Deploy checks

- A green Cloudflare Pages build only proves the upload succeeded. After any hosting or routing change, follow redirects on the deployment URL for `/`, `/home`, `/privacy`, `/terms`, `/sitemap.xml`, `/robots.txt`, `/manifest.json`, and `/sw.js`; every request must end at `200`, never a loop.
- Cloudflare Pages applies `_redirects` before static assets and redirects `.html` to extensionless URLs. Never add `/* /200.html 200`; keep the SPA fallback in `functions/[[path]].js` and exclude static assets in `_routes.json`.

## Browser profiles for live QA on Browser

- Customer: `chrome-oma`; second customer session: `chrome-starlit`.
- Supplier: `chrome-oma-2`; switch to the expert account in the Google chooser and restore supplier afterward.

## Stop and ask

Ambiguous spec, unclear permission, new dependency, destructive change, or anything beyond contract draft. Stop, do not guess.
