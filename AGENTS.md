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

## Ship loop

For a finished slice, run this straight through without asking at each step:

1. Rebase on `main`, commit, push a feature branch, open a PR with `gh`.
2. Wait for the Greptile review, then read every comment it left.
3. Fix real findings in a new commit; reply to false positives with one line each.
4. Push and wait for the re-review. Repeat until Greptile reports it is safe to merge.
5. Stop: report the PR link and Greptile's verdict. Never merge without being asked.

## Deploy checks

- A green Cloudflare Pages build only proves the upload succeeded. After any hosting or routing change, follow redirects on the deployment URL for `/`, `/home`, `/privacy`, `/terms`, `/sitemap.xml`, `/robots.txt`, `/manifest.json`, and `/sw.js`; every request must end at `200`, never a loop.
- Cloudflare Pages applies `_redirects` before static assets and redirects `.html` to extensionless URLs. Never add `/* /200.html 200`; keep the SPA fallback in `functions/[[path]].js` and exclude static assets in `_routes.json`.

## Browser profiles for live QA on Browser

- Customer: `chrome-oma`; second customer session: `chrome-starlit`.
- Supplier: `chrome-oma-2`; switch to the expert account in the Google chooser and restore supplier afterward.

## Stop and ask

Ambiguous spec, unclear permission, new dependency, destructive change, or anything beyond contract draft. Stop, do not guess.
