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
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Card, CardBody } from '@moduix/svelte-tailwind/card';
	import {
		Field,
		FieldHelperText,
		FieldLabel,
		FieldRequiredIndicator
	} from '@moduix/svelte-tailwind/field';
	import { Input } from '@moduix/svelte-tailwind/input';
	import { Separator } from '@moduix/svelte-tailwind/separator';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import {
		ArrowLeftIcon,
		TruckIcon,
		UserCircleIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import Logo from '$lib/shell/Logo.svelte';
	import { authState, googleLogin, sendOtp, verifyOtp } from '$lib/states/auth.svelte';
	import { ApiError } from '$lib/api';

	type UserRole = 'customer' | 'expert' | 'supplier';
	type GoogleStatus = 'loading' | 'ready' | 'unavailable';

	// Get Google Client ID from environment variables
	const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
	const homePath = resolve('/home');

	const roleOptions = [
		{ value: 'customer', label: 'Customer', Icon: UserCircleIcon },
		{ value: 'expert', label: 'Expert', Icon: WrenchIcon },
		{ value: 'supplier', label: 'Supplier', Icon: TruckIcon }
	] as const;

	let selectedRole = $state<UserRole>('customer');

	let phoneNumber = $state('');
	let otpCode = $state('');
	let otpSent = $state(false);
	let cooldownSeconds = $state(0);
	let timerInterval: ReturnType<typeof setInterval> | null = null;

	let isSending = $state(false);
	let isVerifying = $state(false);
	const isLoading = $derived(isSending || isVerifying);
	let errorMessage = $state<string | null>(null);
	let googleIsLoading = $state(false);
	let googleStatus = $state<GoogleStatus>(GOOGLE_CLIENT_ID ? 'loading' : 'unavailable');
	// Set once the user starts a sign-in. The redirect effect must not race the
	// new-user hop to /auth/complete-profile.
	let authFlowStarted = $state(false);

	// Sanitize phone number and OTP inputs before the bound value updates.
	// Mutating the DOM value in the capture phase means Ark's input handler
	// reads the clean string, so no effect is needed to sync it back.
	function sanitizePhoneInput(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		input.value = input.value.replace(/[^\d+]/g, '');
	}

	function sanitizeOtpInput(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		input.value = input.value.replace(/\D/g, '').slice(0, 6);
	}

	// --- OTP Functions ---
	function startCooldown(seconds: number = 60) {
		cooldownSeconds = seconds;
		if (timerInterval) clearInterval(timerInterval);
		timerInterval = setInterval(() => {
			if (cooldownSeconds > 0) {
				cooldownSeconds--;
			} else if (timerInterval) {
				clearInterval(timerInterval);
				timerInterval = null;
			}
		}, 1000);
	}

	function formatPhoneNumber(input: string): string {
		const cleaned = input.trim().replace(/[^\d+]/g, '');
		if (cleaned.startsWith('+')) {
			return cleaned;
		}
		if (cleaned.startsWith('91') && cleaned.length === 12) {
			return '+' + cleaned;
		}
		if (cleaned.length === 10) {
			return '+91' + cleaned;
		}
		return '+91' + cleaned;
	}

	async function handleSendOtp() {
		isSending = true;
		errorMessage = null;

		phoneNumber = formatPhoneNumber(phoneNumber);

		const PHONE_REGEX = /^\+[1-9]\d{1,14}$/;
		if (!PHONE_REGEX.test(phoneNumber)) {
			errorMessage =
				'Please enter a valid E.164 phone number (e.g. +919999999999). If using another country code, prepend it with + (e.g. +1).';
			isSending = false;
			return;
		}

		try {
			const res = await sendOtp(phoneNumber);
			if (res.success) {
				otpSent = true;
				startCooldown(60);
			} else {
				errorMessage = res.message;
				if (res.cooldownRemaining) {
					startCooldown(res.cooldownRemaining);
				}
			}
		} catch (error: unknown) {
			errorMessage = error instanceof Error ? error.message : 'Failed to send OTP.';
		} finally {
			isSending = false;
		}
	}

	async function handleVerifyAndLogin() {
		authFlowStarted = true;
		isVerifying = true;
		errorMessage = null;

		if (!otpCode || otpCode.length !== 6) {
			errorMessage = 'Please enter a valid 6-digit OTP code.';
			isVerifying = false;
			return;
		}

		try {
			const result = await verifyOtp(phoneNumber, otpCode, selectedRole);
			if (result.isNewUser) {
				goto(resolve('/auth/complete-profile'), { replaceState: true });
			} else {
				goto(resolve('/home'), { replaceState: true });
			}
		} catch (error: unknown) {
			errorMessage =
				error instanceof Error ? error.message : 'Verification failed. Please try again.';
		} finally {
			isVerifying = false;
		}
	}

	function handleChangeNumber() {
		otpSent = false;
		otpCode = '';
		errorMessage = null;
	}

	// --- Google Sign-In Functions ---

	// This function will be called by the Google library after a successful sign-in
	async function handleGoogleCredentialResponse(response: any) {
		authFlowStarted = true;
		googleIsLoading = true;
		errorMessage = null;
		try {
			const result = await googleLogin({
				googleTokenId: response.credential,
				userTypeForNewUser: selectedRole
			});
			if (result.isNewUser) {
				goto(resolve('/auth/complete-profile'), { replaceState: true });
			} else {
				goto(resolve('/home'), { replaceState: true });
			}
		} catch (error: unknown) {
			console.error('Google Sign-In Error:', error);
			if (error instanceof ApiError && error.status === 400) {
				errorMessage =
					error.data?.message ||
					'This Google account is not yet registered. Please register first.';
			} else if (error instanceof ApiError) {
				errorMessage = error.data?.message || 'An error occurred during Google Sign-In.';
			} else {
				errorMessage = 'An unexpected error occurred.';
			}
		} finally {
			googleIsLoading = false;
		}
	}

	// An already-signed-in visitor goes straight to the workspace. Once a
	// sign-in starts, the handler owns the destination because a new user must
	// finish their profile first.
	$effect(() => {
		if (!authFlowStarted && authState.isAuthenticated && !authState.isLoading) {
			goto(homePath, { replaceState: true });
		}
	});

	// Initialize Google Sign-In on mount.
	onMount(() => {
		// Initialize Google Sign-In. The GSI script is loaded async in
		// app.html, so wait briefly for it instead of failing on first mount.
		async function initializeGoogleSignIn() {
			if (!GOOGLE_CLIENT_ID) {
				console.error('Google Client ID is not configured.');
				googleStatus = 'unavailable';
				return;
			}
			for (let attempt = 0; attempt < 50 && !window.google?.accounts?.id; attempt++) {
				await new Promise((resolveWait) => setTimeout(resolveWait, 100));
			}
			if (!window.google?.accounts?.id) {
				console.error('Google Sign-In script did not load.');
				googleStatus = 'unavailable';
				return;
			}

			try {
				window.google.accounts.id.initialize({
					client_id: GOOGLE_CLIENT_ID,
					callback: handleGoogleCredentialResponse
				});
				const googleButtonElement = document.getElementById('google-signin-button');
				if (!googleButtonElement) {
					googleStatus = 'unavailable';
					return;
				}
				const width = Math.min(
					400,
					Math.max(200, Math.floor(googleButtonElement.clientWidth || 320))
				);
				window.google.accounts.id.renderButton(googleButtonElement, {
					theme: 'outline',
					size: 'large',
					type: 'standard',
					text: 'signin_with',
					shape: 'rectangular',
					logo_alignment: 'left',
					width
				});
				googleStatus = 'ready';
			} catch (error) {
				console.error('Google Sign-In failed to initialize:', error);
				googleStatus = 'unavailable';
			}
		}
		void initializeGoogleSignIn();

		return () => {
			if (timerInterval) {
				clearInterval(timerInterval);
			}
		};
	});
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
			<div class="grid gap-1">
				<h1 class="display-md">Sign in to Gefifi</h1>
				<p class="body-sm text-muted-foreground">Use your phone number or Google account.</p>
			</div>
		</header>

		<Card variant="outline" size="md" class="border-hairline shadow-level-5 rounded-xl">
			<CardBody class="grid gap-5">
				{#if errorMessage}
					<Alert status="error" role="alert">
						<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
						<AlertContent>
							<AlertTitle>Something went wrong</AlertTitle>
							<AlertDescription>{errorMessage}</AlertDescription>
						</AlertContent>
					</Alert>
				{/if}

				<p class="eyebrow-mono">
					{otpSent ? 'Step 2 of 2 · Enter code' : 'Step 1 of 2 · Verify phone'}
				</p>

				<form
					class="grid gap-5"
					onsubmit={(event) => {
						event.preventDefault();
						if (otpSent) {
							void handleVerifyAndLogin();
						} else {
							void handleSendOtp();
						}
					}}
				>
					{#if otpSent}
						<div class="grid gap-4">
							<div
								class="border-hairline bg-surface-subtle flex items-center justify-between gap-3 rounded-md border px-3 py-2"
							>
								<div class="min-w-0">
									<p class="caption text-muted-foreground">Code sent to</p>
									<p class="data-value truncate">{phoneNumber}</p>
								</div>
								<Button
									variant="outline"
									size="sm"
									class="btn-secondary shrink-0"
									onclick={handleChangeNumber}
									disabled={isLoading || googleIsLoading}
								>
									Change
								</Button>
							</div>

							<Field required>
								<FieldLabel>
									One-time code
									<FieldRequiredIndicator />
								</FieldLabel>
								<Input
									bind:value={otpCode}
									oninputcapture={sanitizeOtpInput}
									type="text"
									inputmode="numeric"
									maxlength={6}
									autocomplete="one-time-code"
									placeholder="000000"
									class="text-center font-mono text-base tracking-[0.4em]"
									disabled={isLoading || googleIsLoading}
								/>
								<FieldHelperText>
									Enter the 6-digit code we sent by SMS. Codes expire quickly.
								</FieldHelperText>
							</Field>

							<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
								<p class="caption text-muted-foreground">Didn't receive the code?</p>
								<Button
									variant="link"
									size="xs"
									class="body-sm px-0"
									onclick={handleSendOtp}
									disabled={cooldownSeconds > 0 || isLoading || googleIsLoading}
								>
									{isSending
										? 'Sending code…'
										: cooldownSeconds > 0
											? `Resend code in ${cooldownSeconds}s`
											: 'Resend code'}
								</Button>
							</div>
						</div>
					{:else}
						<div class="grid gap-4">
							<div class="grid gap-2">
								<p class="body-sm-strong">I'm joining as</p>
								<div class="grid grid-cols-3 gap-2" role="group" aria-label="Account type">
									{#each roleOptions as option (option.value)}
										<Button
											variant={selectedRole === option.value ? 'secondary' : 'ghost'}
											size="md"
											class="w-full px-1.5 sm:px-3 {selectedRole === option.value
												? 'border-hairline-strong! bg-surface-subtle'
												: ''}"
											aria-pressed={selectedRole === option.value}
											onclick={() => (selectedRole = option.value)}
											disabled={isLoading || googleIsLoading}
										>
											<option.Icon class="hidden sm:block" aria-hidden="true" />
											<span class="body-sm-strong">{option.label}</span>
										</Button>
									{/each}
								</div>
								<p class="caption text-muted-foreground">
									New accounts choose a role; existing accounts keep theirs.
								</p>
							</div>

							<Field required>
								<FieldLabel>
									Phone number
									<FieldRequiredIndicator />
								</FieldLabel>
								<Input
									bind:value={phoneNumber}
									oninputcapture={sanitizePhoneInput}
									type="tel"
									inputmode="tel"
									autocomplete="tel"
									placeholder="e.g. +919999999999"
									class="font-mono"
									disabled={isLoading || googleIsLoading}
								/>
								<FieldHelperText>Include the country code, e.g. +919999999999.</FieldHelperText>
							</Field>
						</div>
					{/if}

					<Button
						type="submit"
						size="md"
						class="w-full"
						loading={otpSent ? isVerifying : isSending}
						loadingText={otpSent ? 'Verifying…' : 'Sending code…'}
						disabled={otpSent
							? isLoading || !otpCode || googleIsLoading
							: isLoading || !phoneNumber || googleIsLoading}
					>
						{otpSent ? 'Verify and sign in' : 'Send verification code'}
					</Button>
				</form>

				<div class="flex items-center gap-3">
					<Separator class="flex-1" />
					<span class="caption text-muted-foreground shrink-0">or continue with Google</span>
					<Separator class="flex-1" />
				</div>

				<div class="relative">
					<div
						id="google-signin-button"
						class={googleStatus === 'unavailable'
							? 'hidden'
							: 'flex min-h-10 w-full justify-center overflow-hidden [&_iframe]:max-w-full'}
					></div>
					{#if googleStatus === 'loading'}
						<div
							class="border-hairline bg-surface absolute inset-0 flex items-center justify-center gap-2 rounded-md border px-2"
						>
							<Spinner size="sm" />
							<span class="caption text-muted-foreground">Connecting to Google…</span>
						</div>
					{/if}
				</div>
				{#if googleStatus === 'unavailable'}
					<p class="caption text-muted-foreground text-center">
						Google sign-in is unavailable right now. Use your phone number instead.
					</p>
				{/if}
			</CardBody>
		</Card>

		<div class="mt-6 flex flex-col items-center gap-3 text-center">
			<p class="body-sm text-muted-foreground">
				New to Gefifi? Choose a role above and verify your phone.
			</p>
			<a
				href={resolve('/')}
				class="caption text-muted-foreground hover:text-ink focus-visible:outline-mint inline-flex items-center gap-1.5 rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
			>
				<ArrowLeftIcon aria-hidden="true" />
				Back to home
			</a>
		</div>
	</div>
</div>
