<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Alert,
		AlertActions,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import { ArrowRightIcon, SparkleIcon, WarningCircleIcon, XIcon } from 'phosphor-svelte';
	import AgentComposer from '$lib/agent/AgentComposer.svelte';
	import AgentSessionList from '$lib/agent/AgentSessionList.svelte';
	import AgentThread from '$lib/agent/AgentThread.svelte';
	import { ApiError } from '$lib/api';
	import { agentUi, closeAgent } from '$lib/agent/agentUi.svelte';
	import type { AgentContext } from '$lib/agent/types';
	import { fetchSession, newInlineChat, sendChat } from '$lib/services/agentChat';
	import { agentLoaders, artifactsState, sessionEventsState } from '$lib/states/agent.svelte';
	import { authState } from '$lib/states/auth.svelte';
	import { inlineAgentState } from '$lib/states/inlineAgent.svelte';
	import type { AgentEvent, ArtifactPart } from '$lib/types/agent-api';
	import { isValidSessionId } from '$lib/utils/agentUtils';

	let {
		sessionId = null,
		context,
		mode = 'drawer',
		onstarted
	}: {
		sessionId?: string | null;
		context?: AgentContext;
		mode?: 'drawer' | 'page';
		onstarted?: (sessionId: string) => void;
	} = $props();

	type RoleKey = 'customer' | 'expert' | 'supplier';

	const roleContent: Record<RoleKey, { title: string; subtitle: string; suggestions: string[] }> = {
		customer: {
			title: 'What are we building?',
			subtitle:
				'Ask for help with requests, quotes, contracts, or anything else in your workspace.',
			suggestions: [
				'Find a plumber in Mumbai',
				'Quote 50 bags of cement',
				'Status of my requests',
				'Draft a waterproofing request'
			]
		},
		expert: {
			title: 'Find your next job.',
			subtitle: 'Find work requests, prepare quotes, and keep your expert profile sharp.',
			suggestions: [
				'Find work I can quote',
				'Waterproofing work nearby',
				'Draft a quote',
				'Review my expert profile'
			]
		},
		supplier: {
			title: 'Find material opportunities.',
			subtitle: 'Find material requests, express interest, and manage supply conversations.',
			suggestions: [
				'Find material opportunities',
				'Cement requests nearby',
				'Draft an interest note',
				'Review my supplier profile'
			]
		}
	};

	const activeSessionId = $derived(sessionId ?? inlineAgentState.sessionId);
	const events = $derived<AgentEvent[]>(
		activeSessionId ? (sessionEventsState[activeSessionId] ?? []) : []
	);
	const artifacts = $derived<Record<string, ArtifactPart>>(
		activeSessionId ? (artifactsState[activeSessionId] ?? {}) : {}
	);
	const isGenerating = $derived(
		activeSessionId ? (agentLoaders.generating[activeSessionId] ?? false) : false
	);
	const role = $derived<RoleKey>(authState.user?.userType ?? 'customer');
	const content = $derived(roleContent[role]);
	const turnContext = $derived(context ?? agentUi.context);

	let loadingId = $state<string | null>(null);
	let lastFetchedId: string | null = null;
	let loadToken = 0;
	let sending = $state(false);
	let error = $state<{ sessionId: string | null; message: string } | null>(null);
	let loadError = $state<{ sessionId: string; message: string } | null>(null);
	let loadErrorRetryable = $state(false);
	let scrollEl = $state<HTMLDivElement | undefined>(undefined);

	const isLoading = $derived(loadingId !== null && loadingId === activeSessionId);
	const isBusy = $derived(sending || isGenerating);
	// Errors belong to the conversation they were raised in, so switching
	// sessions hides them without another state reset.
	const visibleError = $derived(
		error && error.sessionId === activeSessionId ? error.message : null
	);
	const visibleLoadError = $derived(
		loadError && loadError.sessionId === activeSessionId ? loadError.message : null
	);


	function describeLoadError(cause: unknown): { message: string; retryable: boolean } {
		if (cause instanceof ApiError && cause.status === 404) {
			return {
				message:
					'This session no longer exists. It may have been deleted. Start a new chat or open your history.',
				retryable: false
			};
		}
		return {
			message: 'This conversation could not be loaded. Check your connection and try again.',
			retryable: true
		};
	}

	// Load the transcript once per session; never duplicate an in-flight request.
	$effect(() => {
		const id = activeSessionId;
		const userId = authState.user?.id;

		if (!id || !userId) return;
		if (!isValidSessionId(id)) {
			loadErrorRetryable = false;
			loadError = {
				sessionId: id,
				message:
					'This session link is not valid. Start a new chat or open your history to pick a conversation.'
			};
			return;
		}
		if (sessionEventsState[id]) {
			// A send may have reconciled the transcript after an earlier GET
			// failed. The transcript now exists, so clear the blocking error.
			if (loadError?.sessionId === id) loadError = null;
			loadErrorRetryable = false;
			return;
		}
		if (lastFetchedId === id) return;

		let cancelled = false;
		const token = ++loadToken;
		lastFetchedId = id;
		loadingId = id;
		loadError = null;

		void fetchSession(userId, id)
			.catch((cause) => {
				if (cancelled || token !== loadToken) return;
				lastFetchedId = null;
				const described = describeLoadError(cause);
				loadErrorRetryable = described.retryable;
				loadError = { sessionId: id, message: described.message };
				console.error('[AgentConversation] Failed to fetch session:', cause);
			})
			.finally(() => {
				if (token === loadToken && loadingId === id) loadingId = null;
			});

		return () => {
			cancelled = true;
		};
	});

	async function handleSend(detail: { message: string; files: File[] }) {
		const userId = authState.user?.id;
		const message = detail.message.trim();
		if (!userId) return;
		if (!message && detail.files.length === 0) return;

		sending = true;
		error = null;
		try {
			if (activeSessionId) {
				await sendChat(activeSessionId, userId, message, detail.files, turnContext);
			} else {
				const createdId = await newInlineChat(userId, message, detail.files, turnContext);
				onstarted?.(createdId);
			}
		} catch (cause) {
			error = {
				sessionId: activeSessionId,
				message: cause instanceof Error && cause.message ? cause.message : 'Please try again.'
			};
			toast.error('Gefifi could not respond', { description: message });
			throw cause;
		} finally {
			sending = false;
		}
	}

	function useSuggestion(prompt: string) {
		agentUi.prefill = prompt;
	}

	function openHistory() {
		closeAgent();
		inlineAgentState.sessionId = null;
		void goto(resolve('/agent'));
	}

	async function retrySessionLoad() {
		const id = activeSessionId;
		const userId = authState.user?.id;
		if (!id || !userId || !isValidSessionId(id)) return;
		loadError = null;
		loadErrorRetryable = false;
		const token = ++loadToken;
		lastFetchedId = id;
		loadingId = id;
		try {
			await fetchSession(userId, id);
		} catch (cause) {
			if (token !== loadToken) return;
			// This failed attempt must stay retryable even if the user moved to
			// another session. Only the visible error is scoped to the session
			// currently on screen.
			if (lastFetchedId === id) lastFetchedId = null;
			const described = describeLoadError(cause);
			if (id === activeSessionId) {
				loadErrorRetryable = described.retryable;
				loadError = { sessionId: id, message: described.message };
			}
		} finally {
			if (token === loadToken && loadingId === id) loadingId = null;
		}
	}

	function openSession(id: string) {
		// Recent sessions in the drawer replace the welcome in place; the
		// "Open history" action is the path to the full two-pane page.
		inlineAgentState.sessionId = id;
	}

	// Keep the newest reply in view, without animating for reduced-motion users.
	$effect(() => {
		const element = scrollEl;
		const count = events.length;
		const generating = isGenerating;

		if (!element) return;
		if (count === 0 && !generating) return;

		const reduceMotion =
			typeof window !== 'undefined' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		const timer = setTimeout(() => {
			element.scrollTo({
				top: element.scrollHeight,
				behavior: reduceMotion ? 'auto' : 'smooth'
			});
		}, 60);

		return () => clearTimeout(timer);
	});
