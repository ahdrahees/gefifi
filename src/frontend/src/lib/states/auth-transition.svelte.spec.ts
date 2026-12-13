import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: true }));

import {
	authTransition,
	beginAuthTransition,
	endAuthTransition,
	failAuthTransition
} from './auth-transition.svelte';

describe('auth transition', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		failAuthTransition();
	});

	afterEach(() => {
		failAuthTransition();
		vi.useRealTimers();
	});

	it('activates with the supplied copy', () => {
		beginAuthTransition({
			label: 'Signing you in…',
			detail: 'Verifying your Google account'
		});

		expect(authTransition.active).toBe(true);
		expect(authTransition.label).toBe('Signing you in…');
		expect(authTransition.detail).toBe('Verifying your Google account');
	});

	it('falls back to the default copy', () => {
		beginAuthTransition();

		expect(authTransition.label).toBe('Signing you in…');
		expect(authTransition.detail).toBe('Preparing your workspace');
	});

	it('keeps the overlay visible for the 700ms minimum', () => {
		beginAuthTransition();
		vi.advanceTimersByTime(300);
		endAuthTransition();

		vi.advanceTimersByTime(399);
		expect(authTransition.active).toBe(true);

		vi.advanceTimersByTime(1);
		expect(authTransition.active).toBe(false);
	});

	it('hides immediately when the minimum has already elapsed', () => {
		beginAuthTransition();
		vi.advanceTimersByTime(900);
		endAuthTransition();

		expect(authTransition.active).toBe(false);
	});

	it('cancels a pending hide when a new transition begins', () => {
		beginAuthTransition();
		endAuthTransition();
		vi.advanceTimersByTime(400);

		beginAuthTransition({ label: 'Trying again…' });
		vi.advanceTimersByTime(1000);

		expect(authTransition.active).toBe(true);
		expect(authTransition.label).toBe('Trying again…');
	});

	it('hides immediately on failure and cancels the pending timer', () => {
		beginAuthTransition();
		endAuthTransition();
		failAuthTransition();

		expect(authTransition.active).toBe(false);

		vi.advanceTimersByTime(1000);
		expect(authTransition.active).toBe(false);
	});
});
