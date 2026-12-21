import { describe, expect, test } from 'bun:test';
import type { Chat, Message } from '../interfaces';
import {
	createChatMessageWithPreview,
	isStoredLastMessageCurrent,
	toChatLastMessage
} from './shared/chat-summary';
import { parseMessagePagination, selectMessagePage } from './chat';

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

describe('chat message page selection', () => {
	const message = (id: string): Message => ({
		id,
		senderId: 'user-1',
		content: id,
		timestamp: '2026-12-21T10:00:00.000Z'
	});
	const docs = (ids: string[]) => ids.map((id) => ({ data: () => message(id) }));

	test('derives latest-page availability from the limit + 1 query', () => {
		expect(selectMessagePage(docs(['m3', 'm2', 'm1']), 2, 'latest')).toEqual({
			messages: [message('m2'), message('m3')],
			hasMore: true
		});
		expect(selectMessagePage(docs(['m2', 'm1']), 2, 'latest')).toEqual({
			messages: [message('m1'), message('m2')],
			hasMore: false
		});
	});

	test('drops the oldest extra row from an earlier page', () => {
		expect(selectMessagePage(docs(['m1', 'm2', 'm3']), 2, 'before')).toEqual({
			messages: [message('m2'), message('m3')],
			hasMore: true
		});
		expect(selectMessagePage(docs(['m1', 'm2']), 2, 'before')).toEqual({
			messages: [message('m1'), message('m2')],
			hasMore: false
		});
	});

	test('drops the trailing extra row from an offset page', () => {
		expect(selectMessagePage(docs(['m2', 'm3', 'm4']), 2, 'offset')).toEqual({
			messages: [message('m2'), message('m3')],
			hasMore: true
		});
	});
});

describe('chat preview persistence', () => {
	const baseChat: Chat = {
		id: 'chat-1',
		participants: ['user-1', 'user-2'],
		createdAt: '2026-12-21T09:00:00.000Z',
		updatedAt: '2026-12-21T09:00:00.000Z'
	};

	function createMessageStore(chatDoc: { exists: boolean; chat: Chat }) {
		const writes: string[] = [];
		let messageWrite: { ref: unknown; data: Message } | undefined;
		let previewUpdate: { ref: unknown; data: unknown } | undefined;
		const messageRef = { path: `${baseChat.id}/messages/m-2` };
		const transaction = {
			get: async (_ref: unknown) => ({
				exists: chatDoc.exists,
				data: () => chatDoc.chat
			}),
			set: (ref: unknown, data: Message) => {
				writes.push('set');
				messageWrite = { ref, data };
			},
			update: (ref: unknown, data: unknown) => {
				writes.push('update');
				previewUpdate = { ref, data };
			}
		};
		const chatRef = {
			collection: (_name: string) => ({
				doc: (_id: string) => messageRef
			}),
			firestore: {
				runTransaction: async (fn: (tx: typeof transaction) => Promise<void>) => fn(transaction)
			}
		};
		const store = {
			getDocumentRef: (_id: string) => chatRef
		} as unknown as Parameters<typeof createChatMessageWithPreview>[0];
		return {
			store,
			writes,
			messageRef,
			getMessageWrite: () => messageWrite,
			getPreviewUpdate: () => previewUpdate
		};
	}

	test('writes the message and newer preview in one transaction', async () => {
		const fake = createMessageStore({ exists: true, chat: baseChat });
		const message: Message = {
			id: 'm-2',
			senderId: 'user-1',
			content: 'Newer',
			timestamp: '2026-12-21T10:05:00.000Z'
		};

		await createChatMessageWithPreview(fake.store, baseChat.id, message);

		expect(fake.writes).toEqual(['set', 'update']);
		expect(fake.getMessageWrite()).toEqual({ ref: fake.messageRef, data: message });
		expect(fake.getPreviewUpdate()).toEqual({
			ref: expect.anything(),
			data: {
				lastMessage: toChatLastMessage(message),
				updatedAt: message.timestamp
			}
		});
	});

	test('keeps the durable message without regressing a newer preview', async () => {
		const newerChat: Chat = {
			...baseChat,
			updatedAt: '2026-12-21T10:06:00.000Z',
			lastMessage: {
				id: 'm-3',
				senderId: 'user-2',
				content: 'Latest',
				timestamp: '2026-12-21T10:06:00.000Z',
				audioType: 'voice'
			}
		};
		const fake = createMessageStore({ exists: true, chat: newerChat });
		const olderMessage: Message = {
			id: 'm-2',
			senderId: 'user-1',
			content: 'Older',
			timestamp: '2026-12-21T10:05:00.000Z'
		};

		await createChatMessageWithPreview(fake.store, baseChat.id, olderMessage);

		expect(fake.writes).toEqual(['set']);
		expect(fake.getPreviewUpdate()).toBeUndefined();
	});

	test('does not persist an orphan message when the chat is missing', async () => {
		const fake = createMessageStore({ exists: false, chat: baseChat });
		await expect(
			createChatMessageWithPreview(fake.store, baseChat.id, {
				id: 'm-2',
				senderId: 'user-1',
				content: 'Orphan',
				timestamp: '2026-12-21T10:05:00.000Z'
			})
		).rejects.toThrow('Chat chat-1 not found.');
		expect(fake.writes).toEqual([]);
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
