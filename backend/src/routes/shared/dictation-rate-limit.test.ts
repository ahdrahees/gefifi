import { beforeEach, describe, expect, test } from 'bun:test';
import { checkDictationRateLimit, resetDictationRateLimit } from './dictation-rate-limit';

const options = { windowMs: 60_000, perUser: 2, global: 100 };

describe('dictation rate limit', () => {
	beforeEach(() => resetDictationRateLimit());

	test('allows a user up to the limit and then returns retry-after', () => {
		expect(checkDictationRateLimit('user-a', 1_000, options).allowed).toBe(true);
		expect(checkDictationRateLimit('user-a', 2_000, options).allowed).toBe(true);

		const denied = checkDictationRateLimit('user-a', 3_000, options);
		expect(denied.allowed).toBe(false);
		expect(denied.retryAfterSeconds).toBe(58);
	});

	test('frees the window as old requests expire', () => {
		checkDictationRateLimit('user-a', 1_000, options);
		checkDictationRateLimit('user-a', 2_000, options);
		expect(checkDictationRateLimit('user-a', 3_000, options).allowed).toBe(false);
		expect(checkDictationRateLimit('user-a', 61_001, options).allowed).toBe(true);
	});

	test('keeps separate buckets per user', () => {
		checkDictationRateLimit('user-a', 1_000, options);
		checkDictationRateLimit('user-a', 2_000, options);
		expect(checkDictationRateLimit('user-a', 3_000, options).allowed).toBe(false);
		expect(checkDictationRateLimit('user-b', 3_000, options).allowed).toBe(true);
	});

	test('applies a global cap across users', () => {
		const globalOptions = { windowMs: 60_000, perUser: 100, global: 1 };
		expect(checkDictationRateLimit('user-a', 1_000, globalOptions).allowed).toBe(true);

		const denied = checkDictationRateLimit('user-b', 2_000, globalOptions);
		expect(denied.allowed).toBe(false);
		expect(denied.retryAfterSeconds).toBe(59);
	});
});
