import { Router, Request, Response } from 'express';
import { FirestoreCollection } from '../data';
import { User, UserProfile } from '../interfaces';
import { generateToken, authenticateToken, AuthenticatedRequest, JwtPayload } from '../auth';
import crypto from 'crypto';
import { OAuth2Client, TokenPayload } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { validateProfileData } from './shared/validation';
import { getGoogleAudiences } from './shared/google-audience';
import { isAllowedAppOrigin } from '../allowed-origins';
import { otpService } from '../services/otp';
import admin from 'firebase-admin';
import { isUserType } from '../user-type';

// Initialize databases
const usersDB = new FirestoreCollection<User>('users');

const router = Router();

// The audience is supplied explicitly to verifyIdToken, so the client itself
// does not need a configured client ID at module load.
const googleClient = new OAuth2Client();

// Log only the message. Error objects from Google/Firestore can carry request
// details we do not want in logs.
const describeError = (error: unknown): string =>
	error instanceof Error ? error.message : 'Unknown error';

// Google verification errors can include the raw ID token in the message
// (e.g. "Invalid token signature: <jwt>"). Classify without logging it.
const describeVerificationFailure = (error: unknown): string => {
	const message = error instanceof Error ? error.message : '';
	if (/audience|recipient/i.test(message)) return 'audience mismatch';
	if (/expired|too late/i.test(message)) return 'expired token';
	if (/signature|segment|envelope|payload/i.test(message)) return 'malformed token';
	return 'token rejected';
};

// --- Google OAuth (server-side redirect) ---

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_STATE_PURPOSE = 'google_oauth';
const OAUTH_STATE_TTL = '10m';

type OAuthState = {
	purpose: typeof OAUTH_STATE_PURPOSE;
	role: User['userType'];
	redirectUri: string;
	nonce: string;
};

function signOAuthState(state: Omit<OAuthState, 'purpose'>): string {
	const secret = process.env.JWT_SECRET;
	if (!secret) throw new Error('JWT_SECRET is not configured.');
	return jwt.sign({ ...state, purpose: OAUTH_STATE_PURPOSE }, secret, {
		expiresIn: OAUTH_STATE_TTL
	});
}

export function verifyOAuthState(value: string): OAuthState | null {
	const secret = process.env.JWT_SECRET;
	if (!secret) return null;
	try {
		const payload = jwt.verify(value, secret) as jwt.JwtPayload & Partial<OAuthState>;
		if (payload.purpose !== OAUTH_STATE_PURPOSE) return null;
		if (!isUserType(payload.role)) return null;
		if (typeof payload.redirectUri !== 'string' || !payload.redirectUri) return null;
		if (!isValidOAuthNonce(payload.nonce)) return null;
		return {
			purpose: OAUTH_STATE_PURPOSE,
			role: payload.role,
			redirectUri: payload.redirectUri,
			nonce: payload.nonce
		};
	} catch {
		return null;
	}
}

export function isAllowedOAuthRedirect(redirectUri: string): boolean {
	try {
		const url = new URL(redirectUri);
		if (url.pathname !== '/auth/callback') return false;
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
		return isAllowedAppOrigin(url.origin);
	} catch {
		return false;
	}
}

const isValidOAuthNonce = (value: unknown): value is string =>
	typeof value === 'string' && value.length >= 16 && value.length <= 128;

function getGoogleOAuthClientId(): string | null {
	// The configured value may be a comma-separated audience list; OAuth needs
	// the primary client id only.
	return getGoogleAudiences()[0] ?? null;
}

async function exchangeGoogleCode(code: string, redirectUri: string): Promise<string> {
	const clientId = getGoogleOAuthClientId();
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
	if (!clientId || !clientSecret) {
		throw new Error('Google OAuth is not configured on the server.');
	}
	const client = new OAuth2Client(clientId, clientSecret);
	const { tokens } = await client.getToken({ code, redirect_uri: redirectUri });
	if (!tokens.id_token) {
		throw new Error('Google did not return an ID token.');
	}
	return tokens.id_token;
}

// --- Authentication Routes ---

/**
 * Endpoint to request an OTP code for a phone number.
 */
