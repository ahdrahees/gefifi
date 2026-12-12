import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import jwt from 'jsonwebtoken';
import { isAllowedOAuthRedirect, verifyOAuthState } from './auth';

const originalSecret = process.env.JWT_SECRET;
const originalNodeEnv = process.env.NODE_ENV;
const originalAllowedOrigins = process.env.ALLOWED_ORIGINS;
const secret = 'oauth-state-test-secret';

const oauthState = (overrides: Record<string, unknown> = {}): string =>
	jwt.sign(
		{
			purpose: 'google_oauth',
			role: 'customer',
			redirectUri: 'https://gefifi.at0.app/auth/callback',
			nonce: 'a'.repeat(32),
			...overrides
		},
		secret,
		{ expiresIn: '10m' }
	);

beforeAll(() => {
	process.env.JWT_SECRET = secret;
});

afterAll(() => {
	if (originalSecret === undefined) delete process.env.JWT_SECRET;
	else process.env.JWT_SECRET = originalSecret;
	if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
	else process.env.NODE_ENV = originalNodeEnv;
	if (originalAllowedOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
	else process.env.ALLOWED_ORIGINS = originalAllowedOrigins;
});

describe('verifyOAuthState', () => {
	test('accepts a correctly signed state', () => {
		const result = verifyOAuthState(oauthState());
		expect(result).toEqual({
			purpose: 'google_oauth',
			role: 'customer',
			redirectUri: 'https://gefifi.at0.app/auth/callback',
			nonce: 'a'.repeat(32)
		});
	});

	test('rejects another purpose, a bad role, and an oversized nonce', () => {
		expect(verifyOAuthState(oauthState({ purpose: 'session' }))).toBeNull();
		expect(verifyOAuthState(oauthState({ role: 'admin' }))).toBeNull();
		expect(verifyOAuthState(oauthState({ nonce: 'a'.repeat(129) }))).toBeNull();
		expect(verifyOAuthState(oauthState({ nonce: 'short' }))).toBeNull();
	});

	test('rejects an expired or malformed state', () => {
		const expired = jwt.sign(
			{
				purpose: 'google_oauth',
				role: 'customer',
				redirectUri: 'https://gefifi.at0.app/auth/callback',
				nonce: 'a'.repeat(32)
			},
			secret,
			{ expiresIn: -1 }
		);
		expect(verifyOAuthState(expired)).toBeNull();
		expect(verifyOAuthState('not-a-token')).toBeNull();
	});
});

describe('isAllowedOAuthRedirect', () => {
	test('allows the production app and rejects another origin in production', () => {
		process.env.NODE_ENV = 'production';
		delete process.env.ALLOWED_ORIGINS;

		expect(isAllowedOAuthRedirect('https://gefifi.at0.app/auth/callback')).toBe(true);
		expect(isAllowedOAuthRedirect('https://evil.example/auth/callback')).toBe(false);
		expect(isAllowedOAuthRedirect('http://localhost:5173/auth/callback')).toBe(false);
	});

	test('adds explicitly configured production origins', () => {
		process.env.NODE_ENV = 'production';
		process.env.ALLOWED_ORIGINS = 'https://preview.example';
		expect(isAllowedOAuthRedirect('https://preview.example/auth/callback')).toBe(true);
		expect(isAllowedOAuthRedirect('https://evil.example/auth/callback')).toBe(false);
	});

	test('ignores scheme-less ALLOWED_ORIGINS entries instead of matching null', () => {
		process.env.NODE_ENV = 'production';
		process.env.ALLOWED_ORIGINS = 'staging.example.com:3000';
		expect(isAllowedOAuthRedirect('https://staging.example.com/auth/callback')).toBe(false);
		expect(isAllowedOAuthRedirect('https://gefifi.at0.app/auth/callback')).toBe(true);
	});

	test('allows local development origins outside production', () => {
		process.env.NODE_ENV = 'development';
		delete process.env.ALLOWED_ORIGINS;
		expect(isAllowedOAuthRedirect('http://localhost:5173/auth/callback')).toBe(true);
	});

	test('rejects other callback paths and protocols', () => {
		process.env.NODE_ENV = 'production';
		expect(isAllowedOAuthRedirect('https://gefifi.at0.app/other')).toBe(false);
		expect(isAllowedOAuthRedirect('ftp://gefifi.at0.app/auth/callback')).toBe(false);
	});
});
