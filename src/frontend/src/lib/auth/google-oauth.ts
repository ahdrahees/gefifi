import { randomId } from '$lib/utils/random-id';

export const GOOGLE_OAUTH_NONCE_KEY = 'gefifi:google-oauth-nonce';

export function createGoogleOAuthNonce(): string {
	try {
		return randomId(true);
	} catch {
		// No secure RNG: disable Google sign-in instead of crashing the page.
		return '';
	}
}

export function storeGoogleOAuthNonce(nonce: string): void {
	try {
		sessionStorage.setItem(GOOGLE_OAUTH_NONCE_KEY, nonce);
	} catch {
		// Storage can be unavailable; the callback will reject without it.
	}
}

export function consumeGoogleOAuthNonce(): string | null {
	try {
		const value = sessionStorage.getItem(GOOGLE_OAUTH_NONCE_KEY);
		sessionStorage.removeItem(GOOGLE_OAUTH_NONCE_KEY);
		return value;
	} catch {
		return null;
	}
}

/** Read the unsigned payload only to compare the browser nonce. */
export function readOAuthStateNonce(state: string): string | null {
	try {
		const payload = state.split('.')[1];
		if (!payload) return null;
		const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
		const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
		const decoded = JSON.parse(atob(padded)) as { nonce?: unknown };
		return typeof decoded.nonce === 'string' ? decoded.nonce : null;
	} catch {
		return null;
	}
}
