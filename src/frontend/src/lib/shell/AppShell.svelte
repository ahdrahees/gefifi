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
	let currentHistoryKey = '';
	let restoreFrame = 0;
	let restoreTimer: ReturnType<typeof setTimeout> | undefined;
	const SCROLL_PREFIX = 'gefifi:main-scroll:';

	function randomKey(): string {
		if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
			return crypto.randomUUID();
		}
		const bytes = new Uint8Array(16);
		if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
			crypto.getRandomValues(bytes);
		} else {
			for (let index = 0; index < bytes.length; index += 1) {
				bytes[index] = Math.floor(Math.random() * 256);
			}
		}
		return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	}

	function historyKey(): string {
		const state = (history.state ?? {}) as Record<string, unknown>;
		let key = typeof state.__gefifiScrollKey === 'string' ? state.__gefifiScrollKey : '';
		if (!key) {
			key = randomKey();
			history.replaceState({ ...state, __gefifiScrollKey: key }, '');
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

	function restoreScroll(key: string, top: number): void {
		if (restoreFrame) cancelAnimationFrame(restoreFrame);
		if (restoreTimer) clearTimeout(restoreTimer);
		let attempts = 0;

		const run = () => {
			if (!mainElement || historyKey() !== key) return;
			mainElement.scrollTo({ top });
			const maxTop = Math.max(0, mainElement.scrollHeight - mainElement.clientHeight);
			if (top > maxTop && attempts < 10) {
				attempts += 1;
				// Content may still be loading (skeletons clamp the scroll height).
				restoreTimer = setTimeout(() => requestAnimationFrame(run), 100);
			}
		};

		restoreFrame = requestAnimationFrame(() => requestAnimationFrame(run));
	}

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
			class="mx-auto min-h-0 w-full max-w-[100rem] flex-1 overflow-y-auto px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pt-8 lg:pb-10"
		>
			{@render children()}
		</main>
		<MobileTabBar {role} {activePath} {preview} />
	</SidebarInset>
</Sidebar>
