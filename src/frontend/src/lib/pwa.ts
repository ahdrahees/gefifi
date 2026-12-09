/**
 * GEFIFI service worker registration.
 *
 * Keep this the only place that touches `navigator.serviceWorker`.
 *
 * Development (`vite dev`):
 * - Never register `/sw.js`.
 * - Unregister every service worker for this origin and delete caches whose
 *   names begin with `gefifi`. The worker in `static/sw.js` uses
 *   stale-while-revalidate for assets and keeps serving cached Vite modules
 *   after edits, which caused the dev stale-module / reload loop.
 * - No reload happens here. Cleanup runs after mount, so the current page may
 *   still hold code from an old worker; deleting the caches is enough for the
 *   next module request to reach Vite, and reloading from a dev-only effect
 *   risks fighting HMR.
 *
 * Production (`vite build`, deployed):
 * - Register `/sw.js` after the window `load` event.
 * - Keep the existing "new content available" / "cached for offline use"
 *   logging flow.
 * - Reload once when an updated worker takes control. The first install also
 *   fires `controllerchange` (the worker calls `skipWaiting` and
 *   `clients.claim`), so it is ignored to avoid a reload on first visit.
 *
 * `vite preview` serves a production build, so it registers exactly like
 * production. Use `vite dev` for a service-worker-free local session; the dev
 * cleanup also removes anything a preview session left behind.
 *
 * The cache name/version and the worker itself stay in `static/sw.js`; this
 * module only decides whether registration and cleanup happen.
 */

import { browser } from '$app/environment';

const SERVICE_WORKER_URL = '/sw.js';
const APP_CACHE_PREFIX = 'gefifi';

let initialized: Promise<void> | null = null;
let reloading = false;

/**
 * Initialise service worker behaviour for the current environment.
 * Safe to call more than once (multiple mounts, HMR); the work only runs once.
 */
export function initPwa(): Promise<void> {
	if (!browser) return Promise.resolve();

	initialized ??= import.meta.env.DEV
		? removeDevelopmentServiceWorker()
		: registerProductionServiceWorker();

	return initialized;
}

async function removeDevelopmentServiceWorker(): Promise<void> {
	await Promise.all([unregisterServiceWorkers(), deleteAppCaches()]);
}

async function unregisterServiceWorkers(): Promise<void> {
	if (!('serviceWorker' in navigator)) return;

	try {
		const registrations = await navigator.serviceWorker.getRegistrations();
		if (registrations.length === 0) return;

		const results = await Promise.all(
			registrations.map((registration) => registration.unregister())
		);
		const removed = results.filter(Boolean).length;

		if (removed > 0) {
			console.info(`[SW] Development mode: unregistered ${removed} service worker(s).`);
		}
	} catch (error) {
		console.warn('[SW] Development mode: could not unregister service workers:', error);
	}
}

async function deleteAppCaches(): Promise<void> {
	if (typeof caches === 'undefined') return;

	try {
		const keys = await caches.keys();
		const appCaches = keys.filter((key) => key.startsWith(APP_CACHE_PREFIX));
		if (appCaches.length === 0) return;

		await Promise.all(appCaches.map((key) => caches.delete(key)));
		console.info(`[SW] Development mode: deleted caches ${appCaches.join(', ')}.`);
	} catch (error) {
		console.warn('[SW] Development mode: could not delete app caches:', error);
	}
}

async function registerProductionServiceWorker(): Promise<void> {
	if (!('serviceWorker' in navigator)) {
		console.info('[SW] Service workers are not supported in this browser.');
		return;
	}

	// Captured before registering: if the page is not controlled yet, the
	// first `controllerchange` comes from the initial install claiming this
	// page, which loaded from the network anyway and must not reload. Later
	// changes come from an update and should refresh once.
	let hasController = Boolean(navigator.serviceWorker.controller);

	navigator.serviceWorker.addEventListener('controllerchange', () => {
		if (!hasController) {
			hasController = true;
			return;
		}

		if (reloading) return;

		reloading = true;
		console.info('[SW] Controller changed, reloading...');
		window.location.reload();
	});

	try {
		await afterWindowLoad();

		const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL);
		console.info('[SW] Service Worker registered successfully:', registration.scope);

		watchForUpdates(registration);
	} catch (error) {
		console.info('[SW] Service Worker registration failed:', error);
	}
}

function watchForUpdates(registration: ServiceWorkerRegistration): void {
	const watched = new WeakSet<ServiceWorker>();

	const watchWorker = (worker: ServiceWorker | null) => {
		if (!worker || watched.has(worker)) return;
		watched.add(worker);

		worker.addEventListener('statechange', () => {
			if (worker.state !== 'installed') return;

			if (navigator.serviceWorker.controller) {
				console.info('[SW] New content is available; please refresh.');
			} else {
				console.info('[SW] Content is cached for offline use.');
			}
		});
	};

	registration.addEventListener('updatefound', () => {
		console.info('[SW] New service worker found, installing...');
		watchWorker(registration.installing);
	});

	// A registration returned by `register()` may already be checking for an
	// update, so `updatefound` can fire before the listener above is attached.
	watchWorker(registration.installing);
}

function afterWindowLoad(): Promise<void> {
	if (document.readyState === 'complete') return Promise.resolve();

	return new Promise((resolve) => {
		window.addEventListener('load', () => resolve(), { once: true });
	});
}
