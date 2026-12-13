import { describe, expect, test } from 'bun:test';
import jwt from 'jsonwebtoken';
import { authenticateToken } from './auth';

const secret = process.env.JWT_SECRET;

function invoke(token: string): Promise<{ status: number; body?: unknown; next: boolean }> {
	return new Promise((resolve) => {
		const req = { headers: { authorization: `Bearer ${token}` } } as never;
		const res = {
			statusCode: 200,
			status(code: number) {
				this.statusCode = code;
				return this;
			},
			json(body: unknown) {
				resolve({ status: this.statusCode, body, next: false });
				return this;
			}
		};
		authenticateToken(req, res as never, () => resolve({ status: 200, next: true }));
	});
}

describe('authenticateToken', () => {
	test('accepts a session token with user identity claims', async () => {
		if (!secret) throw new Error('JWT_SECRET must be set for auth tests');
		const token = jwt.sign(
			{ id: 'user-1', email: 'user@example.com', userType: 'customer' },
			secret,
			{ expiresIn: '1h' }
		);
		expect(await invoke(token)).toEqual({ status: 200, next: true });
	});

	test('rejects an OAuth state token used as a session', async () => {
		if (!secret) throw new Error('JWT_SECRET must be set for auth tests');
		const token = jwt.sign(
			{ purpose: 'google_oauth', role: 'customer', redirectUri: 'https://app.test/auth/callback' },
			secret,
			{ expiresIn: '10m' }
		);
		const result = await invoke(token);
		expect(result.status).toBe(403);
		expect(result.next).toBe(false);
	});
});
