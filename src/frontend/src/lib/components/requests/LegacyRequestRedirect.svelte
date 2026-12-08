<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Alert, AlertContent, AlertDescription, AlertTitle } from '@moduix/svelte-tailwind/alert';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import apiClient, { ApiError } from '$lib/api';
	import { authState } from '$lib/states/auth.svelte';

	interface Props {
		/** Known legacy type. When omitted, the request is looked up to find it. */
		type?: 'work' | 'material';
		/** Optional canonical tab to open, such as `quotes`. */
		tab?: string;
	}

	let { type, tab }: Props = $props();

	let error = $state<string | null>(null);
	let started = false;

	function loginHref(): string {
		return `/auth/login?redirectTo=${encodeURIComponent(page.url.pathname + page.url.search)}`;
	}

	async function redirectToCanonical(id: string): Promise<void> {
		if (!authState.token) {
			await goto(resolve(loginHref() as '/auth/login'));
			return;
		}

		try {
			const requestType = type ?? (await apiClient.getRequestById(id)).type;
			const query = new URLSearchParams({ type: requestType });
			if (tab) query.set('tab', tab);
			await goto(resolve(`/requests/${encodeURIComponent(id)}?${query.toString()}`), {
				replaceState: true
			});
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 401) {
				await goto(resolve(loginHref() as '/auth/login'));
				return;
			}
			error =
				cause instanceof Error
					? cause.message
					: 'Could not open this request in the new workspace.';
		}
	}

	$effect(() => {
		const id = page.params.id;
		if (!id || started || authState.isLoading) return;
		started = true;
		void redirectToCanonical(id);
	});
</script>

{#if error}
	<Alert status="error">
		<AlertContent>
			<AlertTitle>Could not open this request</AlertTitle>
			<AlertDescription>{error}</AlertDescription>
		</AlertContent>
	</Alert>
	<Button class="mt-3" size="sm" onclick={() => goto(resolve('/requests'))}>Go to requests</Button>
{:else}
	<div
		class="border-hairline bg-surface flex min-h-40 items-center justify-center gap-3 rounded-lg border px-4"
		role="status"
		aria-live="polite"
	>
		<Spinner />
		<span class="body-sm text-muted-foreground">Opening this request in the new workspace…</span>
	</div>
{/if}
