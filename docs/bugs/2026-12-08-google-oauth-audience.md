# Google Sign-In 500 — OAuth Audience Mismatch and QA CORS

**Date:** 2026-12-08  
**Area:** Backend auth, Google Sign-In, Firebase custom token  
**Status:** Code hardened and covered by tests; deployment pending

> The QA host is a private Tailscale MagicDNS name. It is intentionally
> redacted as `<qa-host>` in this document and must not be committed.

## Summary

Google Sign-In worked on the production frontend but returned **HTTP 500** on the local QA frontend at:

`https://<qa-host>:8444`

Two independent problems produced the same 500:

1. **OAuth audience mismatch** — the QA frontend mints Google ID tokens for the local-dev OAuth client, while the deployed backend was only verifying the production OAuth client.
2. **CORS rejection on POSTs** — the browser sent `Origin: https://<qa-host>:8444` on POST requests. The deployed backend’s CORS allowlist did not include that origin, and its middleware threw, which the global handler converted into a generic 500. GETs worked because they did not send `Origin`.

## Impact

- Google Sign-In failed on the 8444 QA frontend.
- Phone OTP login was unaffected.
- GET API calls worked; browser POSTs from 8444 were affected by CORS, including Google login and the Firebase custom-token exchange.
- The failures surfaced as a generic “An unexpected error occurred” message because both problems reached the global 500 handler.

## Environment

The QA setup deliberately mixes local and deployed services:

```
Browser (8444)
  -> Vite dev server (5173)
      -> /api        -> deployed Cloud Run backend
      -> /apps, /run -> local ADK agent (8001)
```

The relevant OAuth clients were:

| Client                  | Used by             | 8444 authorized? |
| ----------------------- | ------------------- | ---------------- |
| `591968131600-93odi...` | Local/dev frontend  | Yes              |
| `591968131600-rg13...`  | Production frontend | No               |

The deployed backend’s `GOOGLE_CLIENT_ID` was the **production** client. The QA frontend used the **local-dev** client. Google ID tokens are audience-bound, so the backend rejected the QA token.

## Root cause

Two code paths combined to produce the misleading 500:

1. `verifyIdToken()` was called with a single audience:

   ```ts
   const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
   const ticket = await googleClient.verifyIdToken({
   	idToken: googleTokenId,
   	audience: process.env.GOOGLE_CLIENT_ID
   });
   ```

   The QA token’s `aud` claim was the local-dev client. The backend expected the production client, so verification threw.

2. The route wrapped verification, Firestore, and token generation in one generic `catch` that always returned 500. A bad credential therefore looked like a server failure.

3. The 8444 QA origin was not in the deployed backend’s CORS allowlist. The browser includes `Origin` on POSTs even when the request goes to the same origin, so `/api/auth/google` and `/api/auth/firebase-token` were rejected by the CORS middleware before their handlers ran. The CORS callback throws, and the global error handler returns the generic 500.

The audience-mismatch and CORS paths were confirmed by reproducing the requests in the browser. The exact Cloud Run log line was not captured in this session.

The 8444 origin was added only to the **local-dev** OAuth client in Google Cloud Console. Adding it to the production client would mix QA into the production OAuth client, so that was not the preferred fix.

## Fix

### 1. Accept multiple Google audiences

A small dependency-free helper now resolves the allowed clients:

`backend/src/routes/shared/google-audience.ts`

```ts
export const resolveGoogleAudiences = (...sources) => {
	const audiences: string[] = [];
	const seen = new Set<string>();

	for (const source of sources) {
		if (!source) continue;
		for (const candidate of source.split(',')) {
			const audience = candidate.trim();
			if (!audience || seen.has(audience)) continue;
			seen.add(audience);
			audiences.push(audience);
		}
	}

	return audiences;
};

export const getGoogleAudiences = () =>
	resolveGoogleAudiences(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_IDS);
```

It explicitly handles:

- `GOOGLE_CLIENT_ID` plus comma-separated `GOOGLE_CLIENT_IDS`.
- Whitespace and newlines around entries.
- Empty entries (`",, ,"`).
- Duplicates, preserving first-seen order.
- A single client or many clients.
- Undefined/unset variables, returning `[]` instead of throwing.
- A comma-separated `GOOGLE_CLIENT_ID` as well, for defensive compatibility.

The route resolves audiences **per request**, so it does not depend on module-load order or when `dotenv` is initialized. The full array is passed to `verifyIdToken`.

### 2. Explicit failure mapping

`POST /api/auth/google` now maps failures to stable status codes instead of always returning 500:

