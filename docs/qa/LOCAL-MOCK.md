# Local mock QA stack

This is the safe QA setup: **local frontend → local Express backend → Firestore
emulator → local ADK agent**. It never calls the deployed backend or your
production Firestore data.

## Topology

| Service            | Local address                              |
| ------------------ | ------------------------------------------ |
| Firestore emulator | `127.0.0.1:8080`                           |
| Storage emulator   | `127.0.0.1:9199`                           |
| Express backend    | `[::1]:3000`                               |
| ADK agent          | `127.0.0.1:8002`                           |
| Vite frontend      | `0.0.0.0:5173`                             |
| Browser QA origin  | `http://far.tail210796.ts.net:5173` → Vite |

`vite.local.config.ts` defaults to the local backend and agent:

- `LOCAL_API_TARGET=http://[::1]:3000`
- `LOCAL_AGENT_TARGET=http://127.0.0.1:8002`

The proxy strips the browser `Origin` header because the browser → Vite leg is
same-origin and the Vite → backend/agent leg is server-to-server.

## Prerequisites

- Firebase CLI (`bunx firebase-tools` works) and a Java runtime for the
  Firestore and Storage emulators.
- `bun`, the backend dependencies, and the Python ADK venv in `agents/.venv`.

## Quick start (all services)

```bash
bash scripts/run-local-dev.sh            # emulators + backend + agent + frontend
bash scripts/run-local-dev.sh --seed     # same, then reset+seed mock data
bash scripts/run-local-dev.sh --status
bash scripts/run-local-dev.sh --stop     # stops only services it started
```

Logs and PID files live in `.tmp/local-dev/`. The script skips anything already
running, so it is safe to re-run. It starts Vite with `DEV_TEST_LOGIN=1` and
uses `QA_PUBLIC_URL` (default `http://far.tail210796.ts.net:5173`) for
the public/tunnel URLs. It always starts the emulators with
`--export-on-exit=.tmp/firebase-export`, so mock data survives restarts
(`--stop` lets the emulators shut down cleanly and export).

> The direct HTTP Tailscale origin is convenient on the tailnet but is not a
> browser secure context. Agent approval confirmation and voice recording
> need HTTPS APIs; for those flows, stop the script-managed stack
> (`bash scripts/run-local-dev.sh --stop`) and restart with `QA_PUBLIC_URL`
> set to the HTTPS Tailscale proxy origin so Vite and the agent use matching
> origins.

Requirements: `bun`, Python ADK venv (`agents/.venv`), and a JRE/JDK for the
Firestore and Storage emulators (`java` on PATH). If Java is missing the script
stops with an install hint instead of starting a half-working stack. Set
`SKIP_EMULATOR=1` to start only the backend, agent, and frontend.

The manual steps below are the same sequence the script runs.

## 1. Start Firestore and Storage emulators

```bash
bunx firebase-tools emulators:start \
  --only firestore,storage \
  --project gefifi-demo-app
```

If the emulators need a JDK, install one (for example `openjdk21` on Alpine).
The emulator UI is at `http://127.0.0.1:4000`. The storage emulator holds voice
notes, so leave it running when testing chat recording and playback.

## 2. Seed mock data

```bash
cd backend
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 bun scripts/seed-local.ts
```

The seed refuses to run unless `FIRESTORE_EMULATOR_HOST` is `127.0.0.1` or
`localhost`. It clears `users`, `workRequests`, `materialRequests`, `quotes`,
`contracts`, `chats` (+ messages), `agentApprovals`, and `otpSessions`, then
writes local JWTs to:

`../.tmp/local-tokens.json`

Re-run this script at any time to reset the dataset. It never writes production
data.

Seeded coverage:

| Collection        | Count | States covered                                                                                                  |
| ----------------- | ----: | --------------------------------------------------------------------------------------------------------------- |
| Users             |    35 | Customers, experts, suppliers; active, inactive, and one incomplete profile                                     |
| Work requests     |    30 | open, in_discussion, awaiting_quotes, contracted, in_progress, completed, cancelled, closed, disputed, expired  |
| Material requests |    24 | open, quoting, ordered, contracted, completed, cancelled, expired                                               |
| Quotes            |    71 | draft, submitted, under_review, accepted, rejected, expired, revised (with parent quote)                        |
| Contracts         |    25 | draft, revision_requested, awaiting_signatures, signed, in_progress, completed, disputed, cancelled, terminated |
| Chats             |    19 | text, quote cards, file attachments, image messages                                                             |
| Messages          |    69 | Realistic back-and-forth with quote/file/image variants                                                         |
| Agent approvals   |     8 | claimed, completed, and a stale claim                                                                           |

