import { describe, expect, test } from 'bun:test';
import type { Chat, Message } from '../interfaces';
import {
	isStoredLastMessageCurrent,
	saveChatLastMessage,
	toChatLastMessage
} from './shared/chat-summary';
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
		expect(parseMessagePagination({ beforeId: 'msg-1' }).beforeId).toBe('msg-1');
	});
});

describe('chat preview persistence', () => {
	const baseChat: Chat = {
		id: 'chat-1',
		participants: ['user-1', 'user-2'],
		createdAt: '2026-12-21T09:00:00.000Z',
		updatedAt: '2026-12-21T09:00:00.000Z'
	};

	test('writes newer previews and ignores stale concurrent writes', async () => {
		let predicate: ((current: Chat) => boolean) | undefined;
		let update: Partial<Omit<Chat, 'id'>> | undefined;
		const store = {
			updateIf: async (
				_id: string,
				matches: (current: Chat) => boolean,
				data: Partial<Omit<Chat, 'id'>>
			) => {
				predicate = matches;
				update = data;
				return { updated: true, item: undefined };
			}
		};

		const preview = toChatLastMessage({
			id: 'm-2',
			senderId: 'user-1',
			content: 'Newer',
			timestamp: '2026-12-21T10:05:00.000Z'
		});
		await saveChatLastMessage(store, baseChat.id, preview);

		expect(update).toEqual({
			lastMessage: preview,
			updatedAt: '2026-12-21T10:05:00.000Z'
		});
		expect(predicate?.(baseChat)).toBe(true);
		expect(
			predicate?.({
				...baseChat,
				updatedAt: '2026-12-21T10:06:00.000Z',
				lastMessage: {
					id: 'm-3',
					senderId: 'user-2',
					content: 'Latest',
					timestamp: '2026-12-21T10:06:00.000Z'
				}
			})
		).toBe(false);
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
