import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import base from './vite.config';

// Local-only QA config. By default it points at the local mock stack:
//   backend on [::1]:3000, agent on 127.0.0.1:8002.
// Override LOCAL_API_TARGET / LOCAL_AGENT_TARGET when a different local stack
// (or the deployed QA stack) is intentional.
const apiTarget = process.env.LOCAL_API_TARGET || 'http://[::1]:3000';
const agentTarget = process.env.LOCAL_AGENT_TARGET || 'http://127.0.0.1:8002';

// --- Dev-only test-user login -----------------------------------------------
// Minting lives HERE, in the local Vite config, and nowhere else:
// this file is not imported by `vite build`, so neither the token endpoint nor
// any minting code can reach a production frontend or the Express server.
// The matching UI is guarded by `import.meta.env.DEV` and is removed from
// production bundles by Vite's dead-code elimination (see the build check
// below). The endpoint is also unavailable unless the Firestore emulator is
// reachable, so it only works on a local mock stack.

type DevUser = {
	id: string;
	email: string;
	userType: string;
	name: string;
	phoneNumber?: string;
	isActive: boolean;
	profile: Record<string, unknown>;
};

const firestoreValue = (value: unknown): unknown => {
	const typed = value as Record<string, unknown> | undefined;
	if (!typed) return undefined;
	if ('stringValue' in typed) return typed.stringValue;
	if ('booleanValue' in typed) return typed.booleanValue;
	if ('integerValue' in typed) return Number(typed.integerValue);
	if ('doubleValue' in typed) return typed.doubleValue;
	if ('nullValue' in typed) return null;
	if ('timestampValue' in typed) return typed.timestampValue;
	if ('referenceValue' in typed) return typed.referenceValue;
	if ('arrayValue' in typed) {
		const values = (typed.arrayValue as { values?: unknown[] })?.values ?? [];
		return values.map(firestoreValue);
	}
	if ('mapValue' in typed) {
		const fields = (typed.mapValue as { fields?: Record<string, unknown> })?.fields ?? {};
		return Object.fromEntries(
			Object.entries(fields).map(([key, fieldValue]) => [key, firestoreValue(fieldValue)])
		);
	}
	return undefined;
};

const encodeBase64Url = (value: Buffer | string): string =>
	Buffer.from(value).toString('base64url');

