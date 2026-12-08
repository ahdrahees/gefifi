<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { ChatCircleTextIcon, SparkleIcon } from 'phosphor-svelte';
	import { fetchAllSessions } from '$lib/services/agentChat';
	import { agentLoaders, agentSessionState } from '$lib/states/agent.svelte';
	import { authState } from '$lib/states/auth.svelte';
	import { formatRelativeTime } from '$lib/format';
	import type { AgentSession } from '$lib/types/agent-api';

	let {
		currentSessionId = null,
		onselect,
		limit = 20,
		compact = false
	}: {
		currentSessionId?: string | null;
		onselect?: (sessionId: string) => void;
		limit?: number;
		compact?: boolean;
	} = $props();

	let loading = $state(false);
	let requested = false;

	const isLoading = $derived(loading || agentLoaders.loadingSessionsList);

	// Newest first — FastHistory iterates back to front.
	const sessions = $derived.by(() => {
		const list: AgentSession[] = [];
		for (const session of agentSessionState) {
			list.push(session);
			if (list.length >= limit) break;
		}
		return list;
	});

	$effect(() => {
		const userId = authState.user?.id;
		if (!userId || requested) return;
		if (agentLoaders.isSessionsListLoadedAlready || agentLoaders.loadingSessionsList) return;

		requested = true;
		void loadSessions(userId);
	});

	async function loadSessions(userId: string) {
		loading = true;
		agentLoaders.loadingSessionsList = true;
		try {
			await fetchAllSessions(userId);
		} catch (error) {
			console.error('[AgentSessionList] Failed to load sessions:', error);
		} finally {
			loading = false;
			agentLoaders.loadingSessionsList = false;
		}
	}

	function sessionTitle(session: AgentSession): string {
		const state = session.state as { sessionMetadata?: { title?: string } } | undefined;
		return state?.sessionMetadata?.title?.trim() || 'Untitled session';
	}

	function sessionTime(session: AgentSession): string {
		const relative = formatRelativeTime(session.lastUpdateTime);
		return relative === '—' ? 'No activity yet' : relative;
	}

	function selectSession(sessionId: string) {
		if (onselect) {
			onselect(sessionId);
			return;
		}
		void goto(resolve(`/agent/${sessionId}`));
	}
</script>

{#if isLoading && sessions.length === 0}
	<div class="grid gap-3 p-3" aria-busy="true" aria-label="Loading sessions">
		{#each [0, 1, 2] as row (row)}
			<div class="flex items-start gap-3">
				<Skeleton class="size-4 shrink-0 rounded-sm" />
				<div class="grid min-w-0 flex-1 gap-2">
					<Skeleton class="h-3 w-2/3" />
					<Skeleton class="h-2.5 w-1/3" />
				</div>
			</div>
		{/each}
	</div>
{:else if sessions.length === 0}
	<div class="flex flex-col items-center gap-2 px-3 py-8 text-center">
		<SparkleIcon class="text-muted-foreground" size={18} aria-hidden="true" />
		<p class="caption text-muted-foreground">No sessions yet. Start with a sentence.</p>
	</div>
{:else}
	<ul role="list" class="divide-hairline divide-y">
		{#each sessions as session (session.id)}
			{@const active = session.id === currentSessionId}
			<li>
				<Button
					variant="ghost"
					class="chat-row"
					style={compact ? 'padding-block: 8px;' : undefined}
					data-active={active ? 'true' : undefined}
					aria-current={active ? 'true' : undefined}
					onclick={() => selectSession(session.id)}
				>
					<ChatCircleTextIcon
						class="text-muted-foreground mt-0.5 shrink-0"
						size={16}
						aria-hidden="true"
					/>
					<span class="min-w-0 flex-1">
						<span class="body-sm-strong text-ink block truncate">{sessionTitle(session)}</span>
						{#if !compact}
							<span class="caption text-muted-foreground block truncate">
								{sessionTime(session)}
							</span>
						{/if}
					</span>
					{#if active}
						<Badge variant="outline" size="sm" class="shrink-0">Current</Badge>
					{/if}
				</Button>
			</li>
		{/each}
	</ul>
{/if}
