import { formatDate } from '$lib/format';
import type { Chat, Message, UserProfileUI } from '$lib/types';

/** A message plus client-only delivery metadata for optimistic sends. */
export type ChatMessageView = Message & {
	deliveryState?: 'sending' | 'sent' | 'failed';
	deliveryError?: string;
	localFiles?: Array<{ name: string; size: number }>;
};

/** The display name for a participant, preferring the business name for suppliers. */
export function displayNameFor(profile?: UserProfileUI | null): string {
	if (!profile) return '';

	const fullName = profile.profile?.fullName?.trim();
	const companyName = profile.profile?.companyName?.trim();

	if (profile.userType === 'supplier') {
		return companyName || fullName || profile.email?.split('@')[0] || profile.phoneNumber || '';
	}

	return fullName || companyName || profile.email?.split('@')[0] || profile.phoneNumber || '';
}

/** "Expert · Waterproofing", "Supplier · Cement & steel", or "Customer". */
export function roleLineFor(profile?: UserProfileUI | null): string {
	if (!profile) return '';

	const skill =
		profile.profile?.expertise ||
		profile.profile?.mainExpertise ||
		profile.profile?.category ||
		profile.profile?.mainMaterial ||
		'';

	if (profile.userType === 'supplier') return ['Supplier', skill].filter(Boolean).join(' · ');
	if (profile.userType === 'expert') return ['Expert', skill].filter(Boolean).join(' · ');
	if (profile.userType === 'customer') return 'Customer';
	return 'Member';
}

export function initialsFor(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);

	if (parts.length === 0) return '?';
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** A one-line preview that only claims what the API returned. */
export function lastMessageSnippet(chat: Chat, currentUserId: string | undefined): string {
	const last = chat.lastMessage;
	if (!last) return 'No messages yet';

	if (last.audioType === 'voice') {
		return last.senderId === currentUserId ? 'You: Voice message' : 'Voice message';
	}

	if (last.images && last.images.length > 0) {
		return last.senderId === currentUserId ? 'You: Photo' : 'Photo';
	}

	const content = last.content?.trim();
	if (!content) return 'New message';

	return last.senderId === currentUserId ? `You: ${content}` : content;
}

export function dayKey(timestamp: string): string {
	const date = new Date(timestamp);
	return Number.isNaN(date.getTime()) ? 'unknown' : date.toDateString();
}

export function dayLabel(timestamp: string): string {
	const date = new Date(timestamp);
	if (Number.isNaN(date.getTime())) return 'Unknown date';

	const today = new Date();
	const yesterday = new Date();
	yesterday.setDate(today.getDate() - 1);

	if (date.toDateString() === today.toDateString()) return 'Today';
	if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
	return formatDate(date);
}

export type FileKind = 'image' | 'pdf' | 'document' | 'sheet' | 'cad' | 'other';

export function fileKind(fileName: string): FileKind {
	const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
	if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(extension)) return 'image';
	if (extension === 'pdf') return 'pdf';
	if (['doc', 'docx', 'txt', 'rtf', 'odt'].includes(extension)) return 'document';
	if (['xls', 'xlsx', 'csv', 'ods'].includes(extension)) return 'sheet';
	if (['dwg', 'dxf'].includes(extension)) return 'cad';
	return 'other';
}

export function isViewableFile(fileName: string): boolean {
	const kind = fileKind(fileName);
	return kind === 'image' || kind === 'pdf';
}

/**
 * Chat documents are written straight to Firestore, so a participant could
 * store a `javascript:` URL. Only allow http(s), blob, and storage-relative
 * paths in href/src attributes.
 */
export function safeUrl(value: string | null | undefined): string | null {
	if (!value) return null;
	const url = value.trim();
	if (!url) return null;
	if (/^(https?:|blob:)/i.test(url)) return url;
	if (/^\/(?!\/)/.test(url)) return url;
	if (!url.includes(':') && /^[\w.-]+(\/|$)/.test(url)) return url;
	return null;
}

/** Keep a stable signed audio URL across polls so playback is not interrupted. */
const signedAudioAt = new Map<string, number>();
const SIGNED_AUDIO_REUSE_MS = 10 * 60 * 1000;

export function mergeServerMessages(previous: Message[], next: Message[]): Message[] {
	const previousById = new Map(previous.map((message) => [message.id, message]));

	return next.map((message) => {
		const old = previousById.get(message.id);
		const sameAudio = old?.audioUrl && old.audioUrl === message.audioUrl;

		if (old?.signedAudioUrl && sameAudio) {
			const signedAt = signedAudioAt.get(message.id) ?? 0;
			if (Date.now() - signedAt < SIGNED_AUDIO_REUSE_MS) {
				return { ...message, signedAudioUrl: old.signedAudioUrl };
			}
		}

		if (message.signedAudioUrl) signedAudioAt.set(message.id, Date.now());
		return message;
	});
}