function devConfig(): { secret: string; projectId: string; emulatorHost: string } | null {
	try {
		const envPath = path.resolve(process.cwd(), 'backend/.env');
		const env = readFileSync(envPath, 'utf8');
		const read = (key: string) => {
			const match = env.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'));
			let value = match?.[1]?.trim() ?? '';
			const quoted = value.match(/^(["'])(.*?)\1(?:\s+#.*)?$/);
			if (quoted) {
				value = quoted[2];
			} else {
				value = value.replace(/\s+#.*$/, '').trim();
			}
			return value;
		};
		const secret = read('JWT_SECRET');
		if (!secret) return null;
		return {
			secret,
			projectId: read('FIREBASE_PROJECT_ID') || 'gefifi-demo-app',
			emulatorHost: read('FIRESTORE_EMULATOR_HOST') || '127.0.0.1:8080'
		};
	} catch {
		return null;
	}
}

function mintDevToken(user: DevUser, secret: string): string {
	const now = Math.floor(Date.now() / 1000);
	const payload = {
		id: user.id,
		email: user.email,
		phoneNumber: user.phoneNumber ?? '',
		userType: user.userType,
		iat: now,
		exp: now + 24 * 60 * 60
	};
	const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
	const body = encodeBase64Url(JSON.stringify(payload));
	const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
	return `${header}.${body}.${signature}`;
}

async function listSeededUsers(config: {
	projectId: string;
	emulatorHost: string;
}): Promise<DevUser[]> {
	const url = `http://${config.emulatorHost}/v1/projects/${config.projectId}/databases/(default)/documents/users`;
	// The Firestore emulator rejects unauthenticated REST calls; any bearer
	// value is accepted locally.
	const response = await fetch(url, { headers: { Authorization: 'Bearer owner' } });
	if (!response.ok) throw new Error(`Firestore emulator returned ${response.status}`);
	const json = (await response.json()) as {
		documents?: Array<{ name: string; fields?: Record<string, unknown> }>;
	};
	const order: Record<string, number> = { customer: 0, expert: 1, supplier: 2 };
	return (json.documents ?? [])
		.map((doc) => {
			const fields = Object.fromEntries(
				Object.entries(doc.fields ?? {}).map(([key, value]) => [key, firestoreValue(value)])
			) as Record<string, unknown>;
			const profile = (fields.profile ?? {}) as Record<string, unknown>;
			return {
				id: typeof fields.id === 'string' ? fields.id : (doc.name.split('/').pop() ?? ''),
				email: typeof fields.email === 'string' ? fields.email : '',
				userType: typeof fields.userType === 'string' ? fields.userType : '',
				phoneNumber: typeof fields.phoneNumber === 'string' ? fields.phoneNumber : '',
				isActive: fields.isActive !== false,
				profile,
				name:
					(typeof profile.fullName === 'string' && profile.fullName) ||
					(typeof profile.companyName === 'string' && profile.companyName) ||
					(typeof fields.email === 'string' && fields.email) ||
					''
			};
		})
		.filter(
			(user) =>
				user.id.startsWith('local-') &&
				user.email.toLowerCase().endsWith('@example.test') &&
				user.isActive &&
				order[user.userType] !== undefined
		)
		.sort((a, b) => order[a.userType] - order[b.userType] || a.name.localeCompare(b.name));
}

const TAILSCALE_IPV4 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;

function isLoopback(address: string): boolean {
	return address === '127.0.0.1' || address === '::1' || address === '';
}

function isAllowedDevLoginClient(req: {
	socket: { remoteAddress?: string };
	headers?: Record<string, string | string[] | undefined>;
}): boolean {
	const address = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');

	// Direct access (local browser on this host, or the Tailscale IP itself).
	if (isLoopback(address) && !hasForwardedHeaders(req.headers)) return true;
	if (TAILSCALE_IPV4.test(address)) return true;

	// `tailscale serve` terminates on loopback and adds X-Forwarded-For with
	// the tailnet client address. Allow that only when the immediate peer is
	// loopback AND the forwarded client is in the Tailscale CGNAT range, so a
	// public proxy or a direct internet client cannot pose as tailnet traffic.
	if (isLoopback(address)) {
		const forwarded = firstForwardedAddress(req.headers);
		if (forwarded && TAILSCALE_IPV4.test(forwarded)) return true;
	}

	return false;
}

function hasForwardedHeaders(
	headers?: Record<string, string | string[] | undefined>
): boolean {
	return Boolean(headers?.['x-forwarded-for'] || headers?.['forwarded'] || headers?.['x-real-ip']);
}

function firstForwardedAddress(
	headers?: Record<string, string | string[] | undefined>
): string {
	const raw = headers?.['x-forwarded-for'] ?? headers?.['x-real-ip'];
	const value = Array.isArray(raw) ? raw[0] : raw;
	if (typeof value !== 'string') return '';
	const first = value.split(',')[0]?.trim() ?? '';
	return first.replace(/^::ffff:/, '').replace(/^\[|\]$/g, '');
}

function devTestLoginPlugin(): Plugin {
	const enabled = ['1', 'true'].includes((process.env.DEV_TEST_LOGIN ?? '').toLowerCase());
	return {
		name: 'gefifi-dev-test-login',
		apply: 'serve',
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				const requestUrl = req.url ?? '';
				if (!requestUrl.startsWith('/__dev-test/')) return next();

				const send = (status: number, body: unknown) => {
					res.statusCode = status;
					res.setHeader('Content-Type', 'application/json');
					res.setHeader('Cache-Control', 'no-store');
					res.end(JSON.stringify(body));
				};

				if (!enabled) {
					return send(404, {
						message: 'Dev test login is disabled. Set DEV_TEST_LOGIN=1 to enable it.'
					});
				}

				if (!isAllowedDevLoginClient(req)) {
					return send(403, {
						message: 'Dev test login is only available from direct local or Tailscale access.'
					});
				}

				const config = devConfig();
				if (!config) {
					return send(404, { message: 'Dev test login is not configured.' });
				}

				try {
					if (req.method === 'GET' && requestUrl.startsWith('/__dev-test/users')) {
						const users = await listSeededUsers(config);
						return send(200, {
							users: users.map(({ id, email, userType, name }) => ({
								id,
								email,
								userType,
								name
							}))
						});
					}

					if (req.method === 'POST' && requestUrl.startsWith('/__dev-test/login')) {
						let raw = '';
						for await (const chunk of req) raw += chunk;
						let parsed: unknown = {};
						if (raw) {
							try {
								parsed = JSON.parse(raw);
							} catch {
								return send(400, { message: 'Invalid JSON body.' });
							}
						}
						if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
							return send(400, { message: 'Invalid JSON body.' });
						}
						const requestedUserId = (parsed as { userId?: unknown }).userId;
						if (typeof requestedUserId !== 'string' || requestedUserId === '') {
							return send(400, { message: 'A non-empty string userId is required.' });
						}
						const userId = requestedUserId;
						const users = await listSeededUsers(config);
						const user = users.find((candidate) => candidate.id === userId);
						if (!user) return send(404, { message: 'Dev test user not found.' });
						console.warn(
							`[dev-login] Issued local token for seeded test user ${user.email} (${user.userType})`
						);
						return send(200, {
							token: mintDevToken(user, config.secret),
							user: {
								id: user.id,
								email: user.email,
								phoneNumber: user.phoneNumber ?? '',
								userType: user.userType,
								isActive: true,
								profile: {
									...user.profile,
									fullName:
										(typeof user.profile.fullName === 'string' && user.profile.fullName) ||
										user.name
								}
							}
						});
					}

					return send(404, { message: 'Not found.' });
				} catch (error) {
					console.error('[dev-login] Request failed:', error);
					return send(503, {
						message: 'Dev test login needs the local Firestore emulator and backend/.env.'
					});
				}
			});
		}
	};
}

const dropOrigin = (proxy: {
	on: (
		event: 'proxyReq',
		handler: (request: { removeHeader: (name: string) => void }) => void
	) => void;
}) => {
	proxy.on('proxyReq', (request) => {
		// The browser -> Vite leg is same-origin. Forwarding the browser Origin
		// makes the local backend or ADK server run a CORS check it does not need.
		request.removeHeader('origin');
	});
};

export default mergeConfig(
	base,
	defineConfig({
		plugins: [devTestLoginPlugin()],
		server: {
			host: '0.0.0.0',
			port: 5173,
			strictPort: true,
			allowedHosts: true,
			// Local QA tooling (Java/Firebase emulators, logs, screenshots) lives
			// under .tmp; some JDK installs contain self-referential symlinks that
			// make Vite's watcher loop forever.
			watch: { ignored: ['**/.tmp/**'] },
			proxy: {
				'/api': {
					target: apiTarget,
					changeOrigin: true,
					configure: dropOrigin
				},
				'/apps': {
					target: agentTarget,
					changeOrigin: true,
					configure: dropOrigin
				},
				'/run_sse': {
					target: agentTarget,
					changeOrigin: true,
					configure: dropOrigin
				},
				'/run': {
					target: agentTarget,
					changeOrigin: true,
					configure: dropOrigin
				}
			}
		}
	})
);