router.post('/auth/send-otp', async (req: Request, res: Response) => {
	try {
		const { phoneNumber } = req.body;
		if (!phoneNumber) {
			return res.status(400).json({ message: 'Phone number is required.' });
		}
		if (!otpService.validatePhoneNumber(phoneNumber)) {
			return res
				.status(400)
				.json({ message: 'A valid E.164 phone number is required (e.g. +919999999999).' });
		}

		// Trigger lazy cleanup of expired OTPs
		otpService
			.cleanupExpiredOtps()
			.catch((err) => console.error('Error in lazy OTP cleanup:', err));

		const result = await otpService.sendOtp(phoneNumber);
		if (!result.success) {
			return res.status(429).json({
				message: result.message,
				cooldownRemaining: result.cooldownRemaining
			});
		}

		return res.status(200).json({ message: result.message });
	} catch (error: unknown) {
		console.error('Error in send-otp:', error);
		const errMsg = error instanceof Error ? error.message : 'Failed to send OTP.';
		return res.status(500).json({ message: errMsg });
	}
});

/**
 * Endpoint to verify OTP and log in / initiate new account creation.
 */
router.post('/auth/verify-otp', async (req: Request, res: Response) => {
	try {
		const { phoneNumber, otpCode, userTypeForNewUser } = req.body;
		if (!phoneNumber || !otpCode) {
			return res.status(400).json({ message: 'Phone number and OTP code are required.' });
		}

		// Trigger lazy cleanup of expired OTPs
		otpService
			.cleanupExpiredOtps()
			.catch((err) => console.error('Error in lazy OTP cleanup:', err));

		const verification = await otpService.verifyOtp(phoneNumber, otpCode);
		if (!verification.valid) {
			return res.status(400).json({ message: verification.message || 'Verification failed.' });
		}

		// Check if user exists in the database
		const userSnapshot = await usersDB
			.getCollectionRef()
			.where('phoneNumber', '==', phoneNumber)
			.limit(1)
			.get();
		let user = userSnapshot.empty ? undefined : (userSnapshot.docs[0].data() as User);
		let isNewUser = false;

		if (!user) {
			// If no userType is provided, we assume it's a login attempt for a non-existent account
			if (!userTypeForNewUser) {
				return res.status(404).json({
					message: 'Account not found. Please register first.',
					needsRegister: true
				});
			}

			// New user registration flow
			isNewUser = true;
			if (!['customer', 'expert', 'supplier'].includes(userTypeForNewUser)) {
				return res.status(400).json({
					message: 'Invalid user type. Must be customer, expert, or supplier.',
					needsUserType: true
				});
			}

			const now = new Date().toISOString();
			const newUserId = crypto.randomUUID();
			const newUser: User = {
				id: newUserId,
				phoneNumber: phoneNumber,
				userType: userTypeForNewUser,
				profile: {
					phoneNumber: phoneNumber // sync with profile
				},
				createdAt: now,
				updatedAt: now,
				isActive: true
			};
			user = await usersDB.create(newUser);
		}

		if (!user.isActive) {
			return res.status(403).json({ message: 'Account is inactive. Please contact support.' });
		}

		const token = generateToken({
			id: user.id,
			email: user.email,
			phoneNumber: user.phoneNumber,
			userType: user.userType
		});

		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { password: _, ...userToReturn } = user;

		return res.status(200).json({
			user: userToReturn,
			token,
			isNewUser,
			message: 'OTP verified successfully.'
		});
	} catch (error: unknown) {
		console.error('Error in verify-otp:', error);
		const errMsg = error instanceof Error ? error.message : 'Verification failed.';
		return res.status(500).json({ message: errMsg });
	}
});

router.get('/auth/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
	try {
		const jwtPayload = req.user as JwtPayload;
		if (!jwtPayload || !jwtPayload.id) {
			return res
				.status(401)
				.json({ message: 'Authentication token did not provide valid user details.' });
		}
		const user = await usersDB.findById(jwtPayload.id);
		if (!user) {
			return res.status(404).json({ message: 'User not found based on token.' });
		}
		if (!user.isActive) {
			return res.status(403).json({ message: 'User account is inactive.' });
		}
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { password: _, ...userToReturn } = user;
		res.status(200).json(userToReturn);
	} catch (error: unknown) {
		console.error('Error fetching current user (/auth/me):', error);
		if (error instanceof Error) {
			res.status(500).json({ message: 'Error fetching user details.', error: error.message });
		} else {
			res.status(500).json({ message: 'An unknown error occurred fetching user details.' });
		}
	}
});

