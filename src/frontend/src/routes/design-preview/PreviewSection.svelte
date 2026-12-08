<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Heading } from '@moduix/svelte-tailwind/heading';
	import { Text } from '@moduix/svelte-tailwind/text';

	let {
		id,
		label,
		title,
		description,
		children
	}: {
		id: string;
		label: string;
		title: string;
		description?: string;
		children: Snippet;
	} = $props();
</script>

<section
	{id}
	class="border-hairline scroll-mt-20 border-t pt-8 first:border-t-0 first:pt-0"
	aria-labelledby={`${id}-title`}
>
	<p class="eyebrow-mono">{label}</p>
	<Heading as="h2" class="display-sm mt-1" id={`${id}-title`}>
		{title}
	</Heading>
	{#if description}
		<Text tone="muted" class="body-sm mt-1 max-w-3xl">{description}</Text>
	{/if}
	<div class="mt-5">
		{@render children()}
	</div>
</section>
