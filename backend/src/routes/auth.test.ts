import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import type { AddressInfo } from 'node:net';
import type { TokenPayload } from 'google-auth-library';
import express from 'express';
import type { AuthenticatedRequest } from '../auth';
import type { User } from '../interfaces';
import { createFirebaseTokenHandler, createGoogleSignInHandler } from './auth';

const state = {
	users: [] as User[],
	nextUserId: 0,
	audiences: ['primary-client'] as string[],
	failGetAll: false,
	failUpdate: false,
	failCreate: false,
	failGenerateToken: false,
	verifyError: null as Error | null,
	payload: null as TokenPayload | null,
	verifyCalls: [] as Array<{ idToken: string; audience: string[] }>,
	exchangeCalls: [] as Array<{ code: string; redirectUri: string }>,
	exchangeError: null as Error | null,
	oauthState: 'valid-oauth-state',
	firebaseApps: [] as unknown[],
	firebaseError: null as Error | null
};

const resetState = () => {
	state.users = [];
	state.nextUserId = 0;
	state.audiences = ['primary-client'];
	state.failGetAll = false;
	state.failUpdate = false;
	state.failCreate = false;
	state.failGenerateToken = false;
	state.verifyError = null;
	state.payload = {
		sub: 'google-1',
		email: 'User@Example.com',
		email_verified: true,
		name: 'Test User',
		picture: 'https://example.com/avatar.png'
	};
	state.verifyCalls = [];
	state.exchangeCalls = [];
	state.exchangeError = null;
	state.oauthState = 'valid-oauth-state';
	state.firebaseApps = [];
	state.firebaseError = null;
};

const fakeUsersDB = {
	async getAll(): Promise<User[]> {
		if (state.failGetAll) throw new Error('firestore unavailable');
		return state.users.map((user) => ({ ...user }));
	},

	async update(id: string, data: Partial<Omit<User, 'id'>>): Promise<User | null> {
		if (state.failUpdate) throw new Error('firestore update failed');
		const user = state.users.find((candidate) => candidate.id === id);
		if (!user) return null;
		Object.assign(user, data);
		return { ...user };
	},

	async create(user: User): Promise<User> {
		if (state.failCreate) throw new Error('firestore create failed');
		state.users.push({ ...user });
		return { ...user };
	}
};

const googleHandler = createGoogleSignInHandler({
	usersDB: fakeUsersDB,
	verifyIdToken: async (idToken, audience) => {
		state.verifyCalls.push({ idToken, audience });
		if (state.verifyError) throw state.verifyError;
		return { getPayload: () => state.payload ?? undefined };
	},
	exchangeCode: async (code, redirectUri) => {
		state.exchangeCalls.push({ code, redirectUri });
		if (state.exchangeError) throw state.exchangeError;
		return 'code-id-token';
	},
	verifyOAuthState: (value) =>
		value === state.oauthState
			? {
					purpose: 'google_oauth',
					role: 'customer',
					redirectUri: 'https://app.test/auth/callback',
					nonce: 'test-browser-nonce'
				}
			: null,
	generateToken: (user) => {
		if (state.failGenerateToken) throw new Error('JWT_SECRET is not configured');
		return `jwt-${user.id}`;
	},
	getGoogleAudiences: () => state.audiences,
	createUserId: () => `new-user-${++state.nextUserId}`,
	now: () => '2026-12-08T00:00:00.000Z'
});

const firebaseHandler = createFirebaseTokenHandler({
	admin: {
		get apps() {
			return state.firebaseApps;
		},
		auth: () => ({
			createCustomToken: async (uid: string) => {
				if (state.firebaseError) throw state.firebaseError;
				return `firebase-${uid}`;
			}
		})
	}
});

const app = express();
app.use(express.json());
app.post('/api/auth/google', (req, res) => googleHandler(req, res));
app.post(
	'/api/auth/firebase-token',
	(req, _res, next) => {
		if (req.headers.authorization === 'Bearer valid-jwt') {
			(req as AuthenticatedRequest).user = {
				id: 'user-1',
				email: 'auth@example.com',
				userType: 'customer'
			};
		}
		next();
	},
	(req, res) => firebaseHandler(req as AuthenticatedRequest, res)
);

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

beforeAll(async () => {
	server = app.listen(0, '127.0.0.1');
	await new Promise<void>((resolve) => server.once('listening', resolve));
	baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
	await new Promise<void>((resolve, reject) =>
		server.close((error) => (error ? reject(error) : resolve()))
	);
});