export interface GoogleSignInDependencies {
	usersDB: Pick<FirestoreCollection<User>, 'getAll' | 'update' | 'create'>;
	verifyIdToken: (
		idToken: string,
		audience: string[]
	) => Promise<{ getPayload: () => TokenPayload | undefined }>;
	exchangeCode: (code: string, redirectUri: string) => Promise<string>;
	verifyOAuthState: (state: string) => OAuthState | null;
	generateToken: typeof generateToken;
	getGoogleAudiences: () => string[];
	createUserId: () => string;
	now: () => string;
}

const defaultGoogleSignInDependencies: GoogleSignInDependencies = {
	usersDB,
	verifyIdToken: (idToken, audience) => googleClient.verifyIdToken({ idToken, audience }),
	exchangeCode: exchangeGoogleCode,
	verifyOAuthState,
	generateToken,
	getGoogleAudiences,
	createUserId: () => crypto.randomUUID(),
	now: () => new Date().toISOString()
};

/**
 * Build the Google sign-in handler with optional dependency overrides. The
 * production route uses the defaults; tests can supply in-memory stores and a
 * fake token verifier without mocking modules globally.
 */
export const createGoogleSignInHandler = (
	overrides: Partial<GoogleSignInDependencies> = {}
): ((req: Request, res: Response) => Promise<Response | undefined>) => {
	const deps = { ...defaultGoogleSignInDependencies, ...overrides };

	return async (req: Request, res: Response) => {
		const { googleTokenId, googleCode, oauthState, userTypeForNewUser, profileForNewUser } =
			req.body ?? {};

		let resolvedGoogleToken =
			typeof googleTokenId === 'string' && googleTokenId.trim() ? googleTokenId.trim() : '';
		let stateRole: User['userType'] | undefined;

		if (!resolvedGoogleToken) {
			if (
				typeof googleCode !== 'string' ||
				!googleCode.trim() ||
				typeof oauthState !== 'string' ||
				!oauthState
			) {
				return res
					.status(400)
					.json({ message: 'Google ID Token or authorization code is required.' });
			}
			const oauthStatePayload = deps.verifyOAuthState(oauthState);
			if (!oauthStatePayload) {
				return res
					.status(401)
					.json({ message: 'Google sign-in state is invalid or expired. Please try again.' });
			}
			stateRole = oauthStatePayload.role;
			try {
				resolvedGoogleToken = await deps.exchangeCode(
					googleCode.trim(),
					oauthStatePayload.redirectUri
				);
			} catch (exchangeError: unknown) {
				console.warn(
					'Google OAuth code exchange failed:',
					describeVerificationFailure(exchangeError)
				);
				return res
					.status(401)
					.json({ message: 'Google sign-in could not be completed. Please try again.' });
			}
		}

		// Resolve the audience at request time so the route does not depend on
		// import order or when dotenv is initialized.
		const googleAudiences = deps.getGoogleAudiences();
		if (googleAudiences.length === 0) {
			console.error('Google Sign-In is not configured: set GOOGLE_CLIENT_ID or GOOGLE_CLIENT_IDS.');
			return res.status(500).json({ message: 'Google Sign-In is not configured on the server.' });
		}

		try {
			// Verify the ID token against every allowed web client. A mismatch is a
			// bad credential (401), not an internal server failure (500).
			let ticket;
			try {
				ticket = await deps.verifyIdToken(resolvedGoogleToken, googleAudiences);
			} catch (verificationError: unknown) {
				console.warn(
					'Google ID token verification failed:',
					describeVerificationFailure(verificationError)
				);
				return res.status(401).json({
					message: 'Google sign-in could not be verified. Please try again.'
				});
			}

			const payload = ticket.getPayload();
			if (!payload) {
				return res.status(400).json({ message: 'Invalid Google token payload.' });
			}

			const {
				sub: googleId,
				email,
				email_verified: emailVerified,
				name,
				picture: avatarUrl
			} = payload;
			if (typeof googleId !== 'string' || !googleId) {
				return res.status(400).json({ message: 'Google account ID not found in token.' });
			}
			if (typeof email !== 'string' || !email) {
				return res.status(400).json({ message: 'Email not found in Google token.' });
			}
			if (emailVerified === false) {
				return res.status(403).json({ message: 'Google account email is not verified.' });
			}

			const displayName = typeof name === 'string' ? name : undefined;
			const pictureUrl = typeof avatarUrl === 'string' ? avatarUrl : undefined;
			const normalizedEmail = email.toLowerCase();
			let users: User[];
			try {
				users = await deps.usersDB.getAll();
			} catch (lookupError: unknown) {
				console.error('Google Sign-In user lookup failed:', describeError(lookupError));
				return res.status(500).json({ message: 'Could not load your account. Please try again.' });
			}

			// Prefer the Google-ID link. If the token's email belongs to a different
			// user record, refuse instead of silently choosing one of them.
			const userByGoogleId = users.find((candidate: User) => candidate.googleId === googleId);
			const userByEmail = users.find(
				(candidate: User) =>
					typeof candidate.email === 'string' && candidate.email.toLowerCase() === normalizedEmail
			);

			if (userByGoogleId && userByEmail && userByGoogleId.id !== userByEmail.id) {
				console.error(
					'Google Sign-In account conflict: the Google ID and email match different users.'
				);
				return res.status(409).json({
					message: 'This Google account conflicts with an existing account. Please contact support.'
				});
			}

			let user = userByGoogleId ?? userByEmail;
			const now = deps.now();
			let isNewUser = false; // Flag to indicate if a new user was created

			if (user) {
				// --- Existing User Login Flow ---
				if (!user.isActive) {
					return res.status(403).json({ message: 'Account is inactive.' });
				}

				// Never replace an existing Google link with a different Google account.
				if (user.googleId && user.googleId !== googleId) {
					return res.status(409).json({
						message: 'This account is already linked to a different Google account.'
					});
				}

				// Older records may not have a profile object. Avoid writing
				// `undefined` into Firestore, which rejects undefined field values.
				const storedProfile =
					user.profile && typeof user.profile === 'object' && !Array.isArray(user.profile)
						? user.profile
						: {};
				const profile: UserProfile = { ...storedProfile };
				if (!profile.fullName && displayName) profile.fullName = displayName;
				if (!profile.avatarUrl && pictureUrl) profile.avatarUrl = pictureUrl;

				// Link the Google account to a user who originally registered by
				// email/phone. The Google ID and email are the only fields we link.
				user.googleId = user.googleId || googleId;
				user.email = user.email || normalizedEmail;
				user.profile = profile;
				user.updatedAt = now;

				try {
					const updatedUser = await deps.usersDB.update(user.id, {
						googleId: user.googleId,
						email: user.email,
						profile: user.profile,
						updatedAt: user.updatedAt
					});
					if (!updatedUser) {
						throw new Error('User document disappeared during update.');
					}
					user = updatedUser;
				} catch (updateError: unknown) {
					console.error('Google Sign-In user update failed:', describeError(updateError));
					return res.status(500).json({
						message: 'Could not update your account. Please try again.'
					});
				}
			} else {
				// --- New User Registration Flow ---
				isNewUser = true; // Set the flag to true
				if (
					stateRole &&
					typeof userTypeForNewUser === 'string' &&
					userTypeForNewUser &&
					userTypeForNewUser !== stateRole
				) {
					return res.status(400).json({
						message: 'The requested account type does not match this sign-in.'
					});
				}
				const effectiveUserType = stateRole ?? userTypeForNewUser;
				if (!isUserType(effectiveUserType)) {
					return res.status(400).json({
						message:
							"This Google account is not registered. Please provide a 'userTypeForNewUser' (customer, expert, or supplier) to create a new account."
					});
				}

				if (
					profileForNewUser !== undefined &&
					profileForNewUser !== null &&
					(typeof profileForNewUser !== 'object' || Array.isArray(profileForNewUser))
				) {
					return res.status(400).json({
						message: "'profileForNewUser' must be an object when provided."
					});
				}

				const profileData = {
					fullName: displayName,
					avatarUrl: pictureUrl,
					...(profileForNewUser || {}) // Merge any additional profile data from frontend
				};

				const profileValidation = validateProfileData(profileData, effectiveUserType);
				if (!profileValidation.valid) {
					return res.status(400).json({ message: profileValidation.message });
				}

				const newUserId = deps.createUserId();
				const newUser: User = {
					id: newUserId,
					email: normalizedEmail,
					googleId,
					userType: effectiveUserType,
					profile: profileValidation.validatedProfile,
					createdAt: now,
					updatedAt: now,
					isActive: true
				};

				try {
					user = await deps.usersDB.create(newUser);
				} catch (createError: unknown) {
					console.error('Google Sign-In user creation failed:', describeError(createError));
					return res.status(500).json({
						message: 'Could not create your account. Please try again.'
					});
				}
			}

			// --- Generate Token and Respond ---
			let token: string;
			try {
				token = deps.generateToken({
					id: user.id,
					email: user.email || '',
					phoneNumber: user.phoneNumber || '',
					userType: user.userType
				});
			} catch (tokenError: unknown) {
				console.error('Google Sign-In token generation failed:', describeError(tokenError));
				return res.status(500).json({
					message: 'Sign-in succeeded but a session could not be created. Please try again.'
				});
			}

			// eslint-disable-next-line @typescript-eslint/no-unused-vars
			const { password: _, ...userToReturn } = user;
			return res.status(200).json({
				user: userToReturn,
				token,
				isNewUser, // Include the flag in the response
				message: 'Google Sign-In successful.'
			});
		} catch (error: unknown) {
			console.error('Unexpected Google Sign-In error:', describeError(error));
			return res.status(500).json({ message: 'Server error during Google Sign-In.' });
		}
	};
};

