<script lang="ts">
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import '../app.css';
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ModuixProvider } from '@moduix/svelte-tailwind/locale';
	import { ToastToaster } from '@moduix/svelte-tailwind/toast';
	import AuthLoadingOverlay from '$lib/auth/AuthLoadingOverlay.svelte';
	import { initPwa } from '$lib/pwa';
	import { authState } from '$lib/states/auth.svelte';
	import { authTransition } from '$lib/states/auth-transition.svelte';
	import { initTheme } from '$lib/theme/theme.svelte';
	import Loader from '$lib/ui/Loader.svelte';

	let { children } = $props();

	const publicPrefixes = ['/auth', '/design-preview', '/privacy', '/terms'];

	const isPublicRoute = $derived(
		page.url.pathname === '/' ||
			publicPrefixes.some(
				(prefix) => page.url.pathname === prefix || page.url.pathname.startsWith(`${prefix}/`)
			)
	);

	const redirectingAway = $derived(
		!authState.isLoading && !authState.isAuthenticated && !isPublicRoute
	);
	const showSplash = $derived((authState.isLoading && !isPublicRoute) || redirectingAway);

	onMount(() => {
		initTheme();
		void initPwa();
	});

	$effect(() => {
		if (!browser || authState.isLoading) return;

		// Authenticated auth screens redirect themselves once they know the
		// user is not in the middle of a new-account flow. Redirecting here as
		// well would race the new-user hop to /auth/complete-profile.
		if (!authState.isAuthenticated && !isPublicRoute) {
			goto(resolve('/auth/login'), { replaceState: true });
		}
	});
</script>

<ModuixProvider locale="en-IN">
	<div inert={authTransition.active}>
		{#if showSplash}
			<div class="bg-canvas grid min-h-dvh place-items-center">
				<Loader variant="section" label="Loading workspace" />
			</div>
		{:else}
			{@render children()}
		{/if}
	</div>
	<AuthLoadingOverlay />
	<ToastToaster />
</ModuixProvider>
