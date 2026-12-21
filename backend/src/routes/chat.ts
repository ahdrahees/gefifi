import { Router, Request, Response } from 'express';
import type { DocumentSnapshot, QuerySnapshot } from '@google-cloud/firestore';
import { FirestoreCollection } from '../data';
import { Chat, Message, User, WorkRequest, MaterialRequest } from '../interfaces';
import { authenticateToken, AuthenticatedRequest, JwtPayload } from '../auth';
import { getSignedAudioUrl } from '../file-storage';
import { chatFileUpload } from './shared/middleware';
import {
	createChatMessageWithPreview,
	isStoredLastMessageCurrent,
	toChatLastMessage
} from './shared/chat-summary';
import crypto from 'crypto';

// Initialize databases
const chatsDB = new FirestoreCollection<Chat>('chats');
const usersDB = new FirestoreCollection<User>('users');
const workRequestsDB = new FirestoreCollection<WorkRequest>('workRequests');
const materialRequestsDB = new FirestoreCollection<MaterialRequest>('materialRequests');

const router = Router();

export function parseMessagePagination(query: {
	limit?: unknown;
	offset?: unknown;
	latest?: unknown;
	before?: unknown;
	beforeId?: unknown;
}): {
	limit: number;
	offset: number;
	latest: boolean;
	before: string | null;
	beforeId: string | null;
} {
	const parsedLimit = typeof query.limit === 'string' ? parseInt(query.limit, 10) : 50;
	const parsedOffset = typeof query.offset === 'string' ? parseInt(query.offset, 10) : 0;
	const latest = query.latest === '1' || query.latest === 'true' || query.latest === true;
	const before =
		typeof query.before === 'string' && query.before.trim() ? query.before.trim() : null;
	const beforeId =
		typeof query.beforeId === 'string' && query.beforeId.trim() ? query.beforeId.trim() : null;
	return {
		limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 50,
		offset: Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0,
		latest,
		before,
		beforeId
	};
}

/**
 * Turn a Firestore query sliced with `limit + 1` into the returned page and a
 * page-derived `hasMore` flag. Keeping availability on the same query prevents
 * a concurrent count/read race from hiding older messages.
 */
export function selectMessagePage(
	docs: Array<{ data(): unknown }>,
	limit: number,
	mode: 'latest' | 'before' | 'offset'
): { messages: Message[]; hasMore: boolean } {
	const hasMore = docs.length > limit;
	if (mode === 'latest') {
		return {
			messages: docs
				.slice(0, limit)
				.map((doc) => doc.data() as Message)
				.reverse(),
			hasMore
		};
	}
	if (mode === 'before') {
		const page = hasMore ? docs.slice(docs.length - limit) : docs;
		return { messages: page.map((doc) => doc.data() as Message), hasMore };
	}
	return {
		messages: docs.slice(0, limit).map((doc) => doc.data() as Message),
		hasMore
	};
}

// --- Chat Endpoints ---
router.get('/chat', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
	try {
		const user = req.user as JwtPayload;
		const userChatsSnapshot = await chatsDB
			.getCollectionRef()
			.where('participants', 'array-contains', user.id)
			.get();
		const userChats = userChatsSnapshot.docs.map((doc) => doc.data() as Chat);

		// Use the preview stored on the chat document. Only older chats whose
		// preview is missing or stale pay for a single latest-message lookup
		// instead of reading every message in every conversation.
		const enrichedChats = await Promise.all(
			userChats.map(async (chat) => {
				let lastMessage = isStoredLastMessageCurrent(chat) ? chat.lastMessage : null;
				if (!lastMessage) {
					const latestSnapshot = await chatsDB
						.getCollectionRef()
						.doc(chat.id)
						.collection('messages')
						.orderBy('timestamp', 'desc')
						.limit(1)
						.get();
					if (!latestSnapshot.empty) {
						const preview = toChatLastMessage(latestSnapshot.docs[0].data() as Message);
						lastMessage = preview;
						// Backfill legacy chats (even when updatedAt diverged) so later
						// polls trust the stored preview without repeating this lookup.
						void chatsDB
							.updateIf(
								chat.id,
								(current) =>
									!isStoredLastMessageCurrent(current) && current.updatedAt === chat.updatedAt,
								{ lastMessage: preview, lastMessageSynced: true }
							)
							.catch((error) => {
								console.warn(`Failed to backfill chat preview for ${chat.id}:`, error);
							});
					}
				}

				return {
					...chat,
					lastMessage
				};
			})
		);

		enrichedChats.sort(
			(a: any, b: any) =>
				new Date(b.updatedAt || b.createdAt).getTime() -
				new Date(a.updatedAt || a.createdAt).getTime()
		);

		res.status(200).json(enrichedChats);
	} catch (error: unknown) {
		console.error('Error fetching user chats:', error);
		const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
		res.status(500).json({ message: 'Failed to fetch chats.', error: errorMessage });
	}
});

