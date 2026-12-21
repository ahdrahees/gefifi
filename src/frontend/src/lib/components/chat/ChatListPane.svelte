<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { afterNavigate, replaceState } from '$app/navigation';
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
	import {
		InputGroup,
		InputGroupAddon,
		InputGroupInput
	} from '@moduix/svelte-tailwind/input-group';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { ChatsCircleIcon, MagnifyingGlassIcon, WarningCircleIcon } from 'phosphor-svelte';
	import apiClient, { ApiError } from '$lib/api';
	import { formatRelativeTime } from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import type { AuthUser, Chat } from '$lib/types';
	import { CHAT_LIST_CACHE_TTL_MS, chatListCache } from './chatListCache';
	import { displayNameFor, initialsFor, lastMessageSnippet, roleLineFor } from './chatView';

	interface Props {
		activeChatId?: string | null;
		class?: string;
	}

	let { activeChatId = null, class: className = '' }: Props = $props();

	type EnrichedRow = {
		chat: Chat;
		displayName: string;
		initials: string;
		avatarUrl?: string;
		roleLine: string;
		snippet: string;
	};

	const initialUserId = authState.user?.id ?? '';
	const cached =
		chatListCache.userId === initialUserId &&
		Date.now() - chatListCache.cachedAt < CHAT_LIST_CACHE_TTL_MS
			? chatListCache
			: null;

	let rawChats = $state<Chat[]>(cached ? [...cached.chats] : []);
	let profiles = $state<Record<string, AuthUser>>(cached ? { ...cached.profiles } : {});
	let realtimeLast = $state<Record<string, NonNullable<Chat['lastMessage']>>>({});
	let isLoading = $state(!cached);
	let errorMessage = $state('');
	let errorStatus = $state<number | null>(null);

	let destroyed = false;
	let inFlight = false;
	let pendingRefresh = false;
	let realtimeConnected = false;
	let reconcileFailed = false;
	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	let pollTimer: ReturnType<typeof setInterval> | undefined;
	let realtimeTimer: ReturnType<typeof setTimeout> | undefined;
	let realtimeUnsub: (() => void) | undefined;
	let realtimeAuthUnsub: (() => void) | undefined;
	const attemptedProfiles: string[] = cached ? Object.keys(cached.profiles) : [];

	const currentUserId = $derived(authState.user?.id ?? '');
	let searchInput = $state(page.url.searchParams.get('q') ?? '');

	const chats = $derived.by((): EnrichedRow[] => {
		return rawChats
			.map((chat) => {
				const otherId = chat.participants.find((participantId) => participantId !== currentUserId);
				const profile = otherId ? profiles[otherId] : undefined;
				const fallback = chat.participants.length === 1 ? 'Personal notes' : 'Conversation';
				const displayName = (profile ? displayNameFor(profile) : '') || fallback;
				const preferredLast = preferredLastMessage(chat);

				return {
					chat,
					displayName,
					initials: initialsFor(displayName),
					avatarUrl: profile?.profile?.avatarUrl,
					roleLine: profile
						? roleLineFor(profile)
						: otherId
							? 'Participant details unavailable'
							: '',
					snippet: lastMessageSnippet({ ...chat, lastMessage: preferredLast }, currentUserId)
				};
			})
			.sort((a, b) => timeOf(b.chat.updatedAt) - timeOf(a.chat.updatedAt));
	});

	const filteredChats = $derived.by((): EnrichedRow[] => {
		const needle = searchInput.trim().toLowerCase();
		if (!needle) return chats;

		return chats.filter(
			(row) =>
				row.displayName.toLowerCase().includes(needle) || row.snippet.toLowerCase().includes(needle)
		);
	});

	function timeOf(value: string | undefined): number {
		if (!value) return 0;
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function preferredLastMessage(chat: Chat): Chat['lastMessage'] {
		const live = realtimeLast[chat.id];
		const fromApi = chat.lastMessage;
		if (!live) return fromApi;
		if (!fromApi) return live;
		return timeOf(live.timestamp) >= timeOf(fromApi.timestamp) ? live : fromApi;
	}

	function errorText(error: unknown, fallback: string): string {
		if (error instanceof ApiError) {
			if (error.status === 401)
				return 'Your session expired. Sign in again to see your conversations.';
			return error.message || fallback;
		}
		return error instanceof Error ? error.message : fallback;
	}

	function errorStatusOf(error: unknown): number | null {
		return error instanceof ApiError ? error.status : null;
	}

	async function loadProfiles(list: Chat[]): Promise<void> {
		const userId = authState.user?.id;
		const participantIds: string[] = [];

		for (const chat of list) {
			for (const participantId of chat.participants) {
				if (participantId !== userId && !participantIds.includes(participantId)) {
					participantIds.push(participantId);
				}
			}
		}

		const missing = participantIds.filter((id) => !attemptedProfiles.includes(id));
		if (missing.length === 0) return;
		for (const id of missing) attemptedProfiles.push(id);

		const results = await Promise.all(
			missing.map(async (id) => {
				try {
					return [id, await apiClient.getUserById(id)] as const;
				} catch (error) {
					console.warn(`[Chat] Could not load profile ${id}:`, error);
					return null;
				}
			})
		);

		const next = { ...profiles };
		for (const result of results) {
			if (result) next[result[0]] = result[1];
		}
		profiles = next;
	}

	async function fetchChats(silent = false): Promise<number | null> {
		if (destroyed) return null;
		if (inFlight) {
			pendingRefresh = true;
			return null;
		}
		inFlight = true;

		try {
			const list = await apiClient.getUserChats();
			if (destroyed) return null;

			await loadProfiles(list);
			if (destroyed) return null;

			rawChats = list;
			reconcileFailed = false;
			errorMessage = '';
			errorStatus = null;

			chatListCache.userId = authState.user?.id ?? '';
			chatListCache.chats = [...list];
			chatListCache.profiles = { ...profiles };
			chatListCache.cachedAt = Date.now();
			if (realtimeConnected) stopPolling();
			return null;
		} catch (error: unknown) {
			const status = errorStatusOf(error);
			errorStatus = status;

			const hasRows = rawChats.length > 0;
			if ((!silent && !hasRows) || status === 401) {
				errorMessage = errorText(error, 'Could not load conversations.');
			}
			if (status === 401) {
				stopPolling();
			} else {
				reconcileFailed = true;
				startPolling();
			}
			return status;
		} finally {
			inFlight = false;
			if (!destroyed) isLoading = false;
			if (pendingRefresh && !destroyed) {
				pendingRefresh = false;
				void fetchChats(true);
			}
		}
	}

	function startPolling(): void {
		if (destroyed || pollTimer || errorStatus === 401) return;
		pollTimer = setInterval(() => {
			if (!document.hidden) void fetchChats(true);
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
		// While the realtime listener is healthy its snapshot callback drives
		// refreshes; the 5s timer is only the fallback for cache-only/offline
		// snapshots and failed reconciliation.
		if (realtimeConnected) {
			if (!reconcileFailed) stopPolling();
		} else {
			startPolling();
		}
	}

	async function startRealtime(): Promise<void> {
		if (realtimeAuthUnsub) return;
		const userId = authState.user?.id;
		if (!userId) return;

		try {
			const [{ auth }, { onAuthStateChanged }, { realtimeChatService }] = await Promise.all([
				import('$lib/firebase'),
				import('firebase/auth'),
				import('$lib/services/realtimeChat')
			]);

			if (destroyed) return;

			realtimeAuthUnsub = onAuthStateChanged(auth, (firebaseUser) => {
				realtimeUnsub?.();
				realtimeUnsub = undefined;
				realtimeConnected = false;
				if (destroyed) return;
				if (!firebaseUser) {
					startPolling();
					return;
				}

				try {
					realtimeUnsub = realtimeChatService.subscribeToUserChats(
						userId,
						(liveChats) => {
							if (destroyed) return;
							const next = { ...realtimeLast };
							for (const live of liveChats) {
								if (live.lastMessage) next[live.id] = live.lastMessage;
							}
							realtimeLast = next;

							if (realtimeTimer) clearTimeout(realtimeTimer);
							realtimeTimer = setTimeout(() => {
								realtimeTimer = undefined;
								void fetchChats(true);
							}, 500);
						},
						{ onStatus: handleRealtimeStatus }
					);
				} catch (error) {
					realtimeConnected = false;
					console.warn('[Chat] Firebase chat list listener could not start:', error);
					startPolling();
				}
			});
		} catch (error) {
			realtimeConnected = false;
			console.warn('[Chat] Firebase is unavailable; using 5s polling.', error);
			startPolling();
		}
	}

	async function initialise(): Promise<void> {
		const status = await fetchChats(false);
		if (destroyed) return;
		if (status !== 401) startPolling();
		void startRealtime();
	}

	function syncUrl(): void {
		const url = new URL(page.url);
		if (searchInput.trim()) url.searchParams.set('q', searchInput);
		else url.searchParams.delete('q');

		const basePath = activeChatId ? `/chat/${activeChatId}` : '/chat';
		const target = `${basePath}${url.search}${url.hash}`;
		replaceState(resolve(target as '/chat'), page.state);
	}

	function queueSearch(value: string): void {
		searchInput = value;
		if (searchTimer) clearTimeout(searchTimer);
		searchTimer = setTimeout(() => {
			searchTimer = undefined;
			syncUrl();
		}, 250);
	}

	function clearSearch(): void {
		searchInput = '';
		if (searchTimer) clearTimeout(searchTimer);
		searchTimer = undefined;
		syncUrl();
	}

	function retry(): void {
		attemptedProfiles.length = 0;
		void fetchChats(false);
	}

	function handleVisibilityChange(): void {
		if (!document.hidden) void fetchChats(true);
	}

	function teardown(): void {
		destroyed = true;
		pendingRefresh = false;
		realtimeConnected = false;
		reconcileFailed = false;
		stopPolling();
		if (realtimeTimer) clearTimeout(realtimeTimer);
		realtimeUnsub?.();
		realtimeAuthUnsub?.();
	}

	afterNavigate(({ to }) => {
		if (!to) return;
		const fromUrl = to.url.searchParams.get('q') ?? '';
		if (fromUrl !== searchInput) {
			searchInput = fromUrl;
			if (searchTimer) clearTimeout(searchTimer);
			searchTimer = undefined;
		}
	});

	onMount(() => {
		void initialise();
		document.addEventListener('visibilitychange', handleVisibilityChange);

		return () => {
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			if (searchTimer) clearTimeout(searchTimer);
			teardown();
		};
	});
</script>

<div class="flex min-h-0 flex-col overflow-hidden {className}">
	<div class="border-hairline flex-none border-b p-3">
		<InputGroup size="sm">
			<InputGroupAddon align="inline">
				<MagnifyingGlassIcon aria-hidden="true" />
			</InputGroupAddon>
			<InputGroupInput
				value={searchInput}
				oninput={(event: Event) => queueSearch((event.target as HTMLInputElement).value)}
				placeholder="Search conversations"
				aria-label="Search conversations by name or last message"
			/>
		</InputGroup>
		{#if searchInput}
			<div class="mt-1.5 flex justify-end">
				<Button variant="link" size="xs" class="body-sm h-auto p-0" onclick={clearSearch}>
					Clear search
				</Button>
			</div>
		{/if}
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto">
		{#if isLoading}
			<ul class="divide-hairline divide-y" aria-busy="true" aria-label="Loading conversations">
				{#each [0, 1, 2, 3, 4, 5] as row (row)}
					<li class="flex items-center gap-3 p-3">
						<Skeleton class="size-9 shrink-0 rounded-full" />
						<div class="min-w-0 flex-1 space-y-1.5">
							<Skeleton class="h-3.5 w-2/3" />
							<Skeleton class="h-3 w-1/2" />
							<Skeleton class="h-3 w-4/5" />
						</div>
					</li>
				{/each}
			</ul>
		{:else if errorMessage && (rawChats.length === 0 || errorStatus === 401)}
			<div class="p-3">
				<Alert status="error">
					<AlertIndicator>
						<WarningCircleIcon aria-hidden="true" />
					</AlertIndicator>
					<AlertContent>
						<AlertTitle class="body-sm-strong">Could not load conversations</AlertTitle>
						<AlertDescription class="caption">{errorMessage}</AlertDescription>
						<AlertActions>
							{#if errorStatus === 401}
								<Button size="xs">
									{#snippet asChild(props)}
										<a {...props()} href={resolve('/auth/login')}>Sign in</a>
									{/snippet}
								</Button>
							{:else}
								<Button size="xs" variant="outline" class="btn-secondary" onclick={retry}>
									Retry
								</Button>
							{/if}
						</AlertActions>
					</AlertContent>
				</Alert>
			</div>
		{:else if chats.length === 0}
			<div class="flex min-h-full items-center justify-center p-4">
				<Empty class="gap-2 px-2">
					<EmptyIcon class="text-muted-foreground bg-transparent p-0">
						<ChatsCircleIcon size={24} aria-hidden="true" />
					</EmptyIcon>
					<EmptyContent>
						<EmptyTitle class="body-sm-strong">No conversations yet</EmptyTitle>
						<EmptyDescription class="caption">
							Conversations start from a request or a provider profile.
						</EmptyDescription>
					</EmptyContent>
					<EmptyActions>
						{#if authState.user?.userType === 'customer'}
							<Button size="xs" variant="outline" class="btn-secondary">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/requests')}>Open requests</a>
								{/snippet}
							</Button>
						{:else}
							<Button size="xs" variant="outline" class="btn-secondary">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/opportunities')}>Find opportunities</a>
								{/snippet}
							</Button>
						{/if}
					</EmptyActions>
				</Empty>
			</div>
		{:else if filteredChats.length === 0}
			<div class="flex min-h-full items-center justify-center p-4">
				<Empty class="gap-2 px-2">
					<EmptyIcon class="text-muted-foreground bg-transparent p-0">
						<MagnifyingGlassIcon size={22} aria-hidden="true" />
					</EmptyIcon>
					<EmptyContent>
						<EmptyTitle class="body-sm-strong">No matches</EmptyTitle>
						<EmptyDescription class="caption">
							Nothing matches “{searchInput}”. Try a name or a message.
						</EmptyDescription>
					</EmptyContent>
					<EmptyActions>
						<Button size="xs" variant="outline" class="btn-secondary" onclick={clearSearch}>
							Clear search
						</Button>
					</EmptyActions>
				</Empty>
			</div>
		{:else}
			<ul class="divide-hairline divide-y">
				{#each filteredChats as row (row.chat.id)}
					<li>
						<a
							href={resolve(`/chat/${row.chat.id}`)}
							class="chat-row"
							data-active={activeChatId === row.chat.id ? 'true' : undefined}
							aria-current={activeChatId === row.chat.id ? 'page' : undefined}
						>
							<Avatar size="sm" class="shrink-0">
								{#if row.avatarUrl}
									<AvatarImage src={row.avatarUrl} alt="" />
								{/if}
								<AvatarFallback>{row.initials}</AvatarFallback>
							</Avatar>

							<div class="min-w-0 flex-1">
								<div class="flex items-baseline justify-between gap-2">
									<span class="body-sm-strong text-ink truncate">{row.displayName}</span>
									<span class="data-value text-muted-foreground shrink-0">
										{formatRelativeTime(row.chat.updatedAt)}
									</span>
								</div>
								{#if row.roleLine}
									<p class="caption text-muted-foreground truncate">{row.roleLine}</p>
								{/if}
								<p class="caption text-ink/80 mt-1 truncate">{row.snippet}</p>
							</div>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
