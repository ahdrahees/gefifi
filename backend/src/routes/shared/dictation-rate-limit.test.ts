import { beforeEach, describe, expect, test } from 'bun:test';
import {
	FirestoreRateLimitStore,
	InMemoryRateLimitStore,
	checkDictationRateLimit,
	resetDictationRateLimit,
	type DictationRateLimitResult
} from './dictation-rate-limit';

const options = { windowMs: 60_000, perUser: 2 };
let store: InMemoryRateLimitStore;

describe('dictation rate limit', () => {
	beforeEach(() => {
		store = new InMemoryRateLimitStore();
		resetDictationRateLimit();
	});

	test('allows a user up to the limit and then returns retry-after', async () => {
		expect((await checkDictationRateLimit('user-a', 1_000, options, store)).allowed).toBe(true);
		expect((await checkDictationRateLimit('user-a', 2_000, options, store)).allowed).toBe(true);

		const denied = await checkDictationRateLimit('user-a', 3_000, options, store);
		expect(denied.allowed).toBe(false);
		expect(denied.retryAfterSeconds).toBe(57);
	});

	test('frees the window as old requests expire', async () => {
		await checkDictationRateLimit('user-a', 1_000, options, store);
		await checkDictationRateLimit('user-a', 2_000, options, store);
		expect((await checkDictationRateLimit('user-a', 3_000, options, store)).allowed).toBe(false);
		expect((await checkDictationRateLimit('user-a', 61_001, options, store)).allowed).toBe(true);
	});

	test('keeps separate buckets per user', async () => {
		await checkDictationRateLimit('user-a', 1_000, options, store);
		await checkDictationRateLimit('user-a', 2_000, options, store);
		expect((await checkDictationRateLimit('user-a', 3_000, options, store)).allowed).toBe(false);
		expect((await checkDictationRateLimit('user-b', 3_000, options, store)).allowed).toBe(true);
	});

	test('falls back to the in-memory store if the shared store fails', async () => {
		const failingStore = {
			increment: async () => {
				throw new Error('store down');
			}
		};

		const result = await checkDictationRateLimit('user-a', 1_000, options, failingStore);
		expect(result.allowed).toBe(true);
	});

	test('does not double the limit when the shared store fails intermittently', async () => {
		let fail = false;
		let sharedCalls = 0;
		const flakyStore = {
			increment: async (
				userId: string,
				windowStart: number,
				windowMs: number,
				limit: number,
				now: number
			) => {
				sharedCalls += 1;
				if (fail) throw new Error('store down');
				const result = await store.increment(userId, windowStart, windowMs, limit, now);
				return result;
			}
		};

		expect((await checkDictationRateLimit('user-a', 1_000, options, flakyStore)).allowed).toBe(
			true
		);

		fail = true;
		expect((await checkDictationRateLimit('user-a', 2_000, options, flakyStore)).allowed).toBe(
			true
		);

		fail = false;
		expect((await checkDictationRateLimit('user-a', 3_000, options, flakyStore)).allowed).toBe(
			false
		);
		// The denied request is rejected by the local mirror before spending
		// another unit of the shared allowance.
		expect(sharedCalls).toBe(2);
	});

	test('shares the window through the Firestore store', async () => {
		const docs = new Map<string, Record<string, unknown>>();
		const fakeDb = {
			collection: () => ({
				doc: (id: string) => ({ id })
			}),
			runTransaction: async (
				callback: (transaction: {
					get: (ref: { id: string }) => Promise<{
						exists: boolean;
						data: () => Record<string, unknown> | undefined;
					}>;
					set: (ref: { id: string }, data: Record<string, unknown>) => void;
				}) => Promise<DictationRateLimitResult>
			) =>
				callback({
					get: async (ref) => ({
						exists: docs.has(ref.id),
						data: () => docs.get(ref.id)
					}),
					set: (ref, data) => {
						docs.set(ref.id, { ...(docs.get(ref.id) ?? {}), ...data });
					}
				})
		};
		const sharedStore = new FirestoreRateLimitStore(() => fakeDb as never);

		expect((await checkDictationRateLimit('user-a', 1_000, options, sharedStore)).allowed).toBe(
			true
		);
		expect((await checkDictationRateLimit('user-a', 2_000, options, sharedStore)).allowed).toBe(
			true
		);
		expect((await checkDictationRateLimit('user-a', 3_000, options, sharedStore)).allowed).toBe(
			false
		);
		expect(docs.get('user-a')?.count).toBe(2);

		// A delayed request from an older window must not reset the shared bucket.
		docs.set('user-a', { windowStart: 120_000, count: 1 });
		const stale = await sharedStore.increment('user-a', 60_000, 60_000, 2, 61_000);
		expect(stale.allowed).toBe(false);
		expect(docs.get('user-a')?.windowStart).toBe(120_000);
	});
});
