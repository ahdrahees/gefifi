export const GOOGLE_OAUTH_NONCE_KEY = 'gefifi:google-oauth-nonce';

function randomNonce(): string {
	if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createGoogleOAuthNonce(): string {
	return randomNonce();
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