router.get('/auth/google/start', (req, res) => {
	try {
		const role = req.query.role;
		const redirectUri = typeof req.query.redirect_uri === 'string' ? req.query.redirect_uri : '';
		const nonce = typeof req.query.nonce === 'string' ? req.query.nonce.trim() : '';
		if (!isUserType(role)) {
			return res.status(400).json({ message: 'A valid role is required.' });
		}
		if (!redirectUri || !isAllowedOAuthRedirect(redirectUri)) {
			return res.status(400).json({ message: 'A valid app redirect URI is required.' });
		}
		if (!isValidOAuthNonce(nonce)) {
			return res.status(400).json({ message: 'A valid sign-in nonce is required.' });
		}
		const clientId = getGoogleOAuthClientId();
		if (!clientId || !process.env.GOOGLE_CLIENT_SECRET?.trim()) {
			return res.status(500).json({ message: 'Google OAuth is not configured on the server.' });
		}
		const state = signOAuthState({ role, redirectUri, nonce });
		const authorizeUrl = new URL(GOOGLE_AUTHORIZE_URL);
		authorizeUrl.searchParams.set('client_id', clientId);
		authorizeUrl.searchParams.set('redirect_uri', redirectUri);
		authorizeUrl.searchParams.set('response_type', 'code');
		authorizeUrl.searchParams.set('scope', 'openid email profile');
		authorizeUrl.searchParams.set('state', state);
		authorizeUrl.searchParams.set('prompt', 'select_account');
		return res.redirect(authorizeUrl.toString());
	} catch (error) {
		console.error('Google OAuth start failed:', describeError(error));
		return res.status(500).json({ message: 'Could not start Google sign-in. Please try again.' });
	}
});