router.post('/chat', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
	try {
		const user = req.user as JwtPayload;
		const { participantIds, workRequestId, initialMessageContent } = req.body;

		if (!participantIds || !Array.isArray(participantIds) || participantIds.length === 0) {
			return res
				.status(400)
				.json({ message: 'Participant IDs array is required and must not be empty.' });
		}
		const allParticipantIds = [...new Set([user.id, ...participantIds])].sort();
		if (allParticipantIds.length < 2) {
			return res.status(400).json({ message: 'A chat requires at least two unique participants.' });
		}
		for (const pId of allParticipantIds) {
			const participantUser = await usersDB.findById(pId);
			if (!participantUser || !participantUser.isActive) {
				return res
					.status(404)
					.json({ message: `Participant with ID ${pId} not found or is inactive.` });
			}
		}
		const candidateChats = await chatsDB
			.getCollectionRef()
			.where('participants', 'array-contains', user.id)
			.get();
		const existingChat = candidateChats.docs
			.map((doc) => doc.data() as Chat)
			.find(
				(c: Chat) =>
					c.participants.length === allParticipantIds.length &&
					c.participants.every((p: string) => allParticipantIds.includes(p)) &&
					c.workRequestId === workRequestId
			);
		if (existingChat) {
			return res.status(200).json({
				message: 'Chat with these participants (and work request, if specified) already exists.',
				chat: existingChat
			});
		}
		const now = new Date().toISOString();
		const chatId = crypto.randomUUID();
		const newChatData: Chat = {
			id: chatId,
			participants: allParticipantIds,
			workRequestId: workRequestId,
			createdAt: now,
			updatedAt: now
		};
		const createdChat = await chatsDB.create(newChatData);
		if (
			initialMessageContent &&
			typeof initialMessageContent === 'string' &&
			initialMessageContent.trim() !== ''
		) {
			const messageId = crypto.randomUUID();
			const initialMessage: Message = {
				id: messageId,
				senderId: user.id,
				content: initialMessageContent,
				timestamp: now
			};
			await createChatMessageWithPreview(chatsDB, createdChat.id, initialMessage);
			createdChat.lastMessage = toChatLastMessage(initialMessage);
		}
		res.status(201).json(createdChat);
	} catch (error: unknown) {
		console.error('Error creating chat:', error);
		const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
		res.status(500).json({ message: 'Failed to create chat.', error: errorMessage });
	}
});

// --- GET Chat between two users ---
router.get('/chat/find', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
	try {
		const { user1, user2 } = req.query;
		const currentUserId = req.user!.id;

		if (!user1 || !user2) {
			return res.status(400).json({ message: 'Both user1 and user2 parameters are required' });
		}

		// Ensure current user is one of the participants
		if (currentUserId !== user1 && currentUserId !== user2) {
			return res.status(403).json({ message: 'You can only find chats you are a participant in' });
		}

		// Find chat between the two users
		const userChatsSnapshot = await chatsDB
			.getCollectionRef()
			.where('participants', 'array-contains', currentUserId)
			.get();
		const existingChat = userChatsSnapshot.docs
			.map((doc) => doc.data() as Chat)
			.find(
				(chat: Chat) =>
					chat.participants.length === 2 &&
					chat.participants.includes(user1 as string) &&
					chat.participants.includes(user2 as string)
			);

		res.json({ chat: existingChat || null });
	} catch (error: unknown) {
		console.error('Error finding chat between users:', error);
		const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
		res.status(500).json({ message: 'Failed to find chat.', error: errorMessage });
	}
});

// --- GET Chat by ID ---
router.get('/chat/:chatId', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
	try {
		const user = req.user as JwtPayload;
		const chatId = req.params.chatId;

		const chat = await chatsDB.findById(chatId);

		if (!chat) {
			return res.status(404).json({ message: 'Chat not found.' });
		}

		if (!chat.participants.includes(user.id)) {
			return res
				.status(403)
				.json({ message: 'Forbidden. You are not a participant of this chat.' });
		}

		res.status(200).json(chat);
	} catch (error: unknown) {
		console.error(`Error fetching chat ${req.params.chatId}:`, error);
		const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
		res.status(500).json({ message: 'Failed to fetch chat details.', error: errorMessage });
	}
});