</script>

<div class="flex h-full min-h-0 flex-col">
	<div bind:this={scrollEl} class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
		{#if events.length > 0 || isGenerating}
			<AgentThread {events} {artifacts} {isGenerating} />
		{:else if isLoading}
			<div class="grid gap-4 p-4" aria-busy="true" aria-label="Loading conversation">
				{#each [0, 1, 2] as row (row)}
					<div class="grid gap-2">
						<Skeleton class="h-3 w-24" />
						<Skeleton class="h-16 w-full" />
					</div>
				{/each}
			</div>
		{:else}
			<div class="flex min-h-full flex-col items-center justify-center px-4 py-8 text-center">
				<div class="w-full max-w-md">
					<div
						class="border-hairline text-brand mx-auto grid size-10 place-items-center rounded-md border"
					>
						<SparkleIcon size={18} weight="fill" aria-hidden="true" />
					</div>
					<h2 class="display-sm mt-3">{content.title}</h2>
					<p class="body-sm text-muted-foreground mt-1">{content.subtitle}</p>

					<div class="mt-5 grid grid-cols-2 gap-2">
						{#each content.suggestions as suggestion (suggestion)}
							<Button
								variant="outline"
								size="sm"
								class="h-auto justify-start py-2 text-left whitespace-normal"
								disabled={sending}
								onclick={() => useSuggestion(suggestion)}
							>
								{suggestion}
							</Button>
						{/each}
					</div>

					{#if mode === 'drawer'}
						<div class="border-hairline mt-6 border-t pt-3 text-left">
							<p class="caption text-muted-foreground mb-1">Recent sessions</p>
							<AgentSessionList
								compact
								limit={4}
								currentSessionId={activeSessionId}
								onselect={openSession}
							/>
							<Button variant="link" size="sm" class="mt-1 px-0" onclick={openHistory}>
								Open history
								<ArrowRightIcon aria-hidden="true" />
							</Button>
						</div>
					{/if}
				</div>
			</div>
		{/if}
	</div>

	{#if visibleLoadError}
		<div class="border-hairline border-t px-3 py-2">
			<Alert status="error">
				<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
				<AlertContent>
					<AlertTitle>Session unavailable</AlertTitle>
					<AlertDescription>{visibleLoadError}</AlertDescription>
				</AlertContent>
				<AlertActions class="mt-0 shrink-0">
					{#if loadErrorRetryable}
						<Button variant="outline" size="sm" class="btn-secondary" onclick={retrySessionLoad}>
							Retry
						</Button>
					{/if}
					<Button variant="outline" size="sm" class="btn-secondary" onclick={openHistory}>
						Back to Ask Gefifi
					</Button>
				</AlertActions>
			</Alert>
		</div>
	{/if}

	{#if visibleError}
		<div class="border-hairline border-t px-3 py-2">
			<Alert status="error">
				<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
				<AlertContent>
					<AlertTitle>Gefifi could not respond</AlertTitle>
					<AlertDescription>{visibleError}</AlertDescription>
				</AlertContent>
				<AlertActions class="mt-0 shrink-0">
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Dismiss error"
						onclick={() => (error = null)}
					>
						<XIcon aria-hidden="true" />
					</Button>
				</AlertActions>
			</Alert>
		</div>
	{/if}

	<div class="border-hairline border-t px-3 py-3">
		<AgentComposer
			disabled={isBusy || Boolean(visibleLoadError)}
			placeholder={activeSessionId ? 'Reply to Gefifi…' : 'Ask Gefifi…'}
			context={turnContext}
			dictationScope={activeSessionId ?? 'new-inline-chat'}
			onsubmit={handleSend}
		/>
	</div>
</div>
