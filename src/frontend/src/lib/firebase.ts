// gefifi-2/src/frontend/src/lib/firebase.ts

import { browser } from '$app/environment';
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator, type Functions } from 'firebase/functions';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';

/**
 * Your web app's Firebase configuration.
 * These variables are loaded from the .env file by Vite.
 *
 * Make sure you have a .env file in the root of your project with these values.
 */
const firebaseConfig = {
	apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
	authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
	projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
	storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
	messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
	appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// --- App Initialization (Singleton Pattern) ---
// Firebase is a browser-only service for this app. During prerendering (the
// public landing, privacy, and terms pages) there is no API key or auth state,
// and `getAuth()` would throw. Keep the services uninitialized on the server;
// every consumer only touches them from client-side code.
let app: FirebaseApp;
let auth: Auth;
let functions: Functions;
let db: Firestore;

if (browser) {
	if (!getApps().length) {
		app = initializeApp(firebaseConfig);
		console.log('[Firebase] Firebase App initialized.');
	} else {
		app = getApps()[0];
		console.log('[Firebase] Re-using existing Firebase App instance.');
	}

	auth = getAuth(app);
	functions = getFunctions(app, 'asia-south1');
	db = getFirestore(app);
}

// --- Emulator Connection (opt-in) ---
// Emulators are never assumed. A regular dev session talks to the live Firebase
// project. Remote QA sessions (for example the 8444 origin) also run a Vite dev
// server, but the browser cannot reach localhost:9099/8080/5001 from there, so
// connecting unconditionally breaks realtime sign-in.
const EMULATORS_ENABLED =
	import.meta.env.DEV && import.meta.env.VITE_FIREBASE_USE_EMULATORS === 'true';

const EMULATOR_PORTS = {
	auth: 9099,
	functions: 5001,
	firestore: 8080
} as const;

/**
 * Emulator host override, for the rare case where the emulators run on another
 * machine. Accepts a bare hostname/IP (optionally with a scheme and port; the
 * port is ignored because each product has a fixed emulator port). Defaults to
 * localhost so the common case needs no configuration.
 */
function resolveEmulatorHost(value: string | undefined): string {
	const raw = value?.trim();
	if (!raw) return 'localhost';

	try {
		const url = new URL(raw.includes('://') ? raw : `http://${raw}`);
		return url.hostname || 'localhost';
	} catch {
		console.warn('[Firebase] Invalid VITE_FIREBASE_EMULATOR_HOST; falling back to localhost.');
		return 'localhost';
	}
}

const emulatorHost = resolveEmulatorHost(import.meta.env.VITE_FIREBASE_EMULATOR_HOST);

// The Firebase app and its services survive HMR, but this module is re-evaluated
// on hot reload. A module-level flag would reset, so keep the duplicate-connect
// guard on globalThis too.
type FirebaseEmulatorGlobal = typeof globalThis & {
	__gefifiFirebaseEmulatorsConnected?: boolean;
};

function hasConnectedEmulators(): boolean {
	return Boolean((globalThis as FirebaseEmulatorGlobal).__gefifiFirebaseEmulatorsConnected);
}

function markEmulatorsConnected(): void {
	(globalThis as FirebaseEmulatorGlobal).__gefifiFirebaseEmulatorsConnected = true;
}

function connectEmulatorsOnce(): void {
	if (hasConnectedEmulators()) {
		console.log('[Firebase] Emulators are already connected in this session; skipping.');
		return;
	}

	// Mark before connecting: a failed product call can still leave that SDK in
	// a configured state, and a later retry would throw a duplicate-connect error.
	markEmulatorsConnected();

	const authEmulatorUrl = `http://${emulatorHost}:${EMULATOR_PORTS.auth}`;
	console.log(
		`[Firebase] Emulator mode active: auth ${authEmulatorUrl}, functions ${emulatorHost}:${EMULATOR_PORTS.functions}, firestore ${emulatorHost}:${EMULATOR_PORTS.firestore}.`
	);

	try {
		connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
	} catch (error) {
		console.warn(
			'[Firebase] Auth emulator was already connected; skipping duplicate connect.',
			error
		);
	}

	try {
		connectFunctionsEmulator(functions, emulatorHost, EMULATOR_PORTS.functions);
	} catch (error) {
		console.warn(
			'[Firebase] Functions emulator was already connected; skipping duplicate connect.',
			error
		);
	}

	try {
		connectFirestoreEmulator(db, emulatorHost, EMULATOR_PORTS.firestore);
	} catch (error) {
		console.warn(
			'[Firebase] Firestore emulator was already connected; skipping duplicate connect.',
			error
		);
	}
}

if (!import.meta.env.DEV) {
	// Production behavior is unchanged: always live Firebase, even if the flag
	// was accidentally left enabled in CI.
	if (import.meta.env.VITE_FIREBASE_USE_EMULATORS === 'true') {
		console.warn(
			'[Firebase] VITE_FIREBASE_USE_EMULATORS is ignored in production builds; using live Firebase services.'
		);
	} else {
		console.log('[Firebase] Production mode: using live Firebase services.');
	}
} else if (!EMULATORS_ENABLED) {
	console.log(
		'[Firebase] Development mode: using live Firebase services. Set VITE_FIREBASE_USE_EMULATORS=true to use local emulators.'
	);
} else if (!browser) {
	// Firebase emulators are a browser-only concern here. SSR renders still get
	// initialized services; they just never point at an emulator.
	console.log('[Firebase] Emulator mode is client-only; skipping emulator connection during SSR.');
} else {
	connectEmulatorsOnce();
}

// Export the initialized services for use in other components.
export { app, auth, functions, db };