router.post(
	'/chat/:chatId/messages',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const chatId = req.params.chatId;
			// Destructure content, images, attachments, and voice message data from request body
			const {
				content,
				images,
				attachments,
				audioType,
				audioUrl,
				audioDuration,
				messageId
			}: {
				content?: string;
				images?: string[];
				attachments?: Array<{
					fileName: string;
					filePath: string;
					fileType: string;
					size: number;
				}>;
				audioType?: 'voice';
				audioUrl?: string;
				audioDuration?: number;
				messageId?: string;
			} = req.body;

			// Validate that either content, images, attachments, or voice message are provided and correctly formatted
			const hasValidContent = content && typeof content === 'string' && content.trim() !== '';
			const hasValidImages =
				images &&
				Array.isArray(images) &&
				images.length > 0 &&
				images.every((img: string) => typeof img === 'string');
			const hasValidAttachments =
				attachments &&
				Array.isArray(attachments) &&
				attachments.length > 0 &&
				attachments.every(
					(att: any) =>
						att &&
						typeof att.fileName === 'string' &&
						typeof att.filePath === 'string' &&
						typeof att.fileType === 'string' &&
						typeof att.size === 'number'
				);
			const hasValidVoiceMessage =
				audioType === 'voice' &&
				audioUrl &&
				typeof audioUrl === 'string' &&
				audioUrl.trim() !== '' &&
				audioDuration &&
				typeof audioDuration === 'number' &&
				audioDuration > 0;

			if (!hasValidContent && !hasValidImages && !hasValidAttachments && !hasValidVoiceMessage) {
				return res.status(400).json({
					message: 'Message content, images, attachments, or voice message are required.'
				});
			}
			// If images are provided, but not in the correct format (e.g. not an array of strings)
			if (images && Array.isArray(images) && images.length > 0 && !hasValidImages) {
				return res.status(400).json({
					message:
						'Images must be an array of strings (file paths) and cannot be empty strings if the array is not empty.'
				});
			}
			// If attachments are provided, but not in the correct format
			if (
				attachments &&
				Array.isArray(attachments) &&
				attachments.length > 0 &&
				!hasValidAttachments
			) {
				return res.status(400).json({
					message:
						'Attachments must be an array of objects with fileName, filePath, fileType, and size properties.'
				});
			}
			// Further check for empty strings within the images array if it's not empty.
			// This is implicitly handled by `images.every(img => typeof img === 'string')` if we assume file paths must be non-empty.
			// If paths can be empty strings and that's invalid, a more specific check might be needed,
			// but typically file paths from an upload process won't be empty strings.
			const chat = await chatsDB.findById(chatId);
			if (!chat) {
				return res.status(404).json({ message: 'Chat not found.' });
			}
			if (!chat.participants.includes(user.id)) {
				return res
					.status(403)
					.json({ message: 'Forbidden. You are not a participant of this chat.' });
			}
			const now = new Date().toISOString();
			const finalMessageId = messageId || crypto.randomUUID();
			console.log(
				'🔍 [DEBUG] Message creation - messageId from body:',
				messageId,
				'finalMessageId:',
				finalMessageId
			);
			const newMessage: Message = {
				id: finalMessageId,
				senderId: user.id,
				content: content || '', // Use provided content, or empty string if only images/attachments/voice are sent
				images: images && hasValidImages ? images : [], // Use validated images, or an empty array
				attachments: attachments && hasValidAttachments ? attachments : [], // Use validated attachments, or an empty array
				timestamp: now,
				// Add voice message fields if present
				...(hasValidVoiceMessage && {
					audioType: audioType,
					audioUrl: audioUrl,
					audioDuration: audioDuration
				})
			};
			await createChatMessageWithPreview(chatsDB, chatId, newMessage);
			res.status(201).json(newMessage);
		} catch (error: unknown) {
			console.error('Error sending message:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to send message.', error: errorMessage });
		}
	}
);

