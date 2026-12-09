# `/design-preview` is development-only

`/design-preview` is the static visual QA surface for the V2 UI. It is not a
product feature and must not be reachable from a production deployment.

## How it is gated

`src/frontend/src/routes/design-preview/+page.ts` runs before the page renders:

```ts
export const load: PageLoad = () => {
	if (!import.meta.env.DEV) {
		error(404, 'Not found');
	}
};
```

Vite statically replaces `import.meta.env.DEV` with `true` in `bun run dev` and
`false` in `bun run build`. As a result:

- **`bun run dev`** — the guard passes and `http://localhost:5173/design-preview`
  opens as before, with no sign-in required (`/design-preview` is in the root
  layout's `publicPrefixes`).
- **`bun run build` / `bun run preview` / production** — the guard throws a 404.
  Direct URL entry, client-side navigation from another route, and refreshes all
  render the shared `+error.svelte` "Page not found" screen instead of the
  preview, whether the visitor is authenticated or not. The static host still
  returns the SPA shell with HTTP 200 (SSR is disabled); the 404 is enforced
  client-side in the router.
- The route stays in the build. The guard is runtime, so the page chunk may
  still exist; it is simply never mounted in production.

## Service worker caveat

`static/sw.js` uses network-first for navigation requests, so an online browser
gets the guarded app shell after a deploy. A browser that is offline and has an
older shell already cached can render that old build until the cache is
refreshed; once the new bundle loads, the 404 guard applies.

## Related

- `src/frontend/docs/UI-BUILD-PLAN.md` — route map and UI slices.
- `src/frontend/src/routes/+layout.svelte` — `publicPrefixes`, which keeps the
  route sign-in-free in development.
