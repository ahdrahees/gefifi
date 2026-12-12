import { browser } from '$app/environment';
import apiClient from '$lib/api';
import type { AuthUser } from '$lib/types';
import { auth } from '$lib/firebase';
import { signInWithCustomToken, signOut } from 'firebase/auth';
import { resetAgentState } from '$lib/states/agent.svelte';
import { logTiming, now } from '$lib/perf/auth-timing';

export type { AuthUser }; // Re-export AuthUser for other modules

export interface AuthState {
	isAuthenticated: boolean;
	user: AuthUser | null;
	token: string | null;
	error: string | null; // For login/registration errors
	isLoading: boolean; // To indicate auth state is being determined
}

/**
 * Reactive authentication state (Svelte 5 runes). Import this directly in
 * components and read fields in templates or `$derived` expressions.
 *
 * Plain `.ts` modules that only need a one-off, non-reactive read (API clients)
 * should call `getAuthState()` instead of subscribing to anything.
 */
// api.ts imports auth state, so importing ApiError back into this module
// creates a cycle. During startup `loadUserFromStorage()` can observe a failed
// request before `ApiError` is initialized; a structural check avoids the TDZ.
type ApiErrorLike = {
	status: number;
	data?: { message?: string; cooldownRemaining?: number };
};

function isApiErrorLike(error: unknown): error is ApiErrorLike {
	return Boolean(
		error &&
		typeof error === 'object' &&
		'status' in error &&
		typeof (error as { status?: unknown }).status === 'number'
	);
}

export const authState = $state<AuthState>({
	isAuthenticated: false,
	user: null,
	token: null,
	error: null,
	isLoading: true // Start with loading true on app initialization
});

// Incremented whenever a newer login/logout starts. Startup restoration checks
// this before applying a late /auth/me result so it cannot overwrite a newer
// OAuth or OTP login.
let authGeneration = 0;

/**
 * Returns the current auth state synchronously.
 * Reads are plain property reads on the `$state` proxy, so the returned object
 * is a live view rather than a copy.
 */
export function getAuthState(): AuthState {
	return authState;
}

// Helper to parse JWT (client-side) to get basic info like expiry
// WARNING: This does NOT validate the token's signature. Signature validation MUST happen on the server.
function parseJwt(token: string): { exp?: number; [key: string]: unknown } | null {
	if (!token) return null;
	try {
		const base64Url = token.split('.')[1];
		if (!base64Url) return null;
		const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
		const jsonPayload = decodeURIComponent(
			atob(base64)
				.split('')
				.map(function (c) {
					return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
				})
				.join('')
		);
		return JSON.parse(jsonPayload);
	} catch (e) {
		console.error('Failed to parse JWT:', e);
		return null;
	}
}

// Helper function to update the state and localStorage
export async function updateAuthData(
	token: string | null,
	user: AuthUser | null,
	error: string | null = null
) {
	authGeneration += 1;
	// Reset agent session state whenever authentication state changes (logout or re-login)
	resetAgentState();

	Object.assign(authState, {
		isAuthenticated: !!(token && user),
		user,
		token,
		error,
		isLoading: false
	});

	if (browser) {
		if (token && user) {
			localStorage.setItem('authToken', token);
			localStorage.setItem('authUser', JSON.stringify(user));
			// New: Silently sign into Firebase in the background
			await signInToFirebase(token);
		} else {
			localStorage.removeItem('authToken');
			localStorage.removeItem('authUser');
			// New: Sign out of Firebase when logging out
			if (auth.currentUser) {
				await signOut(auth);
				console.log('[Firebase] User signed out.');
			}
		}
	}
}

/**
 * Replaces the user object in auth state without touching the token, storage,
 * Firebase or agent state. Used after profile updates.
 */
export function setAuthUser(user: AuthUser | null) {
	authState.user = user;
}

