import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	class ApiError extends Error {
		status: number;
		data?: { message?: string; cooldownRemaining?: number };

		constructor(
			message: string,
			status: number,
			data?: { message?: string; cooldownRemaining?: number }
		) {
			super(message);
			this.name = 'ApiError';
			this.status = status;
			this.data = data;
		}
	}

	return {
		ApiError,
		getMe: vi.fn(),
		getFirebaseToken: vi.fn(),
		sendOtp: vi.fn(),
		verifyOtp: vi.fn(),
		googleLogin: vi.fn(),
		signInWithCustomToken: vi.fn(),
		signOut: vi.fn(),
		resetAgentState: vi.fn(),
		auth: { currentUser: null as { uid: string } | null }
	};
});

vi.mock('$app/environment', () => ({ browser: true }));
vi.mock('$lib/firebase', () => ({ auth: mocks.auth }));
vi.mock('$lib/states/agent.svelte', () => ({ resetAgentState: mocks.resetAgentState }));
vi.mock('firebase/auth', () => ({
	signInWithCustomToken: mocks.signInWithCustomToken,
	signOut: mocks.signOut
}));
vi.mock('$lib/api', () => ({
	default: {
		getMe: mocks.getMe,
		getFirebaseToken: mocks.getFirebaseToken,
		sendOtp: mocks.sendOtp,
		verifyOtp: mocks.verifyOtp,
		googleLogin: mocks.googleLogin
	},
	ApiError: mocks.ApiError
}));

const user = {
	id: 'user-1',
	email: 'user@example.com',
	userType: 'customer' as const,
	profile: { fullName: 'Test User' }
};

function jwt(expSecondsFromNow: number): string {
	const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expSecondsFromNow }));
	return `header.${payload.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.signature`;
}

async function importAuth() {
	vi.resetModules();
	return import('./auth.svelte');
}