const postJson = async (path: string, body: unknown, token?: string) => {
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (token) headers.Authorization = `Bearer ${token}`;

	const response = await fetch(`${baseUrl}${path}`, {
		method: 'POST',
		headers,
		body: JSON.stringify(body)
	});

	return { status: response.status, body: (await response.json()) as Record<string, unknown> };
};

const signIn = (body: Record<string, unknown> = {}) =>
	postJson('/api/auth/google', { googleTokenId: 'google-token', ...body });

const activeUser = (overrides: Partial<User> = {}): User => ({
	id: 'user-1',
	email: 'user@example.com',
	userType: 'customer',
	profile: {},
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
	isActive: true,
	...overrides
});

describe('POST /api/auth/google', () => {
	beforeEach(resetState);

	test('returns 400 when the Google token is missing or not a string', async () => {
		const missing = await postJson('/api/auth/google', {});
		expect(missing.status).toBe(400);
		expect(missing.body.message).toBe('Google ID Token or authorization code is required.');

		const wrongType = await postJson('/api/auth/google', { googleTokenId: 123 });
		expect(wrongType.status).toBe(400);
	});

	test('exchanges a Google authorization code and uses the signed state role', async () => {
		const response = await postJson('/api/auth/google', {
			googleCode: 'auth-code-1',
			oauthState: 'valid-oauth-state'
		});

		expect(response.status).toBe(200);
		expect(state.exchangeCalls).toEqual([
			{ code: 'auth-code-1', redirectUri: 'https://app.test/auth/callback' }
		]);
		expect(state.verifyCalls).toHaveLength(1);
		expect(state.verifyCalls[0].idToken).toBe('code-id-token');
		expect((response.body.user as User).userType).toBe('customer');
		expect(response.body.isNewUser).toBe(true);
	});

	test('rejects an invalid OAuth state before exchanging the code', async () => {
		const response = await postJson('/api/auth/google', {
			googleCode: 'auth-code-1',
			oauthState: 'wrong-state'
		});

		expect(response.status).toBe(401);
		expect(response.body.message).toBe(
			'Google sign-in state is invalid or expired. Please try again.'
		);
		expect(state.exchangeCalls).toHaveLength(0);
	});

	test('returns 401 when the Google code exchange fails', async () => {
		state.exchangeError = new Error('invalid_grant');

		const response = await postJson('/api/auth/google', {
			googleCode: 'auth-code-1',
			oauthState: 'valid-oauth-state'
		});

		expect(response.status).toBe(401);
		expect(response.body.message).toBe('Google sign-in could not be completed. Please try again.');
		expect(state.users).toHaveLength(0);
	});

	test('returns a clear 500 when no Google audience is configured', async () => {
		state.audiences = [];

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(500);
		expect(response.body.message).toBe('Google Sign-In is not configured on the server.');
		expect(state.verifyCalls).toHaveLength(0);
	});

	test('passes every configured audience to verifyIdToken', async () => {
		state.audiences = ['primary-client', 'extra-client', 'extra-2'];

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(200);
		expect(state.verifyCalls).toHaveLength(1);
		expect(state.verifyCalls[0].audience).toEqual(['primary-client', 'extra-client', 'extra-2']);
	});

	test('returns 401 when Google rejects the token', async () => {
		const fakeToken = 'header.payload.signature';
		state.verifyError = new Error(`Invalid token signature: ${fakeToken}`);

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(401);
		expect(response.body.message).toBe('Google sign-in could not be verified. Please try again.');
		expect(JSON.stringify(response.body)).not.toContain(fakeToken);
		expect(response.body).not.toHaveProperty('error');
		expect(state.users).toHaveLength(0);
	});

	test('returns 400 when the verified token has no payload', async () => {
		state.payload = null;

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(400);
		expect(response.body.message).toBe('Invalid Google token payload.');
	});

	test('returns 400 when the verified token has no email', async () => {
		state.payload = { sub: 'google-1', email_verified: true };

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(400);
		expect(response.body.message).toBe('Email not found in Google token.');
	});

	test('returns 400 when the verified token has no Google account ID', async () => {
		state.payload = { email: 'user@example.com', email_verified: true };

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(400);
		expect(response.body.message).toBe('Google account ID not found in token.');
	});

	test('returns 403 for an unverified Google email', async () => {
		state.payload = {
			sub: 'google-1',
			email: 'user@example.com',
			email_verified: false
		};

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(403);
		expect(response.body.message).toBe('Google account email is not verified.');
	});

	test('requires a valid userTypeForNewUser for a new account', async () => {
		const missing = await signIn();
		expect(missing.status).toBe(400);

		const invalid = await signIn({ userTypeForNewUser: 'admin' });
		expect(invalid.status).toBe(400);
		expect(state.users).toHaveLength(0);
	});

	test('rejects a non-object profileForNewUser', async () => {
		const response = await signIn({
			userTypeForNewUser: 'customer',
			profileForNewUser: 'not-an-object'
		});

		expect(response.status).toBe(400);
		expect(response.body.message).toBe("'profileForNewUser' must be an object when provided.");
	});

	test('creates a new user and returns a token', async () => {
		const response = await signIn({
			userTypeForNewUser: 'supplier',
			profileForNewUser: { companyName: 'Acme Supplies' }
		});

		expect(response.status).toBe(200);
		expect(response.body.isNewUser).toBe(true);
		expect(response.body.token).toBe(`jwt-${state.users[0].id}`);
		expect(state.users).toHaveLength(1);
		expect(state.users[0]).toMatchObject({
			email: 'user@example.com',
			googleId: 'google-1',
			userType: 'supplier',
			profile: { fullName: 'Test User', companyName: 'Acme Supplies' }
		});
		expect(response.body.user).not.toHaveProperty('password');
	});

	test('returns 403 for an inactive existing user', async () => {
		state.users = [activeUser({ isActive: false })];

		const response = await signIn();

		expect(response.status).toBe(403);
		expect(response.body.message).toBe('Account is inactive.');
	});

	test('links Google to an existing user whose profile object is missing', async () => {
		state.users = [activeUser({ googleId: undefined, profile: undefined })];

		const response = await signIn();

		expect(response.status).toBe(200);
		expect(state.users[0].googleId).toBe('google-1');
		expect(state.users[0].email).toBe('user@example.com');
		expect(state.users[0].profile).toEqual({
			fullName: 'Test User',
			avatarUrl: 'https://example.com/avatar.png'
		});
		expect(response.body.isNewUser).toBe(false);
	});

	test('refuses to relink an account to a different Google ID', async () => {
		state.users = [activeUser({ googleId: 'different-google-id', email: 'user@example.com' })];

		const response = await signIn();

		expect(response.status).toBe(409);
		expect(response.body.message).toBe(
			'This account is already linked to a different Google account.'
		);
	});

	test('returns 409 when the Google ID and email match different users', async () => {
		state.users = [
			activeUser({ id: 'by-google', googleId: 'google-1', email: 'other@example.com' }),
			activeUser({ id: 'by-email', googleId: undefined, email: 'user@example.com' })
		];

		const response = await signIn();

		expect(response.status).toBe(409);
		expect(response.body.message).toContain('conflicts with an existing account');
	});

	test('returns 500 when the user lookup fails', async () => {
		state.failGetAll = true;

		const response = await signIn();

		expect(response.status).toBe(500);
		expect(response.body.message).toBe('Could not load your account. Please try again.');
	});

	test('returns 500 when the existing user update fails', async () => {
		state.users = [activeUser()];
		state.failUpdate = true;

		const response = await signIn();

		expect(response.status).toBe(500);
		expect(response.body.message).toBe('Could not update your account. Please try again.');
	});

	test('returns 500 when creating the new user fails', async () => {
		state.failCreate = true;

		const response = await signIn({ userTypeForNewUser: 'customer' });

		expect(response.status).toBe(500);
		expect(response.body.message).toBe('Could not create your account. Please try again.');
	});

	test('returns 500 when the session token cannot be generated', async () => {
		state.users = [activeUser()];
		state.failGenerateToken = true;

		const response = await signIn();

		expect(response.status).toBe(500);
		expect(response.body.message).toBe(
			'Sign-in succeeded but a session could not be created. Please try again.'
		);
	});
});

describe('POST /api/auth/firebase-token', () => {
	beforeEach(resetState);

	test('requires authentication', async () => {
		const response = await postJson('/api/auth/firebase-token', {});

		expect(response.status).toBe(401);
	});

	test('returns 503 when Firebase Admin is not initialized', async () => {
		const response = await postJson('/api/auth/firebase-token', {}, 'valid-jwt');

		expect(response.status).toBe(503);
		expect(response.body.message).toBe('Realtime sign-in is not configured on the server.');
	});

	test('returns 500 when custom token creation fails', async () => {
		state.firebaseApps = [{}];
		state.firebaseError = new Error('permission denied');

		const response = await postJson('/api/auth/firebase-token', {}, 'valid-jwt');

		expect(response.status).toBe(500);
		expect(response.body.message).toBe('Failed to generate Firebase token. Please try again.');
	});

	test('returns a custom token on success', async () => {
		state.firebaseApps = [{}];

		const response = await postJson('/api/auth/firebase-token', {}, 'valid-jwt');

		expect(response.status).toBe(200);
		expect(response.body.firebaseToken).toBe('firebase-user-1');
	});
});
