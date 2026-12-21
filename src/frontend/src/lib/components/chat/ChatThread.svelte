<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		Alert,
		AlertActions,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Avatar, AvatarFallback, AvatarImage } from '@moduix/svelte-tailwind/avatar';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import { Separator } from '@moduix/svelte-tailwind/separator';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import {
		ArrowDownIcon,
		ArrowLeftIcon,
		ArrowUpIcon,
		ChatsCircleIcon,
		ClipboardTextIcon,
		WarningCircleIcon
	} from 'phosphor-svelte';
	import apiClient, { ApiError } from '$lib/api';
	import { API_BASE_URL } from '$lib/config';
	import { authState } from '$lib/states/auth.svelte';
	import type { AuthUser, Chat, Message, MessagesResponse } from '$lib/types';
	import {
		dayKey,
		dayLabel,
		displayNameFor,
		initialsFor,
		mergeServerMessages,
		roleLineFor,
		type ChatMessageView
	} from './chatView';
	import ChatComposer from './ChatComposer.svelte';
	import ChatMessageItem from './ChatMessageItem.svelte';

	interface Props {
		chatId: string;
	}

	let { chatId }: Props = $props();

	const MESSAGE_WINDOW = 50;

	type PendingEntry = {
		message: ChatMessageView;
		files: File[];
		uploaded?: boolean;
		uploadedImages?: string[];
		uploadedAttachments?: NonNullable<Message['attachments']>;
		voice?: { blob: Blob; duration: number };
		uploadedAudioUrl?: string;
		localUrl?: string;
		delivering?: boolean;
	};

	let chat = $state<Chat | null>(null);
	let otherUser = $state<AuthUser | null>(null);
	let serverMessages = $state<Message[]>([]);
	let pending = $state<PendingEntry[]>([]);
	let isLoading = $state(true);
	let messagesLoading = $state(true);
	let loadingEarlier = $state(false);
	let loadError = $state('');
	let loadStatus = $state<number | null>(null);
	let messagesError = $state('');
	let messagesErrorStatus = $state<number | null>(null);
	let messageTotal = $state(0);
	let hasEarlierMessages = $state(false);
	let isAtBottom = $state(true);
	let messagesEl: HTMLDivElement | undefined = $state();

	let pollTimer: ReturnType<typeof setInterval> | undefined;
	let refreshTimer: ReturnType<typeof setTimeout> | undefined;
	let realtimeAuthUnsub: (() => void) | undefined;
	let realtimeMessagesUnsub: (() => void) | undefined;
	let destroyed = false;
	let inFlight = false;
	let pendingRealtimeRefresh = false;
	let lastRefreshAt = 0;
	let realtimeConnected = false;
	let reconcileFailed = false;
	let messageWindowGeneration = 0;
	let lastSignature = '';
	const localAudioUrls: string[] = [];

	const currentUser = $derived(authState.user);
	const title = $derived.by(() => {
		if (otherUser) return displayNameFor(otherUser) || 'Conversation';
		if (chat && chat.participants.length === 1) return 'Personal notes';
		return 'Conversation';
	});
	const roleLine = $derived.by(() => {
		if (otherUser) return roleLineFor(otherUser);
		if (chat && chat.participants.length > 1) return 'Participant details unavailable';
		return '';
	});
	const initials = $derived(initialsFor(title));
	const requestTypeHint = $derived<'work' | 'material' | null>(
		chat?.workRequestId ? 'work' : chat?.materialRequestId ? 'material' : null
	);

	const requestLink = $derived.by(() => {
		if (!chat) return null;
		if (chat.workRequestId) {
			return {
				href: `/requests/${chat.workRequestId}?type=work`,
				label: 'Work request'
			};
		}
		if (chat.materialRequestId) {
			return {
				href: `/requests/${chat.materialRequestId}?type=material`,
				label: 'Material request'
			};
		}
		return null;
	});

	const messages = $derived.by((): ChatMessageView[] => {
		const serverIds = new Set(serverMessages.map((message) => message.id));
		const pendingMessages = pending
			.filter((entry) => !serverIds.has(entry.message.id))
			.map((entry) => entry.message);

		return [...serverMessages, ...pendingMessages].sort(compareMessageOrder);
	});

	type TimelineItem =
		| { kind: 'date'; key: string; timestamp: string }
		| { kind: 'message'; key: string; message: ChatMessageView };

	const timeline = $derived.by((): TimelineItem[] => {
		const items: TimelineItem[] = [];
		let previousDay = '';

		for (const message of messages) {
			const key = dayKey(message.timestamp);
			if (key !== previousDay) {
				items.push({ kind: 'date', key: `date-${key}`, timestamp: message.timestamp });
				previousDay = key;
			}
			items.push({ kind: 'message', key: message.id, message });
		}

		return items;
	});

	function timeOf(value: string): number {
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function compareMessageOrder(
		a: Pick<Message, 'id' | 'timestamp'>,
		b: Pick<Message, 'id' | 'timestamp'>
	): number {
		const delta = timeOf(a.timestamp) - timeOf(b.timestamp);
		if (delta !== 0) return delta;
		if (a.id === b.id) return 0;
		return a.id < b.id ? -1 : 1;
	}

	function sortMessages(value: Message[]): Message[] {
		return [...value].sort(compareMessageOrder);
	}

	/**
	 * The API paginates oldest-first, so a plain GET returns the first page of a
	 * long thread. Always reconcile against the newest window; the server's
	 * per-page hasMore flag tracks earlier history separately.
	 */
	async function fetchMessageWindow(): Promise<MessagesResponse> {
		const response = await apiClient.getChatMessages(chatId, {
			limit: MESSAGE_WINDOW,
			latest: true
		});
		messageTotal = response.totalCount;
		return response;
	}

	async function loadEarlierMessages(): Promise<void> {
		if (loadingEarlier || !hasEarlierMessages) return;

		loadingEarlier = true;
		const element = messagesEl;
		const previousHeight = element?.scrollHeight ?? 0;
		const previousTop = element?.scrollTop ?? 0;
		const requestGeneration = messageWindowGeneration;

		try {
			const oldestLoaded = serverMessages[0];
			if (!oldestLoaded) return;
			const response = await apiClient.getChatMessages(chatId, {
				limit: MESSAGE_WINDOW,
				before: oldestLoaded.timestamp,
				beforeId: oldestLoaded.id
			});

			if (destroyed) return;
			if (requestGeneration !== messageWindowGeneration) return;

			const earlier = response.messages ?? [];
			if (earlier.length > 0) {
				const combined = new Map(serverMessages.map((message) => [message.id, message]));
				for (const message of earlier) combined.set(message.id, message);
				serverMessages = mergeServerMessages(serverMessages, sortMessages([...combined.values()]));
			}
			hasEarlierMessages = earlier.length > 0 && response.hasMore;
			messagesError = '';
			messagesErrorStatus = null;

			await tick();
			if (element) {
				element.scrollTop = element.scrollHeight - previousHeight + previousTop;
			}
		} catch (error: unknown) {
			if (requestGeneration !== messageWindowGeneration) return;
			messagesError = errorText(error, 'Could not load earlier messages.');
			messagesErrorStatus = errorStatusOf(error);
		} finally {
			loadingEarlier = false;
		}
	}

	function errorText(error: unknown, fallback: string): string {
		if (error instanceof ApiError) {
			if (error.status === 401)
				return 'Your session expired. Sign in again to open this conversation.';
			if (error.status === 403) return 'You are not a participant in this conversation.';
			if (error.status === 404) return 'This conversation could not be found.';
			return error.message || fallback;
		}
		return error instanceof Error ? error.message : fallback;
	}

	function errorStatusOf(error: unknown): number | null {
		return error instanceof ApiError ? error.status : null;
	}

	async function loadThread(): Promise<void> {
		isLoading = true;
		messagesLoading = true;
		loadError = '';
		loadStatus = null;
		messagesError = '';
		messagesErrorStatus = null;
		hasEarlierMessages = false;
		messageTotal = 0;
		reconcileFailed = false;
		messageWindowGeneration += 1;

		const [chatResult, messagesResult] = await Promise.allSettled([
			apiClient.getChatById(chatId),
			fetchMessageWindow()
		]);

		if (destroyed) return;

		if (chatResult.status === 'fulfilled') {
			chat = chatResult.value;
			void resolveOtherParticipant(chatResult.value);
		} else {
			loadError = errorText(chatResult.reason, 'Could not load this conversation.');
			loadStatus = errorStatusOf(chatResult.reason);
		}

		if (messagesResult.status === 'fulfilled') {
			serverMessages = sortMessages(messagesResult.value.messages ?? []);
			hasEarlierMessages = serverMessages.length > 0 && Boolean(messagesResult.value.hasMore);
		} else {
			serverMessages = [];
			hasEarlierMessages = false;
			reconcileFailed = true;
			messagesError = errorText(messagesResult.reason, 'Could not load messages.');
			messagesErrorStatus = errorStatusOf(messagesResult.reason);
		}

		isLoading = false;
		messagesLoading = false;

		if (!loadError) {
			startPolling();
			void startRealtimeSignal();
			await scrollToBottom('auto');
		}
	}

	async function resolveOtherParticipant(chatData: Chat): Promise<void> {
		const userId = authState.user?.id;
		const otherId = chatData.participants.find((participantId) => participantId !== userId);
		if (!otherId) return;

		try {
			const profile = await apiClient.getUserById(otherId);
			if (!destroyed) otherUser = profile;
		} catch (error) {
			console.warn('[Chat] Could not resolve the other participant:', error);
		}
	}

	async function refreshMessages(force = false): Promise<void> {
		if (destroyed) return;
		if (inFlight) {
			// A realtime refresh must never be dropped while polling is paused.
			if (force) pendingRealtimeRefresh = true;
			return;
		}
		if (!force && Date.now() - lastRefreshAt < 900) return;

		inFlight = true;
		try {
			const response = await fetchMessageWindow();
			if (destroyed) return;

			const next = sortMessages(response.messages ?? []);
			const previousLatest = serverMessages[serverMessages.length - 1];
			const windowOldest = next[0];
			const missedWindow = Boolean(
				previousLatest && windowOldest && compareMessageOrder(previousLatest, windowOldest) < 0
			);
			if (missedWindow) {
				messageWindowGeneration += 1;
			}
			const combined = new Map<string, Message>();
			if (!missedWindow) {
				for (const message of serverMessages) combined.set(message.id, message);
			}
			for (const message of next) combined.set(message.id, message);
			serverMessages = mergeServerMessages(serverMessages, sortMessages([...combined.values()]));
			if (previousLatest === undefined || missedWindow) {
				hasEarlierMessages = next.length > 0 && response.hasMore;
			}
			reconcileFailed = false;
			messagesError = '';
			messagesErrorStatus = null;

			const serverIds = new Set(next.map((message) => message.id));
			for (const entry of pending) {
				if (serverIds.has(entry.message.id) && entry.localUrl) {
					URL.revokeObjectURL(entry.localUrl);
					const index = localAudioUrls.indexOf(entry.localUrl);
					if (index >= 0) localAudioUrls.splice(index, 1);
				}
			}
			pending = pending.filter((entry) => !serverIds.has(entry.message.id));
			if (realtimeConnected) stopPolling();
		} catch (error: unknown) {
			const status = errorStatusOf(error);
			if (status === 401) {
				messagesError = errorText(error, 'Your session expired.');
				messagesErrorStatus = status;
				stopPolling();
			} else {
				reconcileFailed = true;
				messagesError = errorText(error, 'Could not refresh messages.');
				messagesErrorStatus = status;
				startPolling();
			}
		} finally {
			inFlight = false;
			lastRefreshAt = Date.now();
			if (pendingRealtimeRefresh && !destroyed) {
				pendingRealtimeRefresh = false;
				void refreshMessages(true);
			}
		}
	}

	function startPolling(): void {
		if (destroyed || pollTimer || messagesErrorStatus === 401) return;
		pollTimer = setInterval(() => {
			if (!document.hidden) void refreshMessages(false);
		}, 5000);
	}

	function stopPolling(): void {
		if (pollTimer) {
			clearInterval(pollTimer);
			pollTimer = undefined;
		}
	}

	function handleRealtimeStatus(status: 'connected' | 'cached' | 'error'): void {
		if (destroyed) return;
		realtimeConnected = status === 'connected';
		// The listener refreshes through scheduleRealtimeRefresh; the 5s timer
		// is only the fallback while Firestore is unavailable or cache-only.
		if (realtimeConnected) {
			if (!reconcileFailed) stopPolling();
		} else {
			startPolling();
		}
	}

	function scheduleRealtimeRefresh(): void {
		if (destroyed) return;
		if (refreshTimer) clearTimeout(refreshTimer);
		refreshTimer = setTimeout(() => {
			refreshTimer = undefined;
			void refreshMessages(true);
		}, 350);
	}

	async function startRealtimeSignal(): Promise<void> {
		if (realtimeAuthUnsub) return;
		try {
			const [{ auth }, { onAuthStateChanged }, { realtimeChatService }] = await Promise.all([
				import('$lib/firebase'),
				import('firebase/auth'),
				import('$lib/services/realtimeChat')
			]);

			if (destroyed) return;

			realtimeAuthUnsub = onAuthStateChanged(auth, (firebaseUser) => {
				realtimeMessagesUnsub?.();
				realtimeMessagesUnsub = undefined;
				realtimeConnected = false;
				if (destroyed) return;
				if (!firebaseUser) {
					startPolling();
					return;
				}

				try {
					realtimeMessagesUnsub = realtimeChatService.subscribeToMessages(
						chatId,
						() => scheduleRealtimeRefresh(),
						50,
						{ onStatus: handleRealtimeStatus }
					);
				} catch (error) {
					realtimeConnected = false;
					console.warn('[Chat] Firebase message listener could not start:', error);
					startPolling();
				}
			});
		} catch (error) {
			realtimeConnected = false;
			console.warn('[Chat] Firebase is unavailable; using 5s polling.', error);
			startPolling();
		}
	}

	async function scrollToBottom(behavior: ScrollBehavior = 'smooth'): Promise<void> {
		await tick();
		if (!messagesEl) return;
		messagesEl.scrollTo({ top: messagesEl.scrollHeight, behavior });
	}

	function handleScroll(): void {
		if (!messagesEl) return;
		isAtBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 120;
	}

	function handleVisibilityChange(): void {
		if (!document.hidden) void refreshMessages(true);
	}

	function patchPending(
		id: string,
		patch: Partial<Omit<PendingEntry, 'message'>>,
		messagePatch: Partial<ChatMessageView> = {}
	): void {
		pending = pending.map((entry) => {
			if (entry.message.id !== id) return entry;
			return { ...entry, ...patch, message: { ...entry.message, ...messagePatch } };
		});
	}

	function createMessageId(): string {
		try {
			return crypto.randomUUID();
		} catch {
			return `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
		}
	}

	function submitDraft(draft: { text: string; files: File[] }): void {
		const user = authState.user;
		if (!user) return;

		const id = createMessageId();
		const entry: PendingEntry = {
			message: {
				id,
				senderId: user.id,
				content: draft.text,
				timestamp: new Date().toISOString(),
				images: [],
				attachments: [],
				deliveryState: 'sending',
				localFiles: draft.files.map((file) => ({ name: file.name, size: file.size }))
			},
			files: draft.files
		};

		pending = [...pending, entry];
		void deliverText(id);
	}

	async function deliverText(id: string): Promise<void> {
		const entry = pending.find((candidate) => candidate.message.id === id);
		if (!entry || entry.delivering) return;

		patchPending(id, { delivering: true }, { deliveryState: 'sending', deliveryError: undefined });

		try {
			let images = entry.uploadedImages ?? [];
			let attachments = entry.uploadedAttachments ?? [];

			if (entry.files.length > 0 && !entry.uploaded) {
				for (const file of entry.files) {
					const formData = new FormData();
					formData.append('file', file);
					formData.append('messageId', id);
					const uploaded = await apiClient.uploadChatFile(chatId, formData);

					if (file.type.startsWith('image/')) {
						images = [...images, uploaded.filePath];
					} else {
						attachments = [
							...attachments,
							{
								fileName: file.name,
								filePath: uploaded.filePath,
								fileType: file.type || uploaded.mimeType || 'application/octet-stream',
								size: file.size
							}
						];
					}
				}

				patchPending(id, {
					uploaded: true,
					uploadedImages: images,
					uploadedAttachments: attachments
				});
			}

			await apiClient.sendChatMessage(chatId, {
				content: entry.message.content,
				images: images.length > 0 ? images : undefined,
				attachments: attachments.length > 0 ? attachments : undefined,
				messageId: id
			});

			patchPending(
				id,
				{},
				{
					deliveryState: 'sent',
					deliveryError: undefined,
					images,
					attachments,
					localFiles: undefined
				}
			);
			await refreshMessages(true);
		} catch (error: unknown) {
			console.error('[Chat] Message send failed:', error);
			patchPending(
				id,
				{},
				{ deliveryState: 'failed', deliveryError: errorText(error, 'Message could not be sent.') }
			);
		} finally {
			patchPending(id, { delivering: false });
		}
	}

	function submitVoice(draft: { blob: Blob; duration: number }): void {
		const user = authState.user;
		if (!user) return;

		const id = createMessageId();
		const localUrl = URL.createObjectURL(draft.blob);
		localAudioUrls.push(localUrl);

		const entry: PendingEntry = {
			message: {
				id,
				senderId: user.id,
				content: '',
				timestamp: new Date().toISOString(),
				audioType: 'voice',
				audioUrl: localUrl,
				audioDuration: draft.duration,
				deliveryState: 'sending'
			},
			files: [],
			voice: draft,
			localUrl
		};

		pending = [...pending, entry];
		void deliverVoice(id);
	}

	function audioExtension(mimeType: string): string {
		if (mimeType.includes('ogg')) return 'ogg';
		if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
		return 'webm';
	}

	async function deliverVoice(id: string): Promise<void> {
		const entry = pending.find((candidate) => candidate.message.id === id);
		if (!entry?.voice || entry.delivering) return;

		patchPending(id, { delivering: true }, { deliveryState: 'sending', deliveryError: undefined });

		try {
			let audioUrl = entry.uploadedAudioUrl;

			if (!audioUrl) {
				const token = authState.token;
				if (!token) throw new Error('Authentication token is missing. Please sign in again.');

				const mimeType = entry.voice.blob.type || 'audio/webm';
				const file = new File([entry.voice.blob], `${id}.${audioExtension(mimeType)}`, {
					type: mimeType
				});
				const formData = new FormData();
				formData.append('voice', file);
				formData.append('messageId', id);

				const response = await fetch(`${API_BASE_URL}/api/chat/${chatId}/upload-voice`, {
					method: 'POST',
					headers: { Authorization: `Bearer ${token}` },
					body: formData
				});

				if (!response.ok) {
					let serverMessage = '';
					try {
						const data = (await response.json()) as { message?: string };
						serverMessage = data.message || '';
					} catch {
						// The response may not be JSON.
					}
					console.warn('[Chat] Voice upload rejected:', response.status, serverMessage);
					throw new Error(
						response.status >= 500
							? 'Could not upload the voice message. Retry in a moment.'
							: serverMessage || 'Voice upload failed.'
					);
				}

				const result = (await response.json()) as { filePath?: string };
				if (!result.filePath) throw new Error('Voice upload did not return a file path.');
				audioUrl = result.filePath;
				patchPending(id, { uploadedAudioUrl: audioUrl });
			}

			await apiClient.sendChatMessage(chatId, {
				audioType: 'voice',
				audioUrl,
				audioDuration: Math.max(1, entry.voice.duration),
				messageId: id
			});

			patchPending(id, {}, { deliveryState: 'sent', deliveryError: undefined });
			await refreshMessages(true);
		} catch (error: unknown) {
			console.error('[Chat] Voice message send failed:', error);
			patchPending(
				id,
				{},
				{
					deliveryState: 'failed',
					deliveryError: errorText(error, 'Voice message could not be sent.')
				}
			);
		} finally {
			patchPending(id, { delivering: false });
		}
	}

	function retryMessage(id: string): void {
		const entry = pending.find((candidate) => candidate.message.id === id);
		if (!entry) return;

		if (entry.voice) void deliverVoice(id);
		else void deliverText(id);
	}

	function discardMessage(id: string): void {
		const entry = pending.find((candidate) => candidate.message.id === id);
		if (entry?.localUrl) {
			URL.revokeObjectURL(entry.localUrl);
			const index = localAudioUrls.indexOf(entry.localUrl);
			if (index >= 0) localAudioUrls.splice(index, 1);
		}
		pending = pending.filter((candidate) => candidate.message.id !== id);
	}

	function teardown(): void {
		destroyed = true;
		pendingRealtimeRefresh = false;
		realtimeConnected = false;
		reconcileFailed = false;
		stopPolling();
		if (refreshTimer) clearTimeout(refreshTimer);
		realtimeMessagesUnsub?.();
		realtimeAuthUnsub?.();
		for (const url of localAudioUrls) URL.revokeObjectURL(url);
		localAudioUrls.length = 0;
	}

	onMount(() => {
		void loadThread();
		document.addEventListener('visibilitychange', handleVisibilityChange);

		return () => {
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			teardown();
		};
	});

	$effect(() => {
		const signature =
			messages.length > 0 ? `${messages.length}:${messages[messages.length - 1].id}` : '0';
		if (signature === lastSignature) return;

		const firstRender = lastSignature === '';
		lastSignature = signature;

		if (firstRender || isAtBottom) {
			void scrollToBottom(firstRender ? 'auto' : 'smooth');
		}
	});
</script>

<section
	class="bg-surface flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
	aria-busy={isLoading}
>
	{#if isLoading}
		<header class="border-hairline flex flex-none items-center gap-3 border-b p-2.5 sm:p-3">
			<Skeleton class="size-9 shrink-0 rounded-full" />
			<div class="min-w-0 flex-1 space-y-2">
				<Skeleton class="h-3.5 w-40 max-w-full" />
				<Skeleton class="h-3 w-24 max-w-full" />
			</div>
			<Skeleton class="hidden h-8 w-20 sm:block" />
		</header>
		<div class="min-h-0 flex-1 space-y-4 p-4">
			<Skeleton class="mx-auto h-3 w-16" />
			<div class="flex items-end gap-2">
				<Skeleton class="size-7 shrink-0 rounded-full" />
				<Skeleton class="h-16 w-2/3 max-w-md rounded-lg" />
			</div>
			<div class="flex justify-end">
				<Skeleton class="h-12 w-1/2 max-w-sm rounded-lg" />
			</div>
			<div class="flex items-end gap-2">
				<Skeleton class="size-7 shrink-0 rounded-full" />
				<Skeleton class="h-24 w-3/5 max-w-md rounded-lg" />
			</div>
			<div class="flex justify-end">
				<Skeleton class="h-16 w-2/5 max-w-xs rounded-lg" />
			</div>
		</div>
		<div class="border-hairline flex-none border-t p-3">
			<Skeleton class="h-20 w-full rounded-md" />
		</div>
	{:else if loadError && !chat}
		<div class="flex min-h-0 flex-1 items-center justify-center">
			<Empty class="gap-2 px-6 py-10">
				<EmptyIcon class="text-muted-foreground bg-transparent p-0">
					<WarningCircleIcon size={24} aria-hidden="true" />
				</EmptyIcon>
				<EmptyContent>
					<EmptyTitle class="display-sm">Conversation unavailable</EmptyTitle>
					<EmptyDescription class="body-sm">{loadError}</EmptyDescription>
				</EmptyContent>
				<EmptyActions>
					{#if loadStatus === 401}
						<Button size="sm">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/auth/login')}>Sign in again</a>
							{/snippet}
						</Button>
					{:else}
						<Button
							size="sm"
							variant="outline"
							class="btn-secondary"
							onclick={() => void loadThread()}
						>
							Retry
						</Button>
					{/if}
					<Button size="sm" variant="ghost">
						{#snippet asChild(props)}
							<a {...props()} href={resolve('/chat')}>Back to chats</a>
						{/snippet}
					</Button>
				</EmptyActions>
			</Empty>
		</div>
	{:else}
		<header
			class="border-hairline bg-surface flex flex-none items-center gap-2 border-b p-2.5 sm:p-3"
		>
			<Button variant="ghost" size="icon-sm" class="lg:hidden" aria-label="Back to conversations">
				{#snippet asChild(props)}
					<a {...props()} href={resolve('/chat')}>
						<ArrowLeftIcon aria-hidden="true" />
					</a>
				{/snippet}
			</Button>

			<Avatar size="sm" class="shrink-0">
				{#if otherUser?.profile?.avatarUrl}
					<AvatarImage src={otherUser.profile.avatarUrl} alt="" />
				{/if}
				<AvatarFallback>{initials}</AvatarFallback>
			</Avatar>

			<div class="min-w-0 flex-1">
				<h2 class="body-sm-strong text-ink truncate">{title}</h2>
				<p class="caption text-muted-foreground truncate">{roleLine}</p>
			</div>

			{#if requestLink}
				<Button variant="outline" size="sm" class="btn-secondary hidden md:inline-flex">
					{#snippet asChild(props)}
						<a
							{...props()}
							href={resolve(requestLink.href as '/requests')}
							aria-label={requestLink.label}
						>
							<ClipboardTextIcon aria-hidden="true" />
							<span class="hidden lg:inline">{requestLink.label}</span>
						</a>
					{/snippet}
				</Button>
			{/if}
		</header>

		{#if messagesError && messages.length > 0}
			<div class="flex-none p-3 pb-0">
				<Alert status="error">
					<AlertIndicator>
						<WarningCircleIcon aria-hidden="true" />
					</AlertIndicator>
					<AlertContent>
						<AlertTitle class="body-sm-strong">Messages may be out of date</AlertTitle>
						<AlertDescription class="caption">{messagesError}</AlertDescription>
						<AlertActions>
							{#if messagesErrorStatus === 401}
								<Button size="xs" variant="outline" class="btn-secondary">
									{#snippet asChild(props)}
										<a {...props()} href={resolve('/auth/login')}>Sign in</a>
									{/snippet}
								</Button>
							{:else}
								<Button
									size="xs"
									variant="outline"
									class="btn-secondary"
									onclick={() => void refreshMessages(true)}
								>
									Retry
								</Button>
							{/if}
						</AlertActions>
					</AlertContent>
				</Alert>
			</div>
		{/if}

		<div class="relative flex min-h-0 flex-1 flex-col">
			<div
				bind:this={messagesEl}
				onscroll={handleScroll}
				class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4"
				role="log"
				aria-label={`Messages with ${title}`}
			>
				{#if messagesLoading}
					<div class="space-y-4">
						<Skeleton class="mx-auto h-3 w-16" />
						<div class="flex items-end gap-2">
							<Skeleton class="size-7 shrink-0 rounded-full" />
							<Skeleton class="h-16 w-2/3 max-w-md rounded-lg" />
						</div>
						<div class="flex justify-end">
							<Skeleton class="h-12 w-1/2 max-w-sm rounded-lg" />
						</div>
						<div class="flex items-end gap-2">
							<Skeleton class="size-7 shrink-0 rounded-full" />
							<Skeleton class="h-24 w-3/5 max-w-md rounded-lg" />
						</div>
					</div>
				{:else if messagesError && messages.length === 0}
					<div class="flex min-h-full items-center justify-center py-8">
						<Empty class="gap-2 px-4">
							<EmptyIcon class="text-muted-foreground bg-transparent p-0">
								<WarningCircleIcon size={24} aria-hidden="true" />
							</EmptyIcon>
							<EmptyContent>
								<EmptyTitle class="body-sm-strong">Messages could not load</EmptyTitle>
								<EmptyDescription class="caption">{messagesError}</EmptyDescription>
							</EmptyContent>
							<EmptyActions>
								<Button
									size="xs"
									variant="outline"
									class="btn-secondary"
									onclick={() => void refreshMessages(true)}
								>
									Retry
								</Button>
							</EmptyActions>
						</Empty>
					</div>
				{:else if messages.length === 0}
					<div class="flex min-h-full items-center justify-center py-8">
						<Empty class="gap-2 px-4">
							<EmptyIcon class="text-muted-foreground bg-transparent p-0">
								<ChatsCircleIcon size={24} aria-hidden="true" />
							</EmptyIcon>
							<EmptyContent>
								<EmptyTitle class="body-sm-strong">No messages yet</EmptyTitle>
								<EmptyDescription class="caption">
									Send the first message to {title}.
								</EmptyDescription>
							</EmptyContent>
						</Empty>
					</div>
				{:else}
					{#if hasEarlierMessages && serverMessages.length > 0}
						<div class="flex justify-center pb-1">
							<Button
								size="sm"
								variant="outline"
								class="btn-secondary"
								loading={loadingEarlier}
								loadingText="Loading"
								onclick={() => void loadEarlierMessages()}
							>
								<ArrowUpIcon aria-hidden="true" />
								Load earlier messages
							</Button>
						</div>
					{/if}
					{#if messageTotal > serverMessages.length && serverMessages.length > 0}
						<p class="caption text-muted-foreground pb-1 text-center">
							Showing the latest {serverMessages.length} of {messageTotal} messages.
						</p>
					{/if}
					<div class="space-y-3">
						{#each timeline as item (item.key)}
							{#if item.kind === 'date'}
								<div class="flex items-center gap-3 py-1">
									<Separator class="flex-1" />
									<span class="eyebrow-mono shrink-0">{dayLabel(item.timestamp)}</span>
									<Separator class="flex-1" />
								</div>
							{:else}
								<ChatMessageItem
									message={item.message}
									currentUserId={currentUser?.id ?? ''}
									otherName={title}
									{chatId}
									{requestTypeHint}
									onretry={retryMessage}
									ondiscard={discardMessage}
								/>
							{/if}
						{/each}
					</div>
				{/if}
			</div>

			{#if !isAtBottom && messages.length > 0}
				<div class="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
					<Button
						size="sm"
						variant="outline"
						class="btn-secondary shadow-level-4 pointer-events-auto"
						onclick={() => void scrollToBottom('smooth')}
					>
						<ArrowDownIcon aria-hidden="true" />
						Latest
					</Button>
				</div>
			{/if}
		</div>

		<ChatComposer
			otherName={title}
			disabled={messagesLoading || loadStatus === 401 || messagesErrorStatus === 401}
			onsend={submitDraft}
			onvoicesend={submitVoice}
		/>
	{/if}
</section>
