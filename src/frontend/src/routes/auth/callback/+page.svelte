<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import {
		Alert,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { ArrowLeftIcon, WarningCircleIcon } from 'phosphor-svelte';
	import { ApiError } from '$lib/api';
	import { consumeGoogleOAuthNonce, readOAuthStateNonce } from '$lib/auth/google-oauth';
	import Logo from '$lib/shell/Logo.svelte';
	import { googleLogin } from '$lib/states/auth.svelte';
	import {
		beginAuthTransition,
		endAuthTransition,
		failAuthTransition
	} from '$lib/states/auth-transition.svelte';

	let errorMessage = $state<string | null>(null);
	let exchangeStarted = false;

	onMount(() => {
		if (exchangeStarted) return;
		exchangeStarted = true;

		const url = new URL(window.location.href);
		const code = url.searchParams.get('code');
		const state = url.searchParams.get('state');

		// Read the OAuth params once, then drop them from the visible URL.
		url.searchParams.delete('code');
		url.searchParams.delete('state');
		history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);

		if (!code || !state) {
			void goto(resolve('/auth/login'), { replaceState: true });
			return;
		}

		// A signed state proves the server issued it, not that this browser
		// started the flow. Compare the one-time nonce stored before redirect
		// so a callback URL from another browser cannot sign this tab in.
		const expectedNonce = consumeGoogleOAuthNonce();
		const stateNonce = readOAuthStateNonce(state);
		if (!expectedNonce || !stateNonce || expectedNonce !== stateNonce) {
			errorMessage =
				'This sign-in link was opened in a different browser or tab. Start again from the sign-in page.';
			return;
		}

		void completeGoogleSignIn(code, state);
	});

	async function completeGoogleSignIn(code: string, state: string) {
		beginAuthTransition({
			label: 'Signing you in…',
			detail: 'Verifying your Google account · preparing your workspace'
		});

		try {
			const result = await googleLogin({
				googleCode: code,
				redirectUri: `${window.location.origin}/auth/callback`,
				oauthState: state
			});
			const destination = result.isNewUser ? '/auth/complete-profile' : '/home';
			await goto(resolve(destination), { replaceState: true });
			endAuthTransition();
		} catch (error: unknown) {
			failAuthTransition();
			console.error('Google OAuth callback error:', error);
			errorMessage = googleErrorMessage(error);
		}
	}

	function googleErrorMessage(error: unknown): string {
		if (error instanceof ApiError) {
			return error.data?.message || 'Google sign-in failed. Please try again.';
		}
		if (error instanceof Error) {
			return error.message || 'An unexpected error occurred.';
		}
		return 'An unexpected error occurred.';
	}
</script>

<div class="bg-canvas flex min-h-dvh flex-col items-center justify-center px-4 py-10 sm:px-6">
	<div class="w-full max-w-md">
		<header class="mb-6 flex flex-col items-center gap-4 text-center sm:mb-8">
			<a
				href={resolve('/')}
				aria-label="Gefifi home"
				class="focus-visible:outline-mint rounded-md focus-visible:outline-2 focus-visible:outline-offset-4"
			>
				<Logo size={32} wordmark />
			</a>
			{#if errorMessage}
				<div class="grid gap-1">
					<h1 class="display-md">Sign in failed</h1>
					<p class="body-sm text-muted-foreground">
						We couldn't complete Google sign-in. Please try again.
					</p>
				</div>
			{/if}
		</header>

		{#if errorMessage}
			<Alert status="error" role="alert">
				<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
				<AlertContent>
					<AlertTitle>Something went wrong</AlertTitle>
					<AlertDescription>{errorMessage}</AlertDescription>
				</AlertContent>
			</Alert>

			<div class="mt-6 flex justify-center">
				<a
					href={resolve('/auth/login')}
					class="caption text-muted-foreground hover:text-ink focus-visible:outline-mint inline-flex items-center gap-1.5 rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
				>
					<ArrowLeftIcon aria-hidden="true" />
					Back to sign in
				</a>
			</div>
		{/if}
	</div>
</div>