The data includes long titles/locations, empty quote lists, linked work/material
requests, invited/interested experts and suppliers, external placeholder photos
and avatars (may not load offline), and request/quote/contract totals that are
internally consistent.

Seeded users:

| Key              | User            | Role     | Use case                      |
| ---------------- | --------------- | -------- | ----------------------------- |
| `customer`       | Ravi Menon      | Customer | Busy home, requests, chats    |
| `newCustomer`    | Anita Shah      | Customer | Empty-state home              |
| `customer2`      | Vikram Shetty   | Customer | HSR requests and contracts    |
| `customer3`      | Priya Nair      | Customer | Jayanagar requests and quotes |
| `incomplete`     | No profile yet  | Customer | Incomplete-profile states     |
| `expert`         | Ganesh Kumar    | Expert   | Waterproofing opportunities   |
| `expert2`        | Meera Rao       | Expert   | Plumbing opportunities        |
| `expert3`        | Suresh Gowda    | Expert   | Plumbing and renovation       |
| `expert4`        | Kiran Raj       | Expert   | Waterproofing and renovation  |
| `supplier`       | ARK Flooring    | Supplier | Tiles and flooring            |
| `supplier2`      | Naseem Traders  | Supplier | Cement, steel, electricals    |
| `supplier3`      | BuildMart       | Supplier | Cement and steel              |
| `inactiveExpert` | Inactive Expert | Expert   | Inactive-account edge cases   |
| `byId`           | All 35 users    | Any      | `tokens.byId['<user-id>']`    |

`newCustomer`, `incomplete`, and `inactiveExpert` are edge-case accounts; use
them to verify empty, incomplete, and inactive states.

## 3. Start the local backend

```bash
cd backend
NODE_ENV=development \
JWT_SECRET=simple-humbel-dimple-local-secret \
GCP_PROJECT_ID=gefifi-demo-app \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
STORAGE_EMULATOR_HOST=127.0.0.1:9199 \
bun src/server.ts
```

The backend listens on `localhost` (IPv6 `[::1]:3000` in this environment), which
is why the Vite target uses `http://[::1]:3000`.

`/api/auth/firebase-token` may return 500 locally because Firebase Admin is not
fully configured. That only disables realtime Firebase sign-in; the REST API,
agent, and UI work normally.

Voice notes need the storage emulator on `127.0.0.1:9199` (already set by
`STORAGE_EMULATOR_HOST`). In local dev the backend returns a same-origin
`/api/dev/voice/...` playback URL and proxies the object with emulator admin
credentials; production keeps using private GCS objects and signed URLs.

## 4. Start the local agent

```bash
QA_PUBLIC_URL="${QA_PUBLIC_URL:-http://far.tail210796.ts.net:5173}"
cd agents
API_BASE_URL='http://[::1]:3000' \
JWT_SECRET=simple-humbel-dimple-local-secret \
AGENT_ENV=production \
.venv/bin/adk web \
  --host 127.0.0.1 \
  --port 8002 \
  --allow_origins "$QA_PUBLIC_URL,http://localhost:5173,http://127.0.0.1:5173" \
  --session_service_uri sqlite://./.local-state/local-qa-session.db \
  --artifact_service_uri file://$PWD/.local-state/local-qa-artifacts \
  --log_level info
```

The agent must use the same `JWT_SECRET` as the local backend. It calls
`API_BASE_URL` for every tool, so it cannot reach production when this is set to
the local backend.

## 5. Start the frontend

```bash
QA_PUBLIC_URL="${QA_PUBLIC_URL:-http://far.tail210796.ts.net:5173}"
VITE_API_BASE_LOCAL_URL="$QA_PUBLIC_URL" \
VITE_AGENT_API_LOCAL_URL="$QA_PUBLIC_URL" \
DEV_TEST_LOGIN=1 \
bun run dev -- --config vite.local.config.ts --host 0.0.0.0 --port 5173 --strictPort
```

Open `$QA_PUBLIC_URL` (default `http://far.tail210796.ts.net:5173`).

For secure-context flows (agent approvals, voice recording), set
`QA_PUBLIC_URL` to the HTTPS Tailscale proxy origin before running the manual
agent and frontend commands, and stop/restart any already-running Vite or agent
processes so both pick up the new origin.

## 6. Sign in as a seeded user

Easiest: the **Local dev · test users** panel on `/auth/login`. It lists every
active seeded `@example.test` account; one click signs you in.

How it stays out of production:

- The panel and its dynamic import are guarded by `import.meta.env.DEV`, which
  Vite replaces with `false` in production builds; Rollup then removes the
  panel and never emits `src/lib/dev/devTestLogin.ts`.
- Token minting and the user list are implemented as a Vite dev-server
  middleware in `vite.local.config.ts` (endpoints `/__dev-test/users`,
  `/__dev-test/login`). That config is only used by `vite dev`; `vite build`
  and the Express backend never load it, so no production server route exists.
- The endpoint is opt-in: start Vite with `DEV_TEST_LOGIN=1`. Direct loopback
  clients are allowed, and so are clients in the Tailscale CGNAT range
  (`100.64.0.0/10`). A forwarded request is accepted only when the immediate
  peer is loopback **and** the first `X-Forwarded-For` hop is a Tailscale
  address (the `tailscale serve` case); public proxies and non-tailnet peers
  are refused. Keep the dev server on a private network or Tailscale and never
  expose port 5173 publicly.
- Minting reads `JWT_SECRET` from `backend/.env` and the users from the local
  Firestore emulator; it refuses anything that is not a seeded user (`local-*`
  id + `@example.test` email).
- The dev-test minter and the local backend must use the same `JWT_SECRET`.
  Either keep the value in `backend/.env` identical to the one in the backend
  command above, or start the backend without overriding `JWT_SECRET` so both
  read the same file value.

Manual fallback — read `.tmp/local-tokens.json` and set the token for the role
you want:

```js
const tokens = {/* contents of .tmp/local-tokens.json */};
localStorage.setItem('authToken', tokens.customer.token);
localStorage.setItem('authUser', JSON.stringify(tokens.customer.user));
location.href = '/home';
```

Keys: `customer`, `newCustomer`, `customer2`, `customer3`, `incomplete`,
`expert`, `expert2`, `expert3`, `expert4`, `supplier`, `supplier2`,
`supplier3`, `inactiveExpert`.

Any seeded user is also available by id:

```js
const user = tokens.byId['local-expert-suresh'];
localStorage.setItem('authToken', user.token);
localStorage.setItem('authUser', JSON.stringify(user.user));
location.href = '/home';
```

Reload after switching. These are local JWTs signed with the local backend
secret; they are not production credentials. The `inactiveExpert` token is
intentionally rejected or limited by role checks.

## What to test

- Customer home: busy `customer` vs empty `newCustomer`; requests, quotes,
  contracts, chats, and the work queue.
- Requests tabs: Active, Quotes, Contracted, Completed, All, with each seeded
  request status represented.
- Quote comparison: draft, submitted, under review, accepted, rejected,
  expired, and revised (parent quote).
- Contracts: draft, revision requested, awaiting signatures, signed, in
  progress, completed, disputed, cancelled, terminated; signatures and
  revision comments.
- Chats: text, quote cards, file attachments, image messages, and voice notes
  (record, upload, play, expired-link retry).
- Material requests: open, quoting, ordered, contracted, completed, cancelled,
  expired; linked work requests and attachments.
- Find professionals: active experts and suppliers across categories; inactive
  and incomplete profiles.
- Agent approvals: claimed, completed, and stale-claim states; confirm/discard
  writes to the emulator only.
- Ask Gefifi: status questions, tool activity, streaming responses.
- Auth loader: `/auth/login?authLoader=1` (dev only) previews the live overlay;
  real Google sign-in shows it after the credential callback. Check
  `[auth timing]` in the console.
- App shell: long pages scroll (`/requests/new`), the profile menu has padding,
  and the command palette fits at 390/360.
- Request bridge: `/requests/<id>?type=work|material` redirects to the legacy
  detail route until Slice 2 replaces it.

## Switching back to production QA

Do not point the local agent at production. If you intentionally need the
deployed backend for auth-only QA, override the Vite targets:

```bash
LOCAL_API_TARGET=https://gefifi-backend-591968131600.asia-south1.run.app \
LOCAL_AGENT_TARGET=http://127.0.0.1:8001 \
bun run dev -- --config vite.local.config.ts ...
```

That is an explicit opt-in; the default is the safe local stack.

## Safety notes

- Never put a production token in this stack.
- The seed script and tokens are local-only; `.tmp`, `.env`, and
  `gcp-credentials.json` are gitignored.
- The local backend still initializes Firebase Admin with application default
  credentials if available. It is only used by `/api/auth/firebase-token`; do not
  use that endpoint as a bridge to production.
- Avoid opening legacy chat pages in this stack unless you have also isolated
  the Firebase client; realtime Firebase is not part of the mock setup.