// Function to load user state from localStorage on app startup
export async function loadUserFromStorage() {
	if (!browser) {
		Object.assign(authState, {
			isAuthenticated: false,
			user: null,
			token: null,
			error: null,
			isLoading: false // No localStorage on server
		});
		return;
	}

	const restoreGeneration = ++authGeneration;
	authState.isLoading = true;
	authState.error = null;
	const token = localStorage.getItem('authToken');
	let storedUser: AuthUser | null = null;
	try {
		const rawUser = localStorage.getItem('authUser');
		storedUser = rawUser ? (JSON.parse(rawUser) as AuthUser) : null;
	} catch {
		storedUser = null;
	}

	if (token) {
		const decodedToken = parseJwt(token);
		if (decodedToken && decodedToken.exp && decodedToken.exp * 1000 > Date.now()) {
			// Token exists and not expired (client-side check)
			// Now, verify with backend by fetching user profile
			try {
				// The apiClient's getMe method reads the token from `getAuthState()`,
				// which is updated by updateAuthData.
				// For loadUserFromStorage, we ensure the token is set before calling getMe.
				// We must ensure the token is in the state *before* apiClient.getMe() is called by it internally.
				// The most robust way is to ensure `authState.token` is set if a token is read from localStorage.
				authState.token = token; // Temporarily set token for api.ts
				authState.isAuthenticated = false;
				authState.user = null;

				const freshUser = await apiClient.getMe();
				// A newer login may have completed while /me was in flight.
				if (restoreGeneration !== authGeneration) return;
				await updateAuthData(token, freshUser); // This updates the state correctly with the fresh user AND signs into Firebase
			} catch (apiError: unknown) {
				if (restoreGeneration !== authGeneration) return;

				const rejectedSession =
					isApiErrorLike(apiError) &&
					(apiError.status === 401 || apiError.status === 403 || apiError.status === 404);

				if (rejectedSession) {
					console.warn(
						'Token re-validation with /api/auth/me was rejected, logging out:',
						(apiError as { message?: string }).message
					);
					let errorMessage = 'Session expired or invalid.';
					if (isApiErrorLike(apiError) && apiError.data?.message) {
						errorMessage = apiError.data.message;
					}
					void updateAuthData(null, null, errorMessage);
					return;
				}

				// A restarting backend, a 5xx, or a network blip is not an
				// invalid session. Keep the cached user and retry Firebase in the
				// background rather than silently logging the user out.
				console.warn(
					'Token re-validation with /api/auth/me failed; keeping the cached session:',
					(apiError as { message?: string }).message
				);
				if (storedUser) {
					Object.assign(authState, {
						isAuthenticated: true,
						user: storedUser,
						token,
						error: null,
						isLoading: false
					});
					void signInToFirebase(token);
				} else {
					void updateAuthData(null, null, 'Could not restore your session. Please sign in again.');
				}
			}
		} else {
			// Token expired or invalid
			if (restoreGeneration === authGeneration) {
				void updateAuthData(null, null, 'Session expired. Please log in again.');
			}
		}
	} else {
		// No token found
		if (restoreGeneration !== authGeneration) return;
		void updateAuthData(null, null);
	}
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			promise,
			new Promise<T>((_, reject) => {
				timer = setTimeout(() => reject(new Error(message)), ms);
			})
		]);
	} finally {
		if (timer) clearTimeout(timer);
	}
}

// New: Firebase Sign-In Logic
async function signInToFirebase(_sessionToken: string) {
	const generation = authGeneration;
	try {
		console.log('[Firebase] Requesting custom token from backend...');
		const tokenRequestStart = now();
		// Firebase realtime is ancillary. A stalled token request must not keep
		// the auth overlay and every route inert indefinitely.
		const response = await withTimeout(
			apiClient.getFirebaseToken(),
			5_000,
			'Firebase token request timed out'
		); // API client will use the sessionToken
		logTiming('/auth/firebase-token', tokenRequestStart);
		const firebaseToken = response.firebaseToken;

		if (firebaseToken) {
			// A logout may have advanced the generation while the token request
			// was in flight. Never re-establish Firebase after that.
			if (generation !== authGeneration) return;
			console.log('[Firebase] Signing in with custom token...');
			const signInStart = now();
			const userCredential = await signInWithCustomToken(auth, firebaseToken);
			if (generation !== authGeneration) {
				// Only clear Firebase if this stale attempt is still the current
				// identity; a newer login may already have replaced it.
				if (auth.currentUser?.uid === userCredential.user.uid) {
					await signOut(auth);
				}
				return;
			}
			logTiming('signInWithCustomToken', signInStart);
			console.log('[Firebase] Silent sign-in successful. User is authenticated.', {
				uid: userCredential.user.uid,
				email: userCredential.user.email
			});
		} else {
			console.error('[Firebase] No firebase token received from backend');
		}
	} catch (error) {
		console.error('[Firebase] Silent sign-in failed:', error);
		// This is not a critical failure for the app's main auth,
		// but real-time features will not work.
	}
}

