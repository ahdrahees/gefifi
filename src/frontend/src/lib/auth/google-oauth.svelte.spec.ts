import { beforeEach, describe, expect, it } from 'vitest';
import {
	consumeGoogleOAuthNonce,
	createGoogleOAuthNonce,
	readOAuthStateNonce,
	storeGoogleOAuthNonce
} from './google-oauth';

function unsignedState(payload: Record<string, unknown>): string {
	const body = btoa(JSON.stringify(payload))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
	return `header.${body}.signature`;
}

describe('Google OAuth browser nonce', () => {
	beforeEach(() => {
		sessionStorage.clear();
	});

	it('creates distinct nonces', () => {
		expect(createGoogleOAuthNonce()).not.toBe(createGoogleOAuthNonce());
	});

	it('stores and consumes the nonce once', () => {
		const nonce = createGoogleOAuthNonce();
		storeGoogleOAuthNonce(nonce);
		expect(consumeGoogleOAuthNonce()).toBe(nonce);
		expect(consumeGoogleOAuthNonce()).toBeNull();
	});

	it('reads the nonce from a signed-state payload', () => {
		expect(readOAuthStateNonce(unsignedState({ nonce: 'browser-nonce' }))).toBe('browser-nonce');
	});

	it('returns null for malformed state', () => {
		expect(readOAuthStateNonce('not-a-jwt')).toBeNull();
		expect(readOAuthStateNonce('header.not-base64.signature')).toBeNull();
		expect(readOAuthStateNonce(unsignedState({ nonce: 1 }))).toBeNull();
	});
});
