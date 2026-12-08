// Named `.svelte.test.ts` so the `client` Vitest project (jsdom) runs it;
// service worker APIs need a window. `import.meta.env.DEV` is true in tests,
// so these cover the development cleanup path.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Registration = { unregister: () => Promise<boolean> };

function stubServiceWorker(registrations: Registration[]) {
	const getRegistrations = vi.fn().mockResolvedValue(registrations);
	vi.stubGlobal('navigator', { serviceWorker: { getRegistrations } });
	return getRegistrations;
}

function stubCaches(keys: string[]) {
	const deleteCache = vi.fn().mockResolvedValue(true);
	const cachesKeys = vi.fn().mockResolvedValue(keys);
	vi.stubGlobal('caches', { keys: cachesKeys, delete: deleteCache });
	return { deleteCache, cachesKeys };
}

describe('initPwa in development', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.spyOn(console, 'info').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('unregisters existing workers and deletes only gefifi caches', async () => {
		const unregister = vi.fn().mockResolvedValue(true);
		stubServiceWorker([{ unregister }, { unregister }]);
		const { deleteCache } = stubCaches(['gefifi-v1', 'gefifi-v2', 'other-app-cache']);

		const { initPwa } = await import('./pwa');
		await initPwa();

		expect(unregister).toHaveBeenCalledTimes(2);
		expect(deleteCache).toHaveBeenCalledTimes(2);
		expect(deleteCache).toHaveBeenCalledWith('gefifi-v1');
		expect(deleteCache).toHaveBeenCalledWith('gefifi-v2');
		expect(deleteCache).not.toHaveBeenCalledWith('other-app-cache');
	});

	it('does the cleanup once across repeated mounts', async () => {
		const unregister = vi.fn().mockResolvedValue(true);
		const getRegistrations = stubServiceWorker([{ unregister }]);
		stubCaches(['gefifi-v1']);

		const { initPwa } = await import('./pwa');
		await Promise.all([initPwa(), initPwa()]);

		expect(getRegistrations).toHaveBeenCalledTimes(1);
	});

	it('tolerates a browser without service worker or cache support', async () => {
		vi.stubGlobal('navigator', {});
		vi.stubGlobal('caches', undefined);

		const { initPwa } = await import('./pwa');

		await expect(initPwa()).resolves.toBeUndefined();
	});
});