// Logout function
export async function logout() {
	await updateAuthData(null, null);
}

// Define types for Google Sign-In Flow
interface GoogleLoginPayload {
	/** Legacy GIS credential. Kept optional for compatibility. */
	googleTokenId?: string;
	/** Server-side OAuth callback code. */
	googleCode?: string;
	/** Redirect URI registered with Google and sent to the backend. */
	redirectUri?: string;
	/** Signed OAuth state returned by the backend. */
	oauthState?: string;
	userTypeForNewUser?: 'customer' | 'expert' | 'supplier';
}
interface GoogleAuthResponse {
	user: AuthUser;
	token: string;
	isNewUser: boolean;
	message?: string;
}

export async function sendOtp(
	phoneNumber: string
): Promise<{ success: boolean; message: string; cooldownRemaining?: number }> {
	authState.isLoading = true;
	authState.error = null;
	try {
		const response = await apiClient.sendOtp(phoneNumber);
		authState.isLoading = false;
		return {
			success: true,
			message: response.message
		};
	} catch (err: unknown) {
		let errorMessage = 'Failed to send OTP. Please try again.';
		let cooldownRemaining: number | undefined;
		if (isApiErrorLike(err)) {
			errorMessage = err.data?.message || errorMessage;
			cooldownRemaining = err.data?.cooldownRemaining;
		} else if (err instanceof Error) {
			errorMessage = err.message;
		}
		authState.isLoading = false;
		authState.error = errorMessage;
		return {
			success: false,
			message: errorMessage,
			cooldownRemaining
		};
	}
}

export async function verifyOtp(
	phoneNumber: string,
	otpCode: string,
	userTypeForNewUser?: 'customer' | 'expert' | 'supplier'
): Promise<{ user: AuthUser; token: string; isNewUser: boolean; message?: string }> {
	authState.isLoading = true;
	authState.error = null;
	try {
		const response = await apiClient.verifyOtp(phoneNumber, otpCode, userTypeForNewUser);
		if (response.user && response.token) {
			await updateAuthData(response.token, response.user);
			return response;
		} else {
			throw new Error('Verification response was incomplete.');
		}
	} catch (err: unknown) {
		let errorMessage = 'Verification failed. Please try again.';
		if (isApiErrorLike(err) && err.data?.message) {
			errorMessage = err.data.message;
		} else if (err instanceof Error) {
			errorMessage = err.message;
		}
		await updateAuthData(null, null, errorMessage);
		throw new Error(errorMessage);
	}
}

export async function googleLogin(payload: GoogleLoginPayload): Promise<GoogleAuthResponse> {
	authState.isLoading = true;
	authState.error = null;
	try {
		const requestStart = now();
		const response = await apiClient.googleLogin(payload);
		logTiming('/auth/google', requestStart);
		if (response.user && response.token) {
			const updateAuthStart = now();
			await updateAuthData(response.token, response.user);
			logTiming('updateAuthData', updateAuthStart);
			return response; // Return the full response including isNewUser
		} else {
			throw new Error('Google Sign-In response was incomplete.');
		}
	} catch (err: unknown) {
		let errorMessage = 'Google Sign-In failed. Please try again later.';
		if (isApiErrorLike(err) && err.data?.message) {
			errorMessage = err.data.message;
		} else if (err instanceof Error) {
			errorMessage = err.message;
		}
		await updateAuthData(null, null, errorMessage);
		if (isApiErrorLike(err)) {
			throw err;
		}
		throw new Error(errorMessage);
	}
}

// Automatically load user from storage when this module is first imported on the client-side.
// This ensures that on app load, we attempt to restore session state.
if (browser) {
	loadUserFromStorage();
}