| Condition                                                    | Status |
| ------------------------------------------------------------ | ------ |
| Missing or non-string `googleTokenId`                        | 400    |
| No `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_IDS` configured       | 500    |
| Verification rejected: invalid, expired, wrong audience      | 401    |
| Verified ticket has no payload                               | 400    |
| Token payload has no `sub`                                   | 400    |
| Token payload has no `email`                                 | 400    |
| `email_verified === false`                                   | 403    |
| New user: missing/invalid `userTypeForNewUser`               | 400    |
| New user: `profileForNewUser` is not an object               | 400    |
| New user: profile validation fails                           | 400    |
| Existing user is inactive                                    | 403    |
| Account already linked to a different Google ID              | 409    |
| Google ID and email match two different user records         | 409    |
| Firestore lookup fails                                       | 500    |
| Firestore update fails, or the user disappears during update | 500    |
| Firestore create fails                                       | 500    |
| JWT session token generation fails                           | 500    |
| Firebase Admin is not initialized (`/auth/firebase-token`)   | 503    |
| `createCustomToken` fails                                    | 500    |
| Missing/invalid app JWT on `/auth/firebase-token`            | 401    |

The 401 response is intentionally generic. Google verification errors can embed the raw ID token in their message, so the backend logs only a coarse reason (audience mismatch, expired token, malformed token, or token rejected) and never logs the token itself.

### 3. New-user flow

- `userTypeForNewUser` must be exactly `customer`, `expert`, or `supplier`.
- `profileForNewUser` must be an object when supplied; arrays and strings are rejected with 400.
- Profile validation remains authoritative and returns 400 on failure.
- A failed create returns 500 with `Could not create your account. Please try again.`

### 4. Existing-user flow

- Inactive users still return 403.
- Linking fills `googleId` and `email` only when they are absent.
- An existing Google link is never replaced by a different Google account (409).
- If the Google ID matches one user and the email matches another, the route refuses with 409 instead of picking one.
- Missing or non-object `profile` data is treated as `{}`; the route no longer calls `user.profile.fullName` on a missing profile.
- Profile fields are only written when they have string values, avoiding Firestore’s “undefined is not a valid value” failure.

### 5. Configuration failures

If neither variable is present, the route returns 500 with:

> Google Sign-In is not configured on the server.

This happens per request. Importing the module still does not crash when Google configuration is absent.

### 6. Firebase custom-token endpoint

`POST /api/auth/firebase-token` now:

- Returns **503** when `admin.apps` is empty:

  ```ts
  if (!deps.admin.apps || !deps.admin.apps.length) {
  	return res.status(503).json({
  		message: 'Realtime sign-in is not configured on the server.'
  	});
  }
  ```

- Returns **500** with `Failed to generate Firebase token. Please try again.` when `createCustomToken` throws.
- Logs only `error.message`, not the whole SDK error object, and never logs the app JWT, Firebase token, email, or other PII.

## Tests

Backend tests use Bun’s built-in test runner, which was already used by this repo. No test framework or dependency was added.

Added:

- `backend/src/routes/shared/google-audience.test.ts` — audience parsing, trimming, empty entries, deduplication, ordering, many clients, and call-time environment reads.
- `backend/src/routes/auth.test.ts` — route-level status codes for missing config, verification failure, missing claims, new/existing user flows, Firestore failures, token-generation failure, and the Firebase 503/500/200 paths.

Results on 2026-12-08:

```bash
cd backend && bun test src/routes/auth.test.ts src/routes/shared/google-audience.test.ts
# 32 pass, 0 fail

cd backend && bun test
# 90 pass, 0 fail
```

The handlers accept dependency overrides so the route tests use in-memory stores and a fake Google verifier. No module mocks leak into other test files.

## Why not use one client everywhere?

That is a valid alternative:

- Use one OAuth client for both environments.
- Add `http://localhost:5173` and `https://<qa-host>:8444` to that client’s authorized JavaScript origins.
- Remove `GOOGLE_CLIENT_IDS`.

It was not chosen because:

1. It requires a Google Cloud Console change.
2. It removes the separation between local-dev and production OAuth clients.
3. The 8444 origin currently belongs only to the local-dev client.

The multi-audience list preserves that separation and needs no Console change.

## Security notes

- The backend trusts only the explicitly listed client IDs, not arbitrary Google tokens.
- Adding the dev client to the deployed backend means tokens minted for the dev client are accepted by the production backend. This is acceptable for the QA/demo topology but should not be treated as a permanent production security boundary.
- An unverified Google email (`email_verified === false`) is rejected before any account lookup or linking.
- If the deployed backend should never trust the dev client, run the local backend for QA instead and remove the `GOOGLE_CLIENT_IDS` line from `cloudbuild.yaml`.

### 7. Local QA proxy: drop the browser Origin

The browser → Vite leg is same-origin on 8444, but Chrome still sends `Origin` on POSTs. The Vite proxy forwarded that header to Cloud Run, whose CORS allowlist does not include the Tailscale QA origin.

`vite.local.config.ts` now removes `Origin` only for `/api` proxy requests:

```ts
'/api': {
	target: 'https://gefifi-backend-591968131600.asia-south1.run.app',
	changeOrigin: true,
	secure: true,
	configure: (proxy) => {
		proxy.on('proxyReq', (proxyReq) => {
			proxyReq.removeHeader('origin');
		});
	}
}
```

This is a **local QA-only** change. Production calls Cloud Run directly and keeps normal CORS enforcement.

## Firebase token 500 — confirmed as CORS

`POST /api/auth/firebase-token` was not a cold-start or transient issue. It was the same CORS rejection:

