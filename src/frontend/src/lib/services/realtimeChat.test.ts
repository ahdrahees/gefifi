import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	onSnapshot: vi.fn(),
	getDocs: vi.fn(async () => ({ empty: true, docs: [], forEach: () => {} }))
}));

vi.mock('firebase/firestore', () => ({
	collection: vi.fn(() => ({})),
	query: vi.fn(() => ({})),
	orderBy: vi.fn(() => ({})),
	limit: vi.fn(() => ({})),
	getDocs: mocks.getDocs,
	onSnapshot: mocks.onSnapshot,
	startAfter: vi.fn(() => ({})),
	where: vi.fn(() => ({})),
	doc: vi.fn(() => ({})),
	setDoc: vi.fn(),
	deleteDoc: vi.fn(),
	serverTimestamp: vi.fn()
}));

vi.mock('$lib/firebase', () => ({ db: {} }));
vi.mock('$lib/services/secureUrls', () => ({
	secureMessageUrls: vi.fn(async () => {})
}));

import { realtimeChatService, realtimeStatusForSnapshot } from './realtimeChat';

describe('realtimeChat connection status', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.onSnapshot.mockReset();
	});

	it('maps cache-only snapshots to cached and live snapshots to connected', () => {
		expect(realtimeStatusForSnapshot(true)).toBe('cached');
		expect(realtimeStatusForSnapshot(false)).toBe('connected');
	});

	it('watches metadata changes and only reports connected for non-cache message snapshots', async () => {
		let snapshotHandler: ((snapshot: unknown) => Promise<void>) | undefined;
		mocks.onSnapshot.mockImplementation(
			(_query: unknown, options: unknown, next: (snapshot: unknown) => Promise<void>) => {
				expect(options).toEqual({ includeMetadataChanges: true });
				snapshotHandler = next;
				return () => {};
			}
		);
		const statuses: string[] = [];

		realtimeChatService.subscribeToMessages('chat-1', () => {}, 50, {
			onStatus: (status) => statuses.push(status)
		});

		const snapshot = (fromCache: boolean) => ({
			metadata: { fromCache },
			forEach: () => {}
		});
		await snapshotHandler?.(snapshot(true));
		await snapshotHandler?.(snapshot(false));
		await snapshotHandler?.(snapshot(true));

		expect(statuses).toEqual(['cached', 'connected', 'cached']);
	});

	it('watches metadata changes and only reports connected for non-cache chat-list snapshots', async () => {
		let snapshotHandler: ((snapshot: unknown) => Promise<void>) | undefined;
		mocks.onSnapshot.mockImplementation(
			(_query: unknown, options: unknown, next: (snapshot: unknown) => Promise<void>) => {
				expect(options).toEqual({ includeMetadataChanges: true });
				snapshotHandler = next;
				return () => {};
			}
		);
		const statuses: string[] = [];

		realtimeChatService.subscribeToUserChats('user-1', () => {}, {
			onStatus: (status) => statuses.push(status)
		});

		const snapshot = (fromCache: boolean) => ({
			metadata: { fromCache },
			docs: []
		});
		await snapshotHandler?.(snapshot(true));
		await snapshotHandler?.(snapshot(false));
		await snapshotHandler?.(snapshot(true));

		expect(statuses).toEqual(['cached', 'connected', 'cached']);
	});
});
