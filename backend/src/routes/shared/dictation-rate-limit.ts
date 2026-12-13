// backend/src/routes/shared/dictation-rate-limit.ts
//
// Distributed per-user fixed-window limiter backed by Firestore. There is
// intentionally no shared global bucket: a global cap would let a handful of
// accounts disable dictation for every other user.

import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../../auth';
import { getFirestoreClient } from '../../data';

export interface DictationRateLimitOptions {
	windowMs?: number;
	perUser?: number;
}

export interface DictationRateLimitResult {
	allowed: boolean;
	retryAfterSeconds: number;
}

export interface RateLimitStore {
	increment(
		userId: string,
		windowStart: number,
		windowMs: number,
		limit: number,
		now: number
	): Promise<DictationRateLimitResult>;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_PER_USER = 20;
const COLLECTION = 'dictationRateLimits';

function denied(windowStart: number, windowMs: number, now: number): DictationRateLimitResult {
	return {
		allowed: false,
		retryAfterSeconds: Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000))
	};
}

export class InMemoryRateLimitStore implements RateLimitStore {
	private readonly buckets = new Map<string, { windowStart: number; count: number }>();
	private readonly pending = new Map<string, number>();
	private calls = 0;

	private pendingKey(userId: string, windowStart: number): string {
		return `${userId}:${windowStart}`;
	}

	/** Keep an expired bucket alive while a shared-store call may still fall back. */
	beginPending(userId: string, windowStart: number): void {
		const key = this.pendingKey(userId, windowStart);
		this.pending.set(key, (this.pending.get(key) ?? 0) + 1);
	}

	endPending(userId: string, windowStart: number): void {
		const key = this.pendingKey(userId, windowStart);
		const remaining = (this.pending.get(key) ?? 0) - 1;
		if (remaining > 0) this.pending.set(key, remaining);
		else this.pending.delete(key);
	}

	private prune(now: number, windowMs: number): void {
		if (++this.calls % 1000 !== 0) return;
		for (const [userId, bucket] of this.buckets) {
			if (
				bucket.windowStart + windowMs < now &&
				!this.pending.has(this.pendingKey(userId, bucket.windowStart))
			) {
				this.buckets.delete(userId);
			}
		}
	}

	async increment(
		userId: string,
		windowStart: number,
		windowMs: number,
		limit: number,
		now: number
	): Promise<DictationRateLimitResult> {
		this.prune(now, windowMs);
		const bucket = this.buckets.get(userId);
		// A request for an older window must not overwrite a newer bucket.
		if (bucket && windowStart < bucket.windowStart) {
			return denied(windowStart, windowMs, now);
		}
		const count = bucket?.windowStart === windowStart ? bucket.count : 0;
		if (count >= limit) return denied(windowStart, windowMs, now);

		this.buckets.set(userId, { windowStart, count: count + 1 });
		return { allowed: true, retryAfterSeconds: 0 };
	}

	/**
	 * Mirror a successful shared-store increment. Late mirrors from an older
	 * window are ignored so they cannot replace the active window's count.
	 */
	mirror(
		userId: string,
		windowStart: number,
		windowMs: number,
		limit: number,
		now: number
	): 'stale' | 'full' | 'ok' {
		this.prune(now, windowMs);
		const bucket = this.buckets.get(userId);
		if (bucket && windowStart < bucket.windowStart) return 'stale';

		const count = bucket?.windowStart === windowStart ? bucket.count : 0;
		if (count >= limit) return 'full';

		this.buckets.set(userId, { windowStart, count: count + 1 });
		return 'ok';
	}

	/** True when this window is already at (or behind) the local limit. */
	wouldExceed(userId: string, windowStart: number, limit: number): boolean {
		const bucket = this.buckets.get(userId);
		if (!bucket) return false;
		if (bucket.windowStart > windowStart) return true;
		return bucket.windowStart === windowStart && bucket.count >= limit;
	}

	clear(): void {
		this.buckets.clear();
	}
}

export class FirestoreRateLimitStore implements RateLimitStore {
	constructor(
		private readonly getDb: () => ReturnType<typeof getFirestoreClient> = getFirestoreClient
	) {}

	async increment(
		userId: string,
		windowStart: number,
		windowMs: number,
		limit: number,
		now: number
	): Promise<DictationRateLimitResult> {
		const db = this.getDb();
		const ref = db.collection(COLLECTION).doc(userId.replace(/\//g, '_'));

		return db.runTransaction(async (transaction) => {
			const snapshot = await transaction.get(ref);
			const data = snapshot.exists ? snapshot.data() : undefined;
			// Never move the shared window backwards; a delayed request from an
			// older window must not reset the active bucket.
			if (data && Number(data.windowStart) > windowStart) {
				return denied(windowStart, windowMs, now);
			}
			const count = data && data.windowStart === windowStart ? Number(data.count) || 0 : 0;

			if (count >= limit) return denied(windowStart, windowMs, now);

			transaction.set(
				ref,
				{
					windowStart,
					count: count + 1,
					updatedAt: new Date(now).toISOString()
				},
				{ merge: true }
			);
			return { allowed: true, retryAfterSeconds: 0 };
		});
	}
}

const fallbackStore = new InMemoryRateLimitStore();
const firestoreStore = new FirestoreRateLimitStore();

export async function checkDictationRateLimit(
	userId: string,
	now = Date.now(),
	options: DictationRateLimitOptions = {},
	store: RateLimitStore = firestoreStore
): Promise<DictationRateLimitResult> {
	const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
	const perUser = options.perUser ?? DEFAULT_PER_USER;
	const windowStart = Math.floor(now / windowMs) * windowMs;

	const trackPending = store !== fallbackStore;
	if (trackPending) fallbackStore.beginPending(userId, windowStart);

	try {
		// Do not spend shared quota when the local mirror already knows this
		// window is exhausted; that request will be denied below anyway.
		if (trackPending && fallbackStore.wouldExceed(userId, windowStart, perUser)) {
			return denied(windowStart, windowMs, now);
		}

		const result = await store.increment(userId, windowStart, windowMs, perUser, now);

		// Mirror successful distributed increments into the local bucket. If
		// the shared store then fails intermittently, fallback requests are
		// counted against the same per-window allowance instead of a second,
		// independent bucket that would effectively double the limit.
		if (result.allowed && trackPending) {
			const mirrored = fallbackStore.mirror(userId, windowStart, windowMs, perUser, now);
			if (mirrored === 'full') return denied(windowStart, windowMs, now);
		}

		return result;
	} catch {
		// Keep dictation available if Firestore is briefly unavailable; the
		// in-process fallback still bounds a single instance.
		console.warn('[dictation] rate-limit store unavailable; using in-memory fallback');
		return fallbackStore.increment(userId, windowStart, windowMs, perUser, now);
	} finally {
		if (trackPending) fallbackStore.endPending(userId, windowStart);
	}
}

export async function dictationRateLimit(
	req: AuthenticatedRequest,
	res: Response,
	next: NextFunction
): Promise<void> {
	const userId = req.user?.id;
	if (!userId) {
		next();
		return;
	}

	try {
		const result = await checkDictationRateLimit(userId);
		if (!result.allowed) {
			res.setHeader('Retry-After', String(result.retryAfterSeconds));
			res.status(429).json({
				message: 'Too many dictation requests. Try again shortly.'
			});
			return;
		}
	} catch {
		// Fail open only on an unexpected limiter error; dictation should not
		// become unavailable because the limiter itself failed.
	}

	next();
}

// Test helper.
export function resetDictationRateLimit(): void {
	fallbackStore.clear();
}
