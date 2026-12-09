const PUBLIC_PATHS = new Set(['/', '/privacy', '/terms']);
const PUBLIC_PREFIXES = ['/privacy/', '/terms/'];
const HAS_FILE_EXTENSION = /\.[a-z0-9]+$/i;

/**
 * @typedef {Object} PagesContext
 * @property {Request} request
 * @property {() => Promise<Response>} next
 * @property {{ ASSETS: { fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> } }} env
 */

/**
 * Cloudflare Pages normalises `.html` URLs to extensionless URLs and applies
 * `_redirects` before static assets. A `/* -> /200.html` rewrite therefore
 * loops. Serve the SPA shell through the ASSETS binding instead.
 *
 * @param {PagesContext} context
 * @returns {Promise<Response>}
 */
export async function onRequest({ request, next, env }) {
	const url = new URL(request.url);
	const path = url.pathname;

	if (request.method !== 'GET' && request.method !== 'HEAD') return next();
	if (PUBLIC_PATHS.has(path)) return next();
	if (PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix))) return next();
	if (path === '/offline' || path === '/offline/') return next();
	if (HAS_FILE_EXTENSION.test(path)) return next();
	if (path === '/200' || path === '/200.html') return next();

	const shell = await env.ASSETS.fetch(new URL('/200', url));
	if (!shell.ok) return next();

	const headers = new Headers(shell.headers);
	headers.set('Cache-Control', 'no-store');
	headers.set('X-Robots-Tag', 'noindex');

	return new Response(request.method === 'HEAD' ? null : shell.body, {
		status: 200,
		headers
	});
}