router.get(
	'/chat/:chatId/messages',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const chatId = req.params.chatId;
			const chat = await chatsDB.findById(chatId);
			if (!chat) {
				return res.status(404).json({ message: 'Chat not found.' });
			}
			if (!chat.participants.includes(user.id)) {
				return res
					.status(403)
					.json({ message: 'Forbidden. You are not a participant of this chat.' });
			}

			// Get messages from subcollection with pagination (last 50 messages)
			const { limit, offset, latest, before, beforeId } = parseMessagePagination(
				req.query as {
					limit?: unknown;
					offset?: unknown;
					latest?: unknown;
					before?: unknown;
					beforeId?: unknown;
				}
			);

			try {
				// Let Firestore apply the page window and count instead of reading
				// and sorting the entire thread on every poll. The newest window
				// and older-page cursor read backwards/forwards from the cursor so
				// Firestore never scans the skipped prefix.
				const messagesRef = chatsDB.getCollectionRef().doc(chatId).collection('messages');
				let messagesSnapshot: QuerySnapshot | null = null;
				let pageMode: 'latest' | 'before' | 'offset' = 'offset';
				let cursorDoc: DocumentSnapshot | null = null;

				// Validate a cursor before starting the count query so the early
				// 400 cannot leave the count promise unhandled.
				if (beforeId) {
					cursorDoc = await messagesRef.doc(beforeId).get();
					if (!cursorDoc.exists) {
						return res.status(400).json({ message: 'Invalid history cursor.' });
					}
				}

				const countPromise = messagesRef.count().get();
				// A failing page query below returns from the catch block without
				// awaiting countPromise, so handle that rejection to avoid an
				// unhandled rejection.
				void countPromise.catch(() => undefined);

				if (before || beforeId) {
					pageMode = 'before';
					if (cursorDoc) {
						messagesSnapshot = await messagesRef
							.orderBy('timestamp', 'asc')
							.endBefore(cursorDoc)
							.limitToLast(limit + 1)
							.get();
					}
					if (!messagesSnapshot && before) {
						messagesSnapshot = await messagesRef
							.where('timestamp', '<', before)
							.orderBy('timestamp', 'asc')
							.limitToLast(limit + 1)
							.get();
					}
				} else if (latest) {
					pageMode = 'latest';
					messagesSnapshot = await messagesRef
						.orderBy('timestamp', 'desc')
						.limit(limit + 1)
						.get();
				} else {
					messagesSnapshot = await messagesRef
						.orderBy('timestamp', 'asc')
						.offset(offset)
						.limit(limit + 1)
						.get();
				}

				const countSnapshot = await countPromise;
				const { messages: paginatedMessages, hasMore } = selectMessagePage(
					messagesSnapshot?.docs ?? [],
					limit,
					pageMode
				);
				const totalCount = countSnapshot.data().count;

				// Generate signed URLs for voice messages
				const messagesWithSignedUrls = await Promise.all(
					paginatedMessages.map(async (message) => {
						if (message.audioType === 'voice' && message.audioUrl) {
							try {
								const signedUrl = await getSignedAudioUrl(message.audioUrl, 15);
								return {
									...message,
									signedAudioUrl: signedUrl
								};
							} catch (error) {
								console.error(`Failed to generate signed URL for message ${message.id}:`, error);
								return message; // Return message without signed URL if generation fails
							}
						}
						return message;
					})
				);

				res.status(200).json({
					messages: messagesWithSignedUrls,
					totalCount,
					hasMore
				});
			} catch (subcollectionError: unknown) {
				// Handle case where messages subcollection doesn't exist yet
				console.log(`Messages subcollection not found for chat ${chatId}, returning empty array`);
				console.log('Subcollection error:', subcollectionError);
				res.status(200).json({
					messages: [],
					totalCount: 0,
					hasMore: false
				});
			}
		} catch (error: unknown) {
			console.error(`Error fetching messages for chat ${req.params.chatId}:`, error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to fetch messages.', error: errorMessage });
		}
	}
);

// --- Refresh a voice message signed URL ---
router.post(
	'/chat/:chatId/voice-url',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const { chatId } = req.params;
			const { audioUrl } = req.body as { audioUrl?: unknown };

			if (typeof audioUrl !== 'string' || !audioUrl.trim()) {
				return res.status(400).json({ message: 'audioUrl is required.' });
			}

			const chat = await chatsDB.findById(chatId);
			if (!chat) return res.status(404).json({ message: 'Chat not found.' });
			if (!chat.participants.includes(user.id)) {
				return res
					.status(403)
					.json({ message: 'Forbidden. You are not a participant of this chat.' });
			}

			// Audio objects live under <chatId>/<messageId>.<ext>. Never sign
			// another chat's object through this participant-scoped endpoint.
			const objectPath = audioUrl.trim().replace(/^\/+/, '');
			if (!objectPath.startsWith(`${chatId}/`) || objectPath.includes('..')) {
				return res.status(400).json({ message: 'This audio file does not belong to the chat.' });
			}

			const url = await getSignedAudioUrl(objectPath, 15);
			res.status(200).json({ url });
		} catch (error: unknown) {
			console.error('Error signing chat voice URL:', error);
			const message = error instanceof Error ? error.message : 'Could not sign this audio file.';
			res.status(500).json({ message });
		}
	}
);

export default router;
