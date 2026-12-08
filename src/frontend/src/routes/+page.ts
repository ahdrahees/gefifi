// The public landing page is the one route that must be crawlable and
// shareable, so it opts into SSR and prerendering even though the authenticated
// app runs as an SPA.
export const ssr = true;
export const prerender = true;
