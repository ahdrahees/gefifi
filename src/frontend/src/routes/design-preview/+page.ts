import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// `/design-preview` is a design QA surface for local development only. It stays
// in the route tree so `bun run dev` can open it without signing in, but a
// production build must never expose it. Vite replaces `import.meta.env.DEV`
// with `false` at build time, so this load throws for direct URL entry,
// client-side navigation, authenticated users and anonymous visitors alike in
// `bun run build`, `bun run preview`, and deployed hosting.
export const load: PageLoad = () => {
	if (!import.meta.env.DEV) {
		error(404, 'Not found');
	}
};
