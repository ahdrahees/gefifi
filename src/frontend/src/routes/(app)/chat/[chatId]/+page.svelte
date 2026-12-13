<script lang="ts">
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import ChatListPane from '$lib/components/chat/ChatListPane.svelte';
	import ChatThread from '$lib/components/chat/ChatThread.svelte';

	const chatId = $derived(page.params.chatId ?? '');
	const isDesktop = new MediaQuery('(min-width: 1024px)');
</script>

<svelte:head>
	<title>Chat · Gefifi</title>
</svelte:head>

<div class="flex h-full min-h-0 w-full min-w-0 lg:h-[calc(100dvh-8rem)] lg:min-h-[32rem]">
	<div
		class="border-hairline bg-surface grid min-h-0 w-full min-w-0 flex-1 overflow-hidden border max-lg:rounded-none max-lg:border-0 lg:grid-cols-[20rem_minmax(0,1fr)] lg:rounded-lg"
	>
		{#if isDesktop.current}
			<div class="flex min-h-0 min-w-0">
				<ChatListPane activeChatId={chatId} class="w-full" />
			</div>
		{/if}

		<div class="min-h-0 min-w-0 overflow-hidden">
			{#if chatId}
				{#key chatId}
					<ChatThread {chatId} />
				{/key}
			{/if}
		</div>
	</div>
</div>
