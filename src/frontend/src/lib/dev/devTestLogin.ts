// Dev-only seeded test-user login.
//
// This module is imported with a dynamic import guarded by
// `import.meta.env.DEV` (login page). Vite folds that flag to `false` in
// production builds, Rollup drops the import, and this file is never emitted
// into a production bundle. Its endpoints (`/__dev-test/*`) are implemented in
// `vite.local.config.ts`, which is only used by `vite dev` — not by
// `vite build` and never by the Express server. Do not import this module
// statically from production code.
import type { AuthUser } from '$lib/types';

export interface DevTestUser {
	id: string;
	email: string;
	userType: AuthUser['userType'];
	name: string;
}

interface DevTestLoginResponse {
	token: string;
	user: AuthUser;
}

async function readJson<T>(response: Response): Promise<T> {
	if (!response.ok) {
		let message = `Dev test login failed (${response.status}).`;
		try {
			const body = (await response.json()) as { message?: string };
			if (body?.message) message = body.message;
		} catch {
			// Keep the status-based message.
		}
		throw new Error(message);
	}
	return (await response.json()) as T;
}

export async function fetchDevTestUsers(): Promise<DevTestUser[]> {
	try {
		const response = await fetch('/__dev-test/users', { cache: 'no-store' });
		const body = await readJson<{ users: DevTestUser[] }>(response);
		return body.users ?? [];
	} catch {
		return [];
	}
}

export async function devTestLogin(userId: string): Promise<DevTestLoginResponse> {
	const response = await fetch('/__dev-test/login', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ userId })
	});
	return readJson<DevTestLoginResponse>(response);
}
