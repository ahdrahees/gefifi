<script lang="ts">
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import { ChatsCircleIcon, SparkleIcon } from 'phosphor-svelte';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import ChatListPane from '$lib/components/chat/ChatListPane.svelte';
</script>

<svelte:head>
	<title>Chats · Gefifi</title>
</svelte:head>

<div
	class="flex h-[calc(100dvh-11rem)] min-h-0 flex-col gap-4 lg:h-[calc(100dvh-8rem)] lg:min-h-[32rem]"
>
	<header class="flex flex-none flex-wrap items-end justify-between gap-3">
		<div class="min-w-0">
			<p class="eyebrow-mono">Messages</p>
			<h1 class="display-md text-ink mt-1">Chats</h1>
			<p class="body-sm text-muted-foreground mt-1">
				Text, photos, and voice notes with the people on your projects.
			</p>
		</div>

		<Button variant="outline" class="btn-secondary" onclick={() => openAgent({ surface: 'chat' })}>
			<SparkleIcon aria-hidden="true" />
			Ask Gefifi
		</Button>
	</header>

	<div
		class="border-hairline bg-surface grid min-h-0 flex-1 overflow-hidden rounded-lg border lg:grid-cols-[20rem_minmax(0,1fr)]"
	>
		<ChatListPane class="lg:border-hairline min-h-0 lg:border-e" />

		<div class="hidden min-h-0 items-center justify-center p-8 lg:flex">
			<Empty class="gap-2 px-6 py-10">
				<EmptyIcon class="text-muted-foreground bg-transparent p-0">
					<ChatsCircleIcon size={24} aria-hidden="true" />
				</EmptyIcon>
				<EmptyContent>
					<EmptyTitle class="display-sm">Select a conversation</EmptyTitle>
					<EmptyDescription class="body-sm">
						Choose a conversation on the left to read the thread and reply. If the list is empty,
						start from a request or a provider profile.
					</EmptyDescription>
				</EmptyContent>
			</Empty>
		</div>
	</div>
</div>
