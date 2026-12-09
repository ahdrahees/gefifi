# Firebase emulators

> The QA host below is a private Tailscale MagicDNS name, redacted as
> `<qa-host>`. Use your own QA host; do not commit the real hostname.

Firebase emulators are **opt-in**. A normal dev session — including remote QA on
`https://<qa-host>:8444` — connects to the live Firebase
project. Only local emulator work enables the emulator connections.

The 8444 QA origin runs a Vite dev server on a remote machine, so
`localhost:9099`, `localhost:8080`, and `localhost:5001` are unreachable from
the browser. Unconditionally connecting to emulators there made realtime
sign-in fail.

## Variables

| Variable                      | Default     | Meaning                                                                        |
| ----------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `VITE_FIREBASE_USE_EMULATORS` | unset       | Enables Auth, Functions, and Firestore emulators **only** when exactly `true`. |
| `VITE_FIREBASE_EMULATOR_HOST` | `localhost` | Optional hostname/IP for all three emulators. Ports stay fixed (see below).    |

The flag is parsed strictly:

| Value               | Emulators |
| ------------------- | --------- |
| unset               | off       |
| `false`             | off       |
| `1`                 | off       |
| `true`              | **on**    |
| `TRUE`, `yes`, etc. | off       |

Emulators also require a development build. In a production build
(`vite build` / `bun run build`) the flag is ignored and the app always uses
live Firebase services. SSR skips emulator connections; only the browser
connects.

Default emulator ports (from `firebase.json`):

| Product   | Host                    |
| --------- | ----------------------- |
| Auth      | `http://localhost:9099` |
| Functions | `localhost:5001`        |
| Firestore | `localhost:8080`        |

## Common setups

### Normal development against live Firebase

No configuration. Leave `VITE_FIREBASE_USE_EMULATORS` unset (or `false`).

```bash
bun run dev
```

Console shows:

```text
[Firebase] Development mode: using live Firebase services. Set VITE_FIREBASE_USE_EMULATORS=true to use local emulators.
```

### Local emulator work

Create or edit `.env.local` in the repo root (gitignored) and add:

```dotenv
VITE_FIREBASE_USE_EMULATORS=true
```

Start the emulators, then the dev server:

```bash
firebase emulators:start --only auth,firestore,functions
bun run dev
```

Console shows:

```text
[Firebase] Emulator mode active: auth http://localhost:9099, functions localhost:5001, firestore localhost:8080.
```

You can also pass the flag inline without touching an env file:

```bash
VITE_FIREBASE_USE_EMULATORS=true bun run dev
```

### Remote QA on the 8444 origin

Do **not** enable the flag. The QA dev server should connect to the deployed
Firebase project and the deployed backend:

```dotenv
# .env.local — leave the emulator flag out, or set it to false
VITE_FIREBASE_USE_EMULATORS=false
```

If realtime sign-in starts failing on 8444 again, check the browser console for
`[Firebase] Development mode: using live Firebase services`. Seeing
`[Firebase] Emulator mode active` on 8444 means a local `.env.local` leaked
onto the QA machine or the dev server was started with the flag.

### Emulators on another machine

```dotenv
VITE_FIREBASE_USE_EMULATORS=true
VITE_FIREBASE_EMULATOR_HOST=192.168.1.50
```

The browser must be able to reach ports **9099**, **5001**, and **8080** on that
host. The host value may be a bare hostname/IP or include a scheme; any port in
the value is ignored because each product uses its fixed emulator port. The Auth
emulator URL is always built with `http://`, so use a local port-forward or
tunnel if you need TLS.

## Behavior details

- **All three products move together.** The flag connects Auth, Functions, and
  Firestore. There is no per-product flag.
- **Firebase still initializes when emulators are off.** `app`, `auth`,
  `functions`, and `db` are always created and exported; only the `connect*`
  calls are skipped.
- **Auth persistence is unchanged.** The default browser persistence is used in
  both modes. Because the live project and the emulator share the same project
  ID/API key, a session from one mode can be restored in the other and then fail
  to refresh. Sign out or clear site data when switching modes if sign-in
  behaves oddly.
- **Functions region is unchanged.** `getFunctions(app, 'asia-south1')` is still
  used. The Functions emulator serves every region on its single port, so the
  region only matters for live calls.
- **HMR is guarded.** Firebase keeps the app and its services across hot reloads
  while this module is re-evaluated. A `globalThis` guard prevents a second
  `connect*` call; duplicate attempts are also caught and logged instead of
  throwing. Changing the flag still requires a full page reload or dev server
  restart to take effect.
- **Unreachable emulators fail at request time.** The `connect*` calls only
  configure endpoints; they do not ping. If the emulators are down, Firebase
  requests fail normally in the UI rather than during app startup.
- **Production behavior is unchanged.** No emulator connection is attempted in
  a production build, even if the flag is set. A warning is logged if the flag
  is exactly `true` but ignored.

## Backend caveat for local emulator work

The frontend only controls the browser SDKs. Matching local backend state is
separate:

- `backend/package.json` dev script already points Firestore and Storage at
  local emulators. If you enable the frontend flag, keep the backend on the same
  Firestore emulator, otherwise realtime reads/writes and API writes go to
  different databases.
- The backend does **not** set `FIREBASE_AUTH_EMULATOR_HOST` by default. Without
  it, `admin.auth().createCustomToken()` mints a live-project token, and
  `signInWithCustomToken` against the Auth emulator will fail. To use the Auth
  emulator end to end, start the backend with:

  ```bash
  FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 bun run dev
  ```

  from `backend/`. This is only needed when testing emulator Auth; normal local
  dev against live Firebase works without it.

## Troubleshooting

1. Confirm the console mode line (`Emulator mode active` or
   `Development mode: using live Firebase services`).
2. Confirm the emulator ports are listening:
   `curl -s http://localhost:9099 && curl -s http://localhost:8080`.
3. Restart the dev server after changing `.env.local`; Vite does not always pick
   up `VITE_` changes in an already-running session.
4. If a duplicate-connect warning appears, it is safe: the guard kept the first
   connection. A full reload clears the session.
