<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Drawer,
		DrawerBackdrop,
		DrawerCloseTrigger,
		DrawerContent,
		DrawerDescription,
		DrawerPositioner,
		DrawerTitle
	} from '@moduix/svelte-tailwind/drawer';
	import { ClockCounterClockwiseIcon, PlusIcon, XIcon } from 'phosphor-svelte';
	import AgentConversation from '$lib/agent/AgentConversation.svelte';
	import AgentSessionList from '$lib/agent/AgentSessionList.svelte';
	import { agentUi } from '$lib/agent/agentUi.svelte';
	import { fetchAllSessions } from '$lib/services/agentChat';
	import { agentLoaders } from '$lib/states/agent.svelte';
	import { authState } from '$lib/states/auth.svelte';
	import { inlineAgentState } from '$lib/states/inlineAgent.svelte';

	let { sessionId = null }: { sessionId?: string | null } = $props();

	let historyOpen = $state(false);

	const activeSessionId = $derived(sessionId ?? inlineAgentState.sessionId);

	// The drawer and the history page share one selected session.
	$effect(() => {
		if (sessionId) inlineAgentState.sessionId = sessionId;
	});

	onMount(() => {
		const userId = authState.user?.id;
		if (!userId || agentLoaders.isSessionsListLoadedAlready || agentLoaders.loadingSessionsList) {
			return;
		}

		agentLoaders.loadingSessionsList = true;
		void fetchAllSessions(userId)
			.catch((cause) => {
				console.error('[AgentWorkspace] Failed to load sessions:', cause);
			})
			.finally(() => {
				agentLoaders.loadingSessionsList = false;
			});
	});

	function startNewChat() {
		inlineAgentState.sessionId = null;
		agentUi.prefill = '';
		if (sessionId) void goto(resolve('/agent'));
	}

	function openSession(id: string) {
		historyOpen = false;
		void goto(resolve(`/agent/${id}`));
	}
</script>

<div
	class="border-hairline bg-surface shadow-level-1 flex h-[calc(100dvh-8rem)] min-h-[32rem] overflow-hidden rounded-lg border"
>
	<aside class="border-hairline hidden w-[260px] shrink-0 flex-col border-r lg:flex">
		<header class="border-hairline flex items-center justify-between gap-2 border-b px-3 py-3">
			<p class="eyebrow-mono">Sessions</p>
			<Button variant="ghost" size="sm" onclick={startNewChat}>
				<PlusIcon aria-hidden="true" />
				New chat
			</Button>
		</header>
		<div class="min-h-0 flex-1 overflow-y-auto">
			<AgentSessionList currentSessionId={activeSessionId} onselect={openSession} />
		</div>
	</aside>

	<div class="flex min-w-0 flex-1 flex-col">
		<header class="border-hairline flex items-center gap-3 border-b px-4 py-3">
			<div class="min-w-0 flex-1">
				<h2 class="display-sm">Ask Gefifi</h2>
				<p class="caption text-muted-foreground">Drafts only — you approve every action.</p>
			</div>
			<div class="flex shrink-0 items-center gap-2">
				<Button
					variant="outline"
					class="btn-secondary lg:hidden"
					size="icon-sm"
					aria-label="Open session history"
					onclick={() => (historyOpen = true)}
				>
					<ClockCounterClockwiseIcon aria-hidden="true" />
				</Button>
				<Button
					variant="outline"
					class="btn-secondary lg:hidden"
					size="sm"
					aria-label="New chat"
					onclick={startNewChat}
				>
					<PlusIcon aria-hidden="true" />
					<span class="hidden sm:inline">New chat</span>
				</Button>
			</div>
		</header>

		<div class="flex min-h-0 flex-1 flex-col">
			<AgentConversation
				mode="page"
				{sessionId}
				context={agentUi.context}
				onstarted={(id) => void goto(resolve(`/agent/${id}`))}
			/>
		</div>
	</div>
</div>

<Drawer bind:open={historyOpen} swipeDirection="start">
	<DrawerBackdrop />
	<DrawerPositioner>
		<DrawerContent size="sm" class="max-w-[100vw] p-0!" style="padding: 0">
			<header class="border-hairline flex items-center gap-2 border-b px-3 py-3">
				<DrawerTitle class="display-sm min-w-0 flex-1">Sessions</DrawerTitle>
				<DrawerCloseTrigger>
					{#snippet asChild(props)}
						<Button {...props()} variant="ghost" size="icon-sm" aria-label="Close session history">
							<XIcon aria-hidden="true" />
						</Button>
					{/snippet}
				</DrawerCloseTrigger>
			</header>
			<DrawerDescription class="sr-only">Your past Ask Gefifi sessions</DrawerDescription>
			<div class="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom,0px)]">
				<AgentSessionList currentSessionId={activeSessionId} onselect={openSession} />
			</div>
		</DrawerContent>
	</DrawerPositioner>
</Drawer>
