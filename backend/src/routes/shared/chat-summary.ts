import type { FirestoreCollection } from '../../data';
import type { Chat, Message } from '../../interfaces';

export type ChatLastMessage = NonNullable<Chat['lastMessage']>;

/** Only move the chat preview and activity timestamp forward in time. */
export function shouldUpdateChatPreview(
	chat: Pick<Chat, 'lastMessage'>,
	lastMessage: ChatLastMessage
): boolean {
	return !chat.lastMessage || chat.lastMessage.timestamp <= lastMessage.timestamp;
}

/**
 * Persist a message and its parent chat preview in one transaction. Keeping
 * the two writes atomic prevents a durable message from hiding behind an older
 * trusted preview if the parent update fails.
 */
export async function createChatMessageWithPreview(
	chats: Pick<FirestoreCollection<Chat>, 'getDocumentRef'>,
	chatId: string,
	message: Message
): Promise<void> {
	const chatRef = chats.getDocumentRef(chatId);
	const messageRef = chatRef.collection('messages').doc(message.id);
	const lastMessage = toChatLastMessage(message);

	await chatRef.firestore.runTransaction(async (transaction) => {
		const chatDoc = await transaction.get(chatRef);
		if (!chatDoc.exists) {
			throw new Error(`Chat ${chatId} not found.`);
		}
		const current = chatDoc.data() as Chat;
		transaction.set(messageRef, message);
		if (shouldUpdateChatPreview(current, lastMessage)) {
			// update() replaces the entire lastMessage map so stale media fields
			// from an older preview cannot survive.
			transaction.update(chatRef, {
				lastMessage,
				updatedAt: lastMessage.timestamp
			});
		}
	});
}

/**
 * Build the compact preview stored on the parent chat document. Chat lists
 * should render from this field instead of reading every message in every
 * conversation.
 */
export function toChatLastMessage(message: Message): ChatLastMessage {
	const summary: ChatLastMessage = {
		id: message.id,
		content: message.content ?? '',
		timestamp: message.timestamp,
		senderId: message.senderId
	};

	if (message.images && message.images.length > 0) summary.images = message.images;
	if (message.audioType) summary.audioType = message.audioType;
	return summary;
}

/**
 * A stored preview is trustworthy only when it was written together with the
 * chat's latest activity. Older chats may have a missing or stale preview and
 * need the one-message fallback query.
 */
export function isStoredLastMessageCurrent(
	chat: Pick<Chat, 'updatedAt' | 'lastMessage' | 'lastMessageSynced'>
): boolean {
	return Boolean(
		chat.lastMessage &&
			(chat.lastMessageSynced === true || chat.lastMessage.timestamp === chat.updatedAt)
	);
}
