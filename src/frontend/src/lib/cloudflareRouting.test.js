import { describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../../../functions/[[path]].js';

/**
 * @param {string} [body]
 * @returns {Response}
 */
function shellResponse(body = '<!doctype html><title>Gefifi</title>') {
	return new Response(body, {
		status: 200,
		headers: { 'content-type': 'text/html' }
	});
}

/**
 * @param {string} pathname
 * @param {{ method?: string, shell?: Response }} [options]
 */
function context(pathname, { method = 'GET', shell = shellResponse() } = {}) {
	const assets = vi.fn(async () => shell);
	const next = vi.fn(async () => new Response('static', { status: 200 }));
	const request = new Request(`https://gefifi.test${pathname}`, { method });
	return {
		context: { request, env: { ASSETS: { fetch: assets } }, next },
		assets,
		next
	};
}

describe('Cloudflare SPA fallback', () => {
	it.each(['/', '/privacy', '/terms', '/privacy/', '/offline', '/200'])(
		'lets the public or shell route %s pass through',
		async (path) => {
			const { context: ctx, assets, next } = context(path);
			const response = await onRequest(ctx);

			expect(response.status).toBe(200);
			expect(await response.text()).toBe('static');
			expect(assets).not.toHaveBeenCalled();
			expect(next).toHaveBeenCalledOnce();
		}
	);

	it.each(['/sitemap.xml', '/robots.txt', '/manifest.json', '/_app/immutable/app.js'])(
		'lets the static asset %s pass through',
		async (path) => {
			const { context: ctx, assets, next } = context(path);
			const response = await onRequest(ctx);

			expect(response.status).toBe(200);
			expect(await response.text()).toBe('static');
			expect(assets).not.toHaveBeenCalled();
			expect(next).toHaveBeenCalledOnce();
		}
	);

	it.each(['/home', '/requests/abc-123', '/auth/login'])(
		'serves the SPA shell for %s',
		async (path) => {
			const { context: ctx, assets, next } = context(path);
			const response = await onRequest(ctx);

			expect(response.status).toBe(200);
			expect(await response.text()).toContain('Gefifi');
			expect(response.headers.get('cache-control')).toBe('no-store');
			expect(response.headers.get('x-robots-tag')).toBe('noindex');
			expect(assets).toHaveBeenCalledOnce();
			const firstCall = /** @type {[RequestInfo | URL, RequestInit | undefined] | undefined} */ (
				/** @type {unknown} */ (assets.mock.calls[0])
			);
			expect(String(firstCall?.[0] ?? '')).toContain('/200');
			expect(next).not.toHaveBeenCalled();
		}
	);

	it('returns no body for HEAD requests', async () => {
		const { context: ctx } = context('/home', { method: 'HEAD' });
		const response = await onRequest(ctx);

		expect(response.status).toBe(200);
		expect(response.body).toBeNull();
	});

	it('falls through when the shell cannot be fetched', async () => {
		const { context: ctx, next } = context('/home', {
			shell: new Response('missing', { status: 404 })
		});
		const response = await onRequest(ctx);

		expect(await response.text()).toBe('static');
		expect(next).toHaveBeenCalledOnce();
	});

	it('does not intercept non-GET requests', async () => {
		const { context: ctx, next } = context('/home', { method: 'POST' });
		await onRequest(ctx);

		expect(next).toHaveBeenCalledOnce();
	});
});
