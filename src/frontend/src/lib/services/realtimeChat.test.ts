import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	onSnapshot: vi.fn(),
	secureMessageUrls: vi.fn(async () => {}),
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
	secureMessageUrls: mocks.secureMessageUrls
}));

import {
	realtimeChatService,
	realtimeStatusForSnapshot,
	shouldIgnoreSnapshot
} from './realtimeChat';

describe('realtimeChat connection status', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.onSnapshot.mockReset();
	});

	it('maps cache-only snapshots to cached and live snapshots to connected', () => {
		expect(realtimeStatusForSnapshot(true)).toBe('cached');
		expect(realtimeStatusForSnapshot(false)).toBe('connected');
	});

	it('skips cache-empty and later metadata-only snapshots but keeps first live ones', () => {
		expect(shouldIgnoreSnapshot(true, true, false)).toBe(true);
		expect(shouldIgnoreSnapshot(true, true, true)).toBe(true);
		expect(shouldIgnoreSnapshot(false, true, true)).toBe(true);
		expect(shouldIgnoreSnapshot(false, true, false)).toBe(false);
		expect(shouldIgnoreSnapshot(true, false, true)).toBe(false);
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
		const callback = vi.fn();

		realtimeChatService.subscribeToMessages('chat-1', callback, 50, {
			onStatus: (status) => statuses.push(status)
		});

		const snapshot = (fromCache: boolean) => ({
			metadata: { fromCache },
			docChanges: () => [],
			forEach: () => {}
		});
		await snapshotHandler?.(snapshot(true));
		expect(callback).not.toHaveBeenCalled();
		await snapshotHandler?.(snapshot(false));
		expect(callback).toHaveBeenCalledTimes(1);
		await snapshotHandler?.(snapshot(false));
		await snapshotHandler?.(snapshot(true));

		expect(statuses).toEqual(['cached', 'connected', 'connected', 'cached']);
		expect(callback).toHaveBeenCalledTimes(1);
		expect(callback).toHaveBeenCalledWith([]);
		expect(mocks.secureMessageUrls).toHaveBeenCalledTimes(1);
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
		const callback = vi.fn();

		realtimeChatService.subscribeToUserChats('user-1', callback, {
			onStatus: (status) => statuses.push(status)
		});

		const snapshot = (fromCache: boolean) => ({
			metadata: { fromCache },
			docChanges: () => [],
			docs: []
		});
		await snapshotHandler?.(snapshot(true));
		expect(callback).not.toHaveBeenCalled();
		await snapshotHandler?.(snapshot(false));
		expect(callback).toHaveBeenCalledTimes(1);
		expect(callback).toHaveBeenCalledWith([]);
		await snapshotHandler?.(snapshot(false));
		await snapshotHandler?.(snapshot(true));

		expect(statuses).toEqual(['cached', 'connected', 'connected', 'cached']);
		expect(callback).toHaveBeenCalledTimes(1);
		expect(mocks.getDocs).not.toHaveBeenCalled();
	});

	it('still delivers changed message snapshots after ignoring metadata-only updates', async () => {
		let snapshotHandler: ((snapshot: unknown) => Promise<void>) | undefined;
		mocks.onSnapshot.mockImplementation(
			(_query: unknown, _options: unknown, next: (snapshot: unknown) => Promise<void>) => {
				snapshotHandler = next;
				return () => {};
			}
		);
		const callback = vi.fn();
		realtimeChatService.subscribeToMessages('chat-1', callback, 50, {
			onStatus: () => {}
		});

		await snapshotHandler?.({
			metadata: { fromCache: true },
			docChanges: () => [],
			forEach: () => {}
		});
		expect(callback).not.toHaveBeenCalled();

		await snapshotHandler?.({
			metadata: { fromCache: false },
			docChanges: () => [{ type: 'added' }],
			forEach: (visit: (doc: unknown) => void) =>
				visit({
					id: 'm-1',
					data: () => ({
						content: 'Hello',
						timestamp: '2026-12-21T10:00:00.000Z',
						senderId: 'user-1'
					})
				})
		});

		expect(mocks.secureMessageUrls).toHaveBeenCalledTimes(1);
		expect(callback).toHaveBeenCalledTimes(1);
	});
});
