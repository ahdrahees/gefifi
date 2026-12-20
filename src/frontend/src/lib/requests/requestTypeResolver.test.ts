import { describe, expect, it } from 'vitest';
import { RequestTypeResolverTracker } from './requestTypeResolver';

describe('RequestTypeResolverTracker', () => {
	it('deduplicates concurrent lookups for the same key and sequence', () => {
		const tracker = new RequestTypeResolverTracker();
		const key = 'customer-1:req-a';

		expect(tracker.canStart(key, 0)).toBe(true);
		tracker.start(key, 1);
		expect(tracker.canStart(key, 1)).toBe(false);
	});

	it('allows returning to bare A after typed B and ignores stale completion', () => {
		const tracker = new RequestTypeResolverTracker();
		const key = 'customer-1:req-a';

		// First lookup for typeless A.
		tracker.start(key, 1);

		// Visit typed B: requestSequence advances to 2.
		// Return to typeless A: a fresh lookup must be allowed.
		expect(tracker.canStart(key, 2)).toBe(true);
		tracker.start(key, 3);

		// Old A lookup finishes late: it must not clear the newer marker.
		tracker.clear(1);
		expect(tracker.canStart(key, 3)).toBe(false);

		// New A lookup finishes and releases ownership.
		tracker.clear(3);
		expect(tracker.canStart(key, 3)).toBe(true);
	});
});
