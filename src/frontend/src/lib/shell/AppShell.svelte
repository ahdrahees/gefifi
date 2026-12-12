<script lang="ts">
	import type { Snippet } from 'svelte';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { Sidebar, SidebarInset } from '@moduix/svelte-tailwind/sidebar';
	import type { AuthUser } from '$lib/types';
	import AppSidebar from './AppSidebar.svelte';
	import AppTopbar from './AppTopbar.svelte';
	import MobileTabBar from './MobileTabBar.svelte';
	import type { AppRole } from './navigation';
	import type { Breadcrumb } from './types';

	let {
		role = 'customer',
		user = null,
		title,
		breadcrumbs = [],
		activePath = '/home',
		preview = false,
		actions,
		children
	}: {
		role?: AppRole;
		user?: AuthUser | null;
		title: string;
		breadcrumbs?: Breadcrumb[];
		activePath?: string;
		preview?: boolean;
		actions?: Snippet;
		children: Snippet;
	} = $props();

	let mainElement: HTMLElement | undefined;
	const scrollPositions = new Map<string, number>();
	const keyFor = (url: URL) => `${url.pathname}${url.search}`;

	// SvelteKit restores window scroll, but this shell scrolls <main>.
	beforeNavigate(({ from }) => {
		if (!from || !mainElement) return;
		scrollPositions.set(keyFor(from.url), mainElement.scrollTop);
	});

	afterNavigate(({ to, type }) => {
		if (!mainElement || !to) return;
		if (type !== 'popstate') {
			mainElement.scrollTop = 0;
			return;
		}
		const saved = scrollPositions.get(keyFor(to.url)) ?? 0;
		requestAnimationFrame(() => {
			mainElement?.scrollTo({ top: saved });
		});
	});
</script>

<Sidebar
	mobileBreakpoint="1023px"
	defaultSize={['15rem']}
	minSize="4rem"
	maxSize="15rem"
	collapsedSize="4rem"
	class="shell-frame bg-canvas border-0"
>
	<AppSidebar {role} {user} {activePath} {preview} />
	<SidebarInset class="bg-canvas flex h-dvh min-h-0 flex-col">
		<AppTopbar {title} {breadcrumbs} {actions} {preview} />
		<main
			bind:this={mainElement}
			class="mx-auto min-h-0 w-full max-w-[100rem] flex-1 overflow-y-auto px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pt-8 lg:pb-10"
		>
			{@render children()}
		</main>
		<MobileTabBar {role} {activePath} {preview} />
	</SidebarInset>
</Sidebar>
