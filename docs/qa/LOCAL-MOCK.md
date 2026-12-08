# Local mock QA stack

This is the safe QA setup: **local frontend → local Express backend → Firestore
emulator → local ADK agent**. It never calls the deployed backend or your
production Firestore data.

## Topology

| Service            | Local address                   |
| ------------------ | ------------------------------- |
| Firestore emulator | `127.0.0.1:8080`                |
| Express backend    | `[::1]:3000`                    |
| ADK agent          | `127.0.0.1:8002`                |
| Vite frontend      | `0.0.0.0:5173`                  |
| Browser QA origin  | `https://<qa-host>:8444` → Vite |

`vite.local.config.ts` defaults to the local backend and agent:

- `LOCAL_API_TARGET=http://[::1]:3000`
- `LOCAL_AGENT_TARGET=http://127.0.0.1:8002`

The proxy strips the browser `Origin` header because the browser → Vite leg is
same-origin and the Vite → backend/agent leg is server-to-server.

## Prerequisites

- Firebase CLI (`bunx firebase-tools` works) and a Java runtime for the
  Firestore emulator.
- `bun`, the backend dependencies, and the Python ADK venv in `agents/.venv`.

## 1. Start Firestore emulator

```bash
bunx firebase-tools emulators:start \
  --only firestore \
  --project gefifi-demo-app
```

If the emulator needs a JDK, install one (for example `openjdk21` on Alpine).
The emulator UI is at `http://127.0.0.1:4000`.

## 2. Seed mock data

```bash
cd backend
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 bun scripts/seed-local.ts
```

This clears the local collections first, seeds deterministic users, requests,
quotes, contracts, chats, and messages, then writes local JWTs to:

`../.tmp/local-tokens.json`

Re-run this script at any time to reset the dataset. It never writes production
data.

Seeded users:

| Key        | User         | Role     |
| ---------- | ------------ | -------- |
| `customer` | Ravi Menon   | Customer |
| `expert`   | Ganesh Kumar | Expert   |
| `supplier` | ARK Flooring | Supplier |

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

## 4. Start the local agent

```bash
cd agents
API_BASE_URL='http://[::1]:3000' \
JWT_SECRET=simple-humbel-dimple-local-secret \
AGENT_ENV=production \
.venv/bin/adk web \
  --host 127.0.0.1 \
  --port 8002 \
  --allow_origins "https://<qa-host>:8444,http://localhost:5173,http://127.0.0.1:5173" \
  --session_service_uri sqlite://./.local-state/local-qa-session.db \
  --artifact_service_uri file://$PWD/.local-state/local-qa-artifacts \
  --log_level info
```

The agent must use the same `JWT_SECRET` as the local backend. It calls
`API_BASE_URL` for every tool, so it cannot reach production when this is set to
the local backend.

## 5. Start the frontend

```bash
VITE_API_BASE_LOCAL_URL=https://<qa-host>:8444 \
VITE_AGENT_API_LOCAL_URL=https://<qa-host>:8444 \
bun run dev -- --config vite.local.config.ts --host 0.0.0.0 --port 5173 --strictPort
```

If the 8444 proxy points at 5173, open `https://<qa-host>:8444`.

## 6. Sign in as a seeded user

Read `.tmp/local-tokens.json` and set the token for the role you want:

```js
const tokens = {
	/* contents of .tmp/local-tokens.json */
};
localStorage.setItem('authToken', tokens.customer.token);
localStorage.setItem('authUser', JSON.stringify(tokens.customer.user));
location.href = '/home';
```

Use `tokens.supplier` or `tokens.expert` for the other roles. Reload after
switching. These are local JWTs signed with the local backend secret; they are
not production credentials.

## What to test

- Customer home: seeded requests, quotes, contracts, chats.
- Supplier home: material opportunities and supplier-side contracts.
- Expert home: work opportunities.
- Ask Gefifi: status questions, tool activity, streaming responses.
- Approval card: draft, review payload, confirm/discard. Confirm writes to the
  emulator only.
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
