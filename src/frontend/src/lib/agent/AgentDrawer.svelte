<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Badge } from '@moduix/svelte-tailwind/badge';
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
	import {
		ClockCounterClockwiseIcon,
		PlusIcon,
		ShieldCheckIcon,
		SparkleIcon,
		XIcon
	} from 'phosphor-svelte';
	import AgentConversation from '$lib/agent/AgentConversation.svelte';
	import { agentUi, closeAgent } from '$lib/agent/agentUi.svelte';
	import { describeAgentContext, hasDisplayableAgentContext } from '$lib/agent/types';
	import { fetchAllSessions } from '$lib/services/agentChat';
	import { agentLoaders } from '$lib/states/agent.svelte';
	import { authState } from '$lib/states/auth.svelte';
	import { inlineAgentState } from '$lib/states/inlineAgent.svelte';

	let requested = false;

	// Warm the session list the first time the drawer opens so history is ready.
	$effect(() => {
		const isOpen = agentUi.open;
		const userId = authState.user?.id;

		if (!isOpen || !userId || requested) return;
		if (agentLoaders.isSessionsListLoadedAlready || agentLoaders.loadingSessionsList) return;

		requested = true;
		agentLoaders.loadingSessionsList = true;
		void fetchAllSessions(userId)
			.catch((cause) => {
				console.error('[AgentDrawer] Failed to load sessions:', cause);
			})
			.finally(() => {
				agentLoaders.loadingSessionsList = false;
			});
	});

	function handleNewChat() {
		inlineAgentState.sessionId = null;
		agentUi.prefill = '';
	}

	function handleHistory() {
		closeAgent();
		void goto(resolve('/agent'));
	}
</script>

<Drawer bind:open={agentUi.open} swipeDirection="end">
	<DrawerBackdrop />
	<DrawerPositioner>
		<DrawerContent size="lg" class="w-[28rem] max-w-[calc(100vw-2rem)] p-0!" style="padding: 0">
			<header class="border-hairline flex items-start gap-3 border-b px-4 py-3">
				<div
					class="border-hairline text-brand grid size-8 shrink-0 place-items-center rounded-md border"
				>
					<SparkleIcon size={16} weight="fill" aria-hidden="true" />
				</div>
				<div class="min-w-0 flex-1">
					<DrawerTitle class="display-sm">Ask Gefifi</DrawerTitle>
					{#if hasDisplayableAgentContext(agentUi.context)}
						<div class="mt-1">
							<Badge variant="outline" size="sm" class="max-w-full">
								<span class="block min-w-0 truncate">{describeAgentContext(agentUi.context)}</span>
							</Badge>
						</div>
					{/if}
					<DrawerDescription class="sr-only">Your AI workspace assistant</DrawerDescription>
				</div>
				<div class="flex shrink-0 items-center gap-1">
					<Button variant="ghost" size="icon-sm" aria-label="New chat" onclick={handleNewChat}>
						<PlusIcon aria-hidden="true" />
					</Button>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Open agent history"
						onclick={handleHistory}
					>
						<ClockCounterClockwiseIcon aria-hidden="true" />
					</Button>
					<DrawerCloseTrigger>
						{#snippet asChild(props)}
							<Button {...props()} variant="ghost" size="icon-sm" aria-label="Close Ask Gefifi">
								<XIcon aria-hidden="true" />
							</Button>
						{/snippet}
					</DrawerCloseTrigger>
				</div>
			</header>

			<div class="flex min-h-0 flex-1 flex-col">
				<AgentConversation mode="drawer" context={agentUi.context} onstarted={() => {}} />
			</div>

			<footer
				class="border-hairline text-muted-foreground flex items-center gap-2 border-t px-4 pt-2 pb-[calc(0.5rem_+_env(safe-area-inset-bottom,0px))]"
			>
				<ShieldCheckIcon size={14} aria-hidden="true" />
				<span class="caption">Drafts only — you approve every action.</span>
			</footer>
		</DrawerContent>
	</DrawerPositioner>
</Drawer>
