<script lang="ts">
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { afterNavigate, beforeNavigate, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { Sidebar, SidebarInset } from '@moduix/svelte-tailwind/sidebar';
	import type { AuthUser } from '$lib/types';
	import AppSidebar from './AppSidebar.svelte';
	import AppTopbar from './AppTopbar.svelte';
	import MobileTabBar from './MobileTabBar.svelte';
	import type { AppRole } from './navigation';
	import type { Breadcrumb } from './types';
	import { randomId } from '$lib/utils/random-id';

	let {
		role = 'customer',
		user = null,
		title,
		breadcrumbs = [],
		activePath = '/home',
		preview = false,
		immersive = false,
		actions,
		children
	}: {
		role?: AppRole;
		user?: AuthUser | null;
		title: string;
		breadcrumbs?: Breadcrumb[];
		activePath?: string;
		preview?: boolean;
		immersive?: boolean;
		actions?: Snippet;
		children: Snippet;
	} = $props();

	let mainElement: HTMLElement | undefined;
	let currentHistoryKey = '';
	let restoreFrame = 0;
	let restoreTimer: ReturnType<typeof setTimeout> | undefined;
	let restoreToken = 0;
	const SCROLL_PREFIX = 'gefifi:main-scroll:';

	function historyKey(): string {
		// SvelteKit replaceState() rebuilds the raw history state, so store the
		// key in page state where shallow updates preserve it.
		const state = page.state as Record<string, unknown>;
		let key = typeof state.__gefifiScrollKey === 'string' ? state.__gefifiScrollKey : '';
		if (!key) {
			const rawState = (history.state ?? {}) as Record<string, unknown>;
			key =
				typeof rawState.__gefifiScrollKey === 'string' ? rawState.__gefifiScrollKey : randomId();
			replaceState(page.url, { ...state, __gefifiScrollKey: key });
		}
		return key;
	}

	function saveScroll(key: string, top: number): void {
		try {
			sessionStorage.setItem(`${SCROLL_PREFIX}${key}`, String(top));
		} catch {
			// Storage can be unavailable.
		}
	}

	function readScroll(key: string): number {
		try {
			const value = Number(sessionStorage.getItem(`${SCROLL_PREFIX}${key}`));
			return Number.isFinite(value) && value >= 0 ? value : 0;
		} catch {
			return 0;
		}
	}

	function cancelRestore(): void {
		restoreToken += 1;
		if (restoreFrame) cancelAnimationFrame(restoreFrame);
		if (restoreTimer) clearTimeout(restoreTimer);
		restoreFrame = 0;
		restoreTimer = undefined;
	}

	function restoreScroll(key: string, top: number): void {
		cancelRestore();
		const token = restoreToken;
		let attempts = 0;

		const run = () => {
			if (token !== restoreToken || !mainElement || historyKey() !== key) return;
			mainElement.scrollTo({ top });
			const maxTop = Math.max(0, mainElement.scrollHeight - mainElement.clientHeight);
			// Wait up to five seconds for lazy content to make the target reachable.
			if (top > maxTop && attempts < 50) {
				attempts += 1;
				restoreTimer = setTimeout(() => {
					if (token === restoreToken) restoreFrame = requestAnimationFrame(run);
				}, 100);
			}
		};

		restoreFrame = requestAnimationFrame(run);
	}

	onMount(() => {
		// Auth can mount this shell after the initial navigation has completed.
		currentHistoryKey = historyKey();
		const takeControl = () => cancelRestore();
		const onKeydown = (event: KeyboardEvent) => {
			if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
				cancelRestore();
			}
		};
		window.addEventListener('wheel', takeControl, { passive: true });
		window.addEventListener('touchstart', takeControl, { passive: true });
		window.addEventListener('pointerdown', takeControl, { passive: true });
		window.addEventListener('keydown', onKeydown);
		return () => {
			window.removeEventListener('wheel', takeControl);
			window.removeEventListener('touchstart', takeControl);
			window.removeEventListener('pointerdown', takeControl);
			window.removeEventListener('keydown', onKeydown);
		};
	});

	onDestroy(cancelRestore);

	// SvelteKit restores window scroll, but this shell scrolls <main>. Store
	// positions per history entry so two visits to the same URL stay distinct.
	beforeNavigate(({ from, type }) => {
		if (!from || !mainElement) return;
		if (type === 'popstate') {
			// history.state already points at the destination on popstate. Save
			// against the entry we are leaving, not the one we are entering.
			if (currentHistoryKey) saveScroll(currentHistoryKey, mainElement.scrollTop);
			return;
		}
		saveScroll(historyKey(), mainElement.scrollTop);
	});

	afterNavigate(({ from, to, type }) => {
		if (!mainElement || !to) return;
		if (type !== 'popstate') cancelRestore();
		const key = historyKey();
		currentHistoryKey = key;
		if (type === 'popstate') {
			restoreScroll(key, readScroll(key));
			return;
		}
		// In-page updates (tabs, sections with noScroll) keep their position.
		if (from && from.url.pathname === to.url.pathname) return;
		mainElement.scrollTop = 0;
		saveScroll(key, 0);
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
			class={`mx-auto min-h-0 w-full max-w-[100rem] flex-1 overflow-y-auto px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pt-8 lg:pb-10 ${
				immersive ? 'max-lg:overflow-hidden max-lg:px-0 max-lg:pt-0 max-lg:pb-0' : ''
			}`}
		>
			{@render children()}
		</main>
		{#if !immersive}
			<MobileTabBar {role} {activePath} {preview} />
		{/if}
	</SidebarInset>
</Sidebar>
