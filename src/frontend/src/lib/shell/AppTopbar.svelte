<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import {
		Breadcrumbs,
		BreadcrumbsItem,
		BreadcrumbsLink,
		BreadcrumbsList,
		BreadcrumbsPage,
		BreadcrumbsSeparator
	} from '@moduix/svelte-tailwind/breadcrumbs';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Kbd } from '@moduix/svelte-tailwind/kbd';
	import { MagnifyingGlassIcon, SparkleIcon } from 'phosphor-svelte';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import ThemeSwitcher from '$lib/theme/ThemeSwitcher.svelte';
	import { openCommandPalette, shellUi } from './command.svelte';
	import SidebarToggle from './SidebarToggle.svelte';
	import type { Breadcrumb } from './types';

	let {
		title,
		breadcrumbs = [],
		actions,
		preview = false
	}: {
		title: string;
		breadcrumbs?: Breadcrumb[];
		actions?: Snippet;
		preview?: boolean;
	} = $props();

	let isMac = $state(true);
	const shortcutLabel = $derived(isMac ? '⌘K' : 'Ctrl K');

	onMount(() => {
		isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
	});
</script>

<header
	class="border-hairline bg-canvas sticky top-0 z-30 flex h-14 flex-none items-center gap-2 border-b px-3 sm:px-4 lg:px-6"
	data-slot="app-topbar"
>
	<SidebarToggle />

	<div class="min-w-0 flex-1">
		{#if breadcrumbs.length > 0}
			<Breadcrumbs class="hidden min-w-0 sm:block">
				<BreadcrumbsList>
					{#each breadcrumbs as crumb, index (crumb.label)}
						<BreadcrumbsItem>
							{#if index === breadcrumbs.length - 1}
								<BreadcrumbsPage>{crumb.label}</BreadcrumbsPage>
							{:else if crumb.href}
								<BreadcrumbsLink href={crumb.href}>{crumb.label}</BreadcrumbsLink>
							{:else}
								<span class="block max-w-full min-w-0 truncate px-1">{crumb.label}</span>
							{/if}
						</BreadcrumbsItem>
						{#if index < breadcrumbs.length - 1}
							<BreadcrumbsSeparator />
						{/if}
					{/each}
				</BreadcrumbsList>
			</Breadcrumbs>
			<h1 class="body-sm-strong text-ink truncate sm:hidden">
				{title}
			</h1>
		{:else}
			<h1 class="body-sm-strong text-ink truncate">{title}</h1>
		{/if}
	</div>

	<div class="flex flex-none items-center gap-1">
		{#if !preview}
			<Button
				variant="outline"
				size="sm"
				class="text-muted-foreground hidden sm:inline-flex"
				aria-label="Command menu"
				aria-haspopup="dialog"
				aria-expanded={shellUi.commandOpen}
				onclick={openCommandPalette}
			>
				<MagnifyingGlassIcon aria-hidden="true" />
				<span class="body-sm">Search or ask</span>
				<Kbd class="h-5 min-h-5 px-1" aria-hidden="true">{shortcutLabel}</Kbd>
			</Button>

			<Button
				variant="outline"
				size="icon-sm"
				class="sm:hidden"
				aria-label="Command menu"
				aria-haspopup="dialog"
				aria-expanded={shellUi.commandOpen}
				onclick={openCommandPalette}
			>
				<MagnifyingGlassIcon aria-hidden="true" />
			</Button>

			<Button
				variant="ghost"
				size="sm"
				class="px-2 sm:px-3"
				aria-label="Ask Gefifi"
				onclick={() => openAgent()}
			>
				<SparkleIcon aria-hidden="true" />
				<span class="hidden sm:inline">Ask Gefifi</span>
			</Button>
		{/if}

		{@render actions?.()}
		<ThemeSwitcher />
	</div>
</header>
