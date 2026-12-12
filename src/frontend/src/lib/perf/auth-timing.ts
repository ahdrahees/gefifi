/**
 * Lightweight timing marks for the Google auth flow.
 *
 * `performance.now()` is preferred because it is monotonic; `Date.now()` is the
 * fallback for environments without the Performance API. Log names and values
 * contain no user data.
 */
export function now(): number {
	if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
		return performance.now();
	}
	return Date.now();
}

export function logTiming(name: string, startedAt: number): void {
	const elapsed = Math.max(0, now() - startedAt);
	console.info(`[auth timing] ${name}: ${Math.round(elapsed)}ms`);
}
