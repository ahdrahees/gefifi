import { describe, expect, test } from 'bun:test';
import type { Message } from '../interfaces';
import { isStoredLastMessageCurrent, toChatLastMessage } from './shared/chat-summary';
import { parseMessagePagination } from './chat';

describe('chat message pagination parsing', () => {
	test('uses the default page when parameters are absent or invalid', () => {
		expect(parseMessagePagination({})).toEqual({
			limit: 50,
			offset: 0,
			latest: false,
			before: null,
			beforeId: null
		});
		expect(parseMessagePagination({ limit: 'abc', offset: 'nope' })).toEqual({
			limit: 50,
			offset: 0,
			latest: false,
			before: null,
			beforeId: null
		});
		expect(parseMessagePagination({ limit: '0', offset: '-5' })).toEqual({
			limit: 50,
			offset: 0,
			latest: false,
			before: null,
			beforeId: null
		});
	});

	test('preserves explicit page windows', () => {
		expect(parseMessagePagination({ limit: '25', offset: '100' })).toEqual({
			limit: 25,
			offset: 100,
			latest: false,
			before: null,
			beforeId: null
		});
	});

	test('recognizes requests for the newest window', () => {
		expect(parseMessagePagination({ latest: '1' }).latest).toBe(true);
		expect(parseMessagePagination({ latest: 'true' }).latest).toBe(true);
		expect(parseMessagePagination({ latest: '0' }).latest).toBe(false);
	});

	test('reads older-page cursors and trims them', () => {
		expect(
			parseMessagePagination({
				limit: '50',
				before: ' 2026-12-21T10:00:00.000Z ',
				beforeId: ' msg-1 '
			})
		).toEqual({
			limit: 50,
			offset: 0,
			latest: false,
			before: '2026-12-21T10:00:00.000Z',
			beforeId: 'msg-1'
		});
	});
});

describe('chat last-message preview', () => {
	const baseMessage: Message = {
		id: 'm-1',
		senderId: 'user-1',
		content: 'Hello',
		timestamp: '2026-12-21T10:00:00.000Z'
	};

	test('stores the compact preview fields for text messages', () => {
		expect(toChatLastMessage(baseMessage)).toEqual({
			id: 'm-1',
			content: 'Hello',
			timestamp: '2026-12-21T10:00:00.000Z',
			senderId: 'user-1'
		});
	});

	test('keeps photo and voice metadata for chat previews', () => {
		expect(
			toChatLastMessage({
				...baseMessage,
				content: '',
				images: ['https://example.test/photo.png']
			})
		).toEqual({
			id: 'm-1',
			content: '',
			timestamp: '2026-12-21T10:00:00.000Z',
			senderId: 'user-1',
			images: ['https://example.test/photo.png']
		});
		expect(
			toChatLastMessage({
				...baseMessage,
				content: '',
				audioType: 'voice'
			})
		).toEqual({
			id: 'm-1',
			content: '',
			timestamp: '2026-12-21T10:00:00.000Z',
			senderId: 'user-1',
			audioType: 'voice'
		});
	});

	test('detects missing or stale stored previews', () => {
		const updatedAt = '2026-12-21T10:00:00.000Z';
		expect(isStoredLastMessageCurrent({ updatedAt, lastMessage: undefined })).toBe(false);
		expect(
			isStoredLastMessageCurrent({
				updatedAt,
				lastMessage: {
					id: 'm-1',
					content: 'Hello',
					timestamp: '2026-12-21T09:59:59.000Z',
					senderId: 'user-1'
				}
			})
		).toBe(false);
		expect(
			isStoredLastMessageCurrent({
				updatedAt,
				lastMessage: {
					id: 'm-1',
					content: 'Hello',
					timestamp: updatedAt,
					senderId: 'user-1'
				}
			})
		).toBe(true);
		expect(
			isStoredLastMessageCurrent({
				updatedAt,
				lastMessage: {
					id: 'm-1',
					content: 'Hello',
					timestamp: '2026-12-21T09:59:59.000Z',
					senderId: 'user-1'
				},
				lastMessageSynced: true
			})
		).toBe(true);
	});
});