describe('auth state', () => {
	beforeEach(() => {
		localStorage.clear();
		mocks.auth.currentUser = null;
		mocks.getMe.mockReset();
		mocks.getFirebaseToken.mockReset().mockResolvedValue({ firebaseToken: 'firebase-token' });
		mocks.sendOtp.mockReset();
		mocks.verifyOtp.mockReset();
		mocks.googleLogin.mockReset();
		mocks.signInWithCustomToken.mockReset().mockResolvedValue({
			user: { uid: 'firebase-uid', email: user.email }
		});
		mocks.signOut.mockReset().mockResolvedValue(undefined);
		mocks.resetAgentState.mockReset();
	});

	it('clears an expired stored token and surfaces the session error', async () => {
		localStorage.setItem('authToken', jwt(-60));

		const { authState } = await importAuth();

		expect(authState.isLoading).toBe(false);
		expect(authState.isAuthenticated).toBe(false);
		expect(authState.user).toBeNull();
		expect(authState.token).toBeNull();
		expect(authState.error).toBe('Session expired. Please log in again.');
		expect(localStorage.getItem('authToken')).toBeNull();
		expect(mocks.getMe).not.toHaveBeenCalled();
	});

	it('restores a valid token by re-validating against /me', async () => {
		const token = jwt(3600);
		localStorage.setItem('authToken', token);
		mocks.getMe.mockResolvedValue(user);

		const { authState, getAuthState } = await importAuth();
		await vi.waitFor(() => expect(authState.isAuthenticated).toBe(true));

		expect(getAuthState().user).toMatchObject({ id: 'user-1' });
		expect(authState.isLoading).toBe(false);
		expect(authState.error).toBeNull();
		expect(localStorage.getItem('authToken')).toBe(token);
		expect(JSON.parse(localStorage.getItem('authUser') ?? '{}')).toMatchObject({ id: 'user-1' });
		expect(mocks.signInWithCustomToken).toHaveBeenCalledWith(mocks.auth, 'firebase-token');
		expect(mocks.resetAgentState).toHaveBeenCalled();
	});

	it('logs out when /me rejects the token', async () => {
		localStorage.setItem('authToken', jwt(3600));
		mocks.getMe.mockRejectedValue(
			new mocks.ApiError('Unauthorized', 401, { message: 'Invalid session' })
		);

		const { authState } = await importAuth();
		await vi.waitFor(() => expect(authState.isLoading).toBe(false));

		expect(authState.isAuthenticated).toBe(false);
		expect(authState.error).toBe('Invalid session');
		expect(localStorage.getItem('authToken')).toBeNull();
	});

	it('keeps the cached session when /me fails with a server error', async () => {
		const token = jwt(3600);
		localStorage.setItem('authToken', token);
		localStorage.setItem('authUser', JSON.stringify(user));
		mocks.getMe.mockRejectedValue(
			new mocks.ApiError('Internal Server Error', 500, { message: 'Backend restarting' })
		);

		const { authState } = await importAuth();
		await vi.waitFor(() => expect(authState.isLoading).toBe(false));

		expect(authState.isAuthenticated).toBe(true);
		expect(authState.user).toMatchObject({ id: 'user-1' });
		expect(authState.token).toBe(token);
		expect(authState.error).toBeNull();
		expect(localStorage.getItem('authToken')).toBe(token);
	});

	it('keeps the OTP cooldown message and error in state when sending fails', async () => {
		mocks.getMe.mockResolvedValue(null);
		const { authState, sendOtp } = await importAuth();
		mocks.sendOtp.mockRejectedValue(
			new mocks.ApiError('Too many requests', 429, {
				message: 'Please wait before requesting another OTP.',
				cooldownRemaining: 42
			})
		);

		const result = await sendOtp('+919999999999');

		expect(result).toEqual({
			success: false,
			message: 'Please wait before requesting another OTP.',
			cooldownRemaining: 42
		});
		expect(authState.error).toBe('Please wait before requesting another OTP.');
		expect(authState.isLoading).toBe(false);
	});

	it('persists the session after a successful OTP verification', async () => {
		mocks.getMe.mockResolvedValue(null);
		const { authState, verifyOtp } = await importAuth();
		mocks.verifyOtp.mockResolvedValue({ user, token: 'session-token', isNewUser: false });

		const response = await verifyOtp('+919999999999', '123456');

		expect(response.token).toBe('session-token');
		expect(authState.isAuthenticated).toBe(true);
		expect(authState.user).toMatchObject({ id: 'user-1' });
		expect(authState.isLoading).toBe(false);
		expect(localStorage.getItem('authToken')).toBe('session-token');
	});

	it('clears storage, Firebase and agent state on logout', async () => {
		mocks.getMe.mockResolvedValue(null);
		const { authState, verifyOtp, logout } = await importAuth();
		mocks.verifyOtp.mockResolvedValue({ user, token: 'session-token', isNewUser: false });
		await verifyOtp('+919999999999', '123456');

		mocks.auth.currentUser = { uid: 'firebase-uid' };
		await logout();

		expect(authState.isAuthenticated).toBe(false);
		expect(authState.token).toBeNull();
		expect(authState.user).toBeNull();
		expect(localStorage.getItem('authToken')).toBeNull();
		expect(localStorage.getItem('authUser')).toBeNull();
		expect(mocks.signOut).toHaveBeenCalledWith(mocks.auth);
		expect(mocks.resetAgentState).toHaveBeenCalled();
	});

	it('preserves the ApiError status and message when Google login fails', async () => {
		mocks.getMe.mockResolvedValue(null);
		const { googleLogin } = await importAuth();
		const apiError = new mocks.ApiError('Unauthorized', 401, {
			message: 'Google token is invalid or expired.'
		});
		mocks.googleLogin.mockRejectedValue(apiError);

		await expect(googleLogin({ googleTokenId: 'google-token' })).rejects.toBe(apiError);
	});

	it('surfaces the network message when Google login fails with a plain Error', async () => {
		mocks.getMe.mockResolvedValue(null);
		const { googleLogin } = await importAuth();
		mocks.googleLogin.mockRejectedValue(new Error('Network request failed'));

		await expect(googleLogin({ googleTokenId: 'google-token' })).rejects.toThrow(
			'Network request failed'
		);
	});

	it('passes the OAuth callback payload through to the API', async () => {
		mocks.getMe.mockResolvedValue(null);
		const { googleLogin } = await importAuth();
		mocks.googleLogin.mockResolvedValue({ user, token: 'session-token', isNewUser: false });

		const payload = {
			googleCode: 'oauth-code',
			redirectUri: 'http://localhost:5173/auth/callback',
			oauthState: 'signed-state'
		};
		await googleLogin(payload);

		expect(mocks.googleLogin).toHaveBeenCalledWith(payload);
	});
});