router.post('/auth/google', createGoogleSignInHandler());

// --- Firebase Token Exchange Endpoint ---
export interface FirebaseTokenDependencies {
	admin: {
		apps?: unknown[] | null;
		auth: () => {
			createCustomToken: (uid: string, claims?: object) => Promise<string>;
		};
	};
}

const defaultFirebaseTokenDependencies: FirebaseTokenDependencies = {
	admin: admin as unknown as FirebaseTokenDependencies['admin']
};

export const createFirebaseTokenHandler = (
	overrides: Partial<FirebaseTokenDependencies> = {}
): ((req: AuthenticatedRequest, res: Response) => Promise<Response | undefined>) => {
	const deps = { ...defaultFirebaseTokenDependencies, ...overrides };

	return async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;

			if (!user || !user.id) {
				return res.status(401).json({ message: 'Invalid user authentication.' });
			}

			// Without a Firebase app, createCustomToken throws inside the route and
			// surfaces as an opaque 500. Fail with a diagnosable service error.
			if (!deps.admin.apps || !deps.admin.apps.length) {
				console.error('Firebase Admin is not initialized; cannot generate a custom token.');
				return res.status(503).json({
					message: 'Realtime sign-in is not configured on the server.'
				});
			}

			// Generate a Firebase custom token for the authenticated user
			const firebaseToken = await deps.admin.auth().createCustomToken(user.id, {
				userType: user.userType,
				email: user.email || '',
				phoneNumber: user.phoneNumber || ''
			});

			return res.status(200).json({ firebaseToken });
		} catch (error: unknown) {
			// Log only the message: SDK errors can carry request metadata, and the
			// client only needs the stable failure message.
			console.error('Firebase token generation failed:', describeError(error));
			return res.status(500).json({
				message: 'Failed to generate Firebase token. Please try again.'
			});
		}
	};
};

router.post('/auth/firebase-token', authenticateToken, createFirebaseTokenHandler());

export default router;
