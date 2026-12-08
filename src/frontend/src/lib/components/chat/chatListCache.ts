import type { AuthUser, Chat } from '$lib/types';

/**
 * Keeps the inbox warm while the user moves between `/chat` and
 * `/chat/[chatId]`. The cache is scoped to a user and revalidated in the
 * background on every mount, so it can never become the only source of truth.
 */
export const chatListCache: {
	userId: string;
	chats: Chat[];
	profiles: Record<string, AuthUser>;
	cachedAt: number;
} = {
	userId: '',
	chats: [],
	profiles: {},
	cachedAt: 0
};

export const CHAT_LIST_CACHE_TTL_MS = 5 * 60 * 1000;
