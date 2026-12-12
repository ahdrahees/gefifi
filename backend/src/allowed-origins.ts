// Browser origins allowed to use the app, shared by CORS and the Google OAuth
// redirect allowlist. Keep one list so the two checks cannot drift.

const DEVELOPMENT_ORIGINS = [
	'http://localhost:5173',
	'http://localhost:3000',
	'http://127.0.0.1:5173',
	'http://127.0.0.1:3000'
];

const PRODUCTION_ORIGINS = ['https://gefifi.at0.app'];

/** Returns a normalized http(s) origin, or null for unusable entries. */
function normalizeOrigin(value: string): string | null {
	try {
		const url = new URL(value);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
		return url.origin;
	} catch {
		return null;
	}
}

/** Allowed frontend origins; production fails closed unless explicitly listed. */
export function getAppOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
	const envOrigins = (env.ALLOWED_ORIGINS ?? '')
		.split(',')
		.map((origin) => normalizeOrigin(origin.trim()))
		.filter((origin): origin is string => Boolean(origin));
	const production = [...PRODUCTION_ORIGINS, ...envOrigins];
	const development = [...DEVELOPMENT_ORIGINS, ...production];
	return env.NODE_ENV === 'production' ? production : development;
}

export function isAllowedAppOrigin(origin: string, env: NodeJS.ProcessEnv = process.env): boolean {
	const normalized = normalizeOrigin(origin);
	return normalized ? getAppOrigins(env).includes(normalized) : false;
}
