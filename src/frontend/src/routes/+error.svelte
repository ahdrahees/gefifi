<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import { WarningCircleIcon } from 'phosphor-svelte';

	const title = $derived(page.status === 404 ? 'Page not found' : 'Something went wrong');
	const description = $derived(
		page.status === 404
			? 'This link may be old, or the page may have moved. Return to your workspace to keep going.'
			: 'The workspace hit an unexpected error. Try again, or return home and pick up where you left off.'
	);
</script>

<svelte:head>
	<title>{title} · Gefifi</title>
</svelte:head>

<div class="bg-canvas grid min-h-dvh place-items-center px-6 py-16">
	<Empty class="w-full max-w-xl">
		<EmptyIcon>
			<WarningCircleIcon size={28} aria-hidden="true" />
		</EmptyIcon>
		<EmptyContent>
			<p class="eyebrow-mono">Error {page.status}</p>
			<EmptyTitle class="display-sm">{title}</EmptyTitle>
			<EmptyDescription class="body-sm">{description}</EmptyDescription>
		</EmptyContent>
		<EmptyActions>
			<Button>
				{#snippet asChild(props)}
					<a {...props()} href="/home">Back to workspace</a>
				{/snippet}
			</Button>
			<Button variant="outline" class="btn-secondary" onclick={() => history.back()}>
				Go back
			</Button>
		</EmptyActions>
	</Empty>
</div>
