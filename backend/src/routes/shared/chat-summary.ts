import type { FirestoreCollection } from '../../data';
import type { Chat, Message } from '../../interfaces';

export type ChatLastMessage = NonNullable<Chat['lastMessage']>;

/**
 * Persist a message preview monotonically so an out-of-order concurrent write
 * cannot move the chat preview and updatedAt back to an older message.
 */
export async function saveChatLastMessage(
	chats: Pick<FirestoreCollection<Chat>, 'updateIf'>,
	chatId: string,
	lastMessage: ChatLastMessage
): Promise<boolean> {
	const result = await chats.updateIf(
		chatId,
		(current) => !current.lastMessage || current.lastMessage.timestamp <= lastMessage.timestamp,
		{ lastMessage, updatedAt: lastMessage.timestamp }
	);
	return result.updated;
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