- **GET** API calls from 8444 worked because Chrome did not send `Origin`.
- **POST** calls sent `Origin: https://<qa-host>:8444`.
- Cloud Run’s CORS middleware rejected that origin and threw; the global handler returned `{"message":"An unexpected error occurred on the server."}`.
- A direct `curl` without `Origin` returned **200**, which made the failure look intermittent.
- After the proxy stopped forwarding `Origin`, the browser POST returned **200** with a Firebase custom token.

The Firebase Admin 503 guard remains useful for a real uninitialized-Admin failure, but it was not the cause of this 500.

If a real Admin failure occurs, check:

1. Cloud Run logs for `[Firebase Admin] Initialization failed`.
2. `FIREBASE_PROJECT_ID` or `GCP_PROJECT_ID` is set.
3. The Cloud Run service account has:
   - `roles/firebaseauth.admin`
   - `roles/iam.serviceAccountTokenCreator`

## Cloud Build and deployment

`cloudbuild.yaml` keeps the production client in the secret-backed variable:

```yaml
--set-secrets=...,GOOGLE_CLIENT_ID=GOOGLE_CLIENT_ID:latest,...
```

and adds the QA client as an extra audience:

```yaml
--update-env-vars=GOOGLE_CLIENT_IDS=591968131600-93odi0287e0sdqvj29h7nfqden0234tr.apps.googleusercontent.com
```

`--update-env-vars` merges with the existing service environment instead of replacing it, so `GOOGLE_CLIENT_IDS` is added without dropping the secret-backed `GOOGLE_CLIENT_ID`. Note that updated env vars are sticky: removing this flag later will not remove the variable; use `--remove-env-vars=GOOGLE_CLIENT_IDS` when retiring the QA audience.

The code and Cloud Build configuration are updated, but **the Cloud Run service has not been redeployed**. The live 8444 Google login will continue to return 500 until this runs:

```bash
gcloud builds submit --config cloudbuild.yaml
```

Or trigger the existing Cloud Build pipeline.

If deploying through the Cloud Console or another pipeline, manually add:

```env
GOOGLE_CLIENT_IDS=591968131600-93odi0287e0sdqvj29h7nfqden0234tr.apps.googleusercontent.com
```

Keep the existing production client as `GOOGLE_CLIENT_ID`.

`gcloud` is not installed in this environment, so the live Cloud Run environment (including the value of the `GOOGLE_CLIENT_ID` secret) could not be inspected. The Cloud Build configuration was reviewed only.

## Verification after deploy

1. Open `https://<qa-host>:8444/auth/login`.
2. Choose **Supplier** or **Customer**.
3. Click **Sign in with Google**.
4. Pick the account authorized for the local-dev client.
5. Expect a redirect to `/home`, not the “Something went wrong” alert.
6. Confirm the response from `POST /api/auth/google` is **200**.
7. Confirm Cloud Run logs no longer show an audience-mismatch error.
8. For the Firebase endpoint, confirm `POST /api/auth/firebase-token` returns 200, or a 503 with the clear configuration message if Admin is unavailable.

## Files changed

- `backend/src/routes/auth.ts` — multi-audience handling, explicit 400/401/403/409/500 mapping, account-linking hardening, dependency-injectable Google/Firebase handlers, Firebase Admin 503 guard, message-only error logging.
- `backend/src/routes/shared/google-audience.ts` — audience resolver and call-time environment read.
- `backend/src/routes/shared/google-audience.test.ts` — audience parsing tests.
- `backend/src/routes/auth.test.ts` — Google and Firebase route status-code tests.
- `cloudbuild.yaml` — adds the local-dev client as an extra audience for the deployed backend, with a note on merge semantics.
- `backend/.env` — local-only dev client; no production client needed for local dev.
- `vite.local.config.ts` — local QA proxy drops browser `Origin` for `/api` requests.

## Status

| Item                                           | Status                                    |
| ---------------------------------------------- | ----------------------------------------- |
| Root cause identified                          | Yes — audience mismatch + QA-origin CORS  |
| Multi-audience parsing                         | Implemented and unit tested               |
| 401 vs 500 verification mapping                | Implemented and route tested              |
| New/existing user edge cases                   | Implemented and route tested              |
| Firebase Admin 503 guard                       | Implemented and route tested              |
| QA proxy CORS fix                              | Implemented; browser POST now returns 200 |
| Backend build passes                           | Yes — `cd backend && bun run build`       |
| Focused tests                                  | 32 pass, 0 fail                           |
| Full backend test suite                        | 90 pass, 0 fail                           |
| Full frontend test suite                       | 77 pass, 0 fail                           |
| Cloud Build config updated                     | Yes — live env not verified               |
| Deployed backend updated                       | **No — pending**                          |
| Google login verified after deploy             | **No — pending**                          |
| Firebase token 500 root cause confirmed        | Yes — QA-origin CORS                      |
| Firebase token 200 after proxy fix             | Yes — verified in the browser             |
| `GOOGLE_CLIENT_IDS` live on Cloud Run verified | No — `gcloud` unavailable                 |
| `GOOGLE_CLIENT_ID` secret value verified       | No — reviewed config only                 |
