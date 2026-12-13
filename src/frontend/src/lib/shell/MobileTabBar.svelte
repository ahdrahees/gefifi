<script lang="ts">
	import { Button } from '@moduix/svelte-tailwind/button';
	import { useSidebar } from '@moduix/svelte-tailwind/sidebar';
	import { DotsThreeIcon } from 'phosphor-svelte';
	import { resolve } from '$app/paths';
	import { isNavItemActive, mobilePrimaryByRole, navByRole, type AppRole } from './navigation';

	let {
		role,
		activePath,
		preview = false
	}: { role: AppRole; activePath: string; preview?: boolean } = $props();

	const sidebar = useSidebar();
	const items = $derived(mobilePrimaryByRole[role]);
	const secondaryActive = $derived.by(() => {
		const primaryHrefs = new Set(items.map((item) => item.href));
		return navByRole[role]
			.flatMap((group) => group.items)
			.some((item) => !primaryHrefs.has(item.href) && isNavItemActive(item.href, activePath));
	});

	function handleNavigate(event: MouseEvent): void {
		if (preview) event.preventDefault();
	}
</script>

<nav
	class="border-hairline bg-surface fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
	aria-label="Primary navigation"
	data-slot="mobile-tab-bar"
>
	<div class="mx-auto flex h-14 max-w-lg items-stretch gap-1 px-2">
		{#each items as item (item.href)}
			{@const active = isNavItemActive(item.href, activePath)}
			<Button variant="ghost" class="mobile-tab" data-active={active ? 'true' : undefined}>
				{#snippet asChild(props)}
					<a
						{...props()}
						href={resolve(item.href as '/home')}
						aria-current={active ? 'page' : undefined}
						onclick={handleNavigate}
					>
						<item.icon weight={active ? 'fill' : 'regular'} size={20} aria-hidden="true" />
						<span>{item.shortLabel ?? item.label}</span>
					</a>
				{/snippet}
			</Button>
		{/each}

		<Button
			variant="ghost"
			class="mobile-tab"
			data-active={sidebar.openMobile || secondaryActive ? 'true' : undefined}
			aria-label="More navigation and account"
			aria-haspopup="dialog"
			aria-expanded={sidebar.openMobile}
			onclick={() => sidebar.setOpenMobile(true)}
		>
			<DotsThreeIcon size={20} aria-hidden="true" />
			<span>More</span>
		</Button>
	</div>
</nav>
