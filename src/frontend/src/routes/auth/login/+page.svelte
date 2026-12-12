<script lang="ts">
	import { browser } from '$app/environment';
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
	import {
		ArrowLeftIcon,
		TruckIcon,
		UserCircleIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import { createGoogleOAuthNonce, storeGoogleOAuthNonce } from '$lib/auth/google-oauth';
	import { API_BASE_URL } from '$lib/config';
	import Logo from '$lib/shell/Logo.svelte';
	import type { DevTestUser } from '$lib/dev/devTestLogin';
	import {
		authState,
		sendOtp,
		updateAuthData,
		verifyOtp
	} from '$lib/states/auth.svelte';
	import {
		beginAuthTransition,
		endAuthTransition,
		failAuthTransition
	} from '$lib/states/auth-transition.svelte';

	type UserRole = 'customer' | 'expert' | 'supplier';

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
	// Set once the user starts a sign-in. The redirect effect must not race the
	// new-user hop to /auth/complete-profile.
	let authFlowStarted = $state(false);
	let authLoaderQaTimer: ReturnType<typeof setTimeout> | null = null;

	// Dev-only seeded test-user panel. import.meta.env.DEV is folded to false
	// in production builds, so the panel and the dynamic import below are
	// removed by Rollup. Token minting lives in vite.local.config.ts (dev
	// server only); no production backend route exists.
	const showDevTestLogin = import.meta.env.DEV;
	let devTestUsers = $state.raw<DevTestUser[]>([]);
	let devLoginUserId = $state<string | null>(null);

	async function handleDevTestLogin(user: DevTestUser) {
		authFlowStarted = true;
		devLoginUserId = user.id;
		errorMessage = null;
		try {
			const { devTestLogin } = await import('$lib/dev/devTestLogin');
			const result = await devTestLogin(user.id);
			await updateAuthData(result.token, result.user);
			goto(homePath, { replaceState: true });
		} catch (error: unknown) {
			errorMessage =
				error instanceof Error ? error.message : 'Dev test login failed. Please try again.';
		} finally {
			devLoginUserId = null;
		}
	}

	let googleOAuthNonce = $state(browser ? createGoogleOAuthNonce() : '');
	$effect(() => {
		if (browser && googleOAuthNonce) storeGoogleOAuthNonce(googleOAuthNonce);
	});

	const googleStartHref = $derived(
		browser && googleOAuthNonce
			? `${API_BASE_URL}/api/auth/google/start?role=${selectedRole}&nonce=${encodeURIComponent(
					googleOAuthNonce
				)}&redirect_uri=${encodeURIComponent(`${window.location.origin}/auth/callback`)}`
			: '#'
	);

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

	function isPhoneNumberValid(input: string): boolean {
		const cleaned = input.trim().replace(/[^\d+]/g, '');
		if (!cleaned) return false;
		if (cleaned.startsWith('+')) return /^\+[1-9]\d{6,14}$/.test(cleaned);
		if (/^\d{10}$/.test(cleaned)) return true;
		return /^91\d{10}$/.test(cleaned);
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
		errorMessage = null;

		if (!isPhoneNumberValid(phoneNumber)) {
			errorMessage =
				'Enter a valid phone number: a 10-digit Indian number, a 12-digit number starting with 91, or an international number starting with +.';
			return;
		}

		isSending = true;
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

	// An already-signed-in visitor goes straight to the workspace. Once a
	// sign-in starts, the handler owns the destination because a new user must
	// finish their profile first.
	$effect(() => {
		if (!authFlowStarted && authState.isAuthenticated && !authState.isLoading) {
			goto(homePath, { replaceState: true });
		}
	});

	onMount(() => {
		const onPageShow = (event: PageTransitionEvent) => {
			if (!event.persisted) return;
			googleOAuthNonce = createGoogleOAuthNonce();
		};
		window.addEventListener('pageshow', onPageShow);

		if (showDevTestLogin) {
			void import('$lib/dev/devTestLogin')
				.then(({ fetchDevTestUsers }) => fetchDevTestUsers())
				.then((users) => {
					devTestUsers = users;
				});
		}

		// Dev-only preview of the global auth loader: /auth/login?authLoader=1.
		if (
			import.meta.env.DEV &&
			new URLSearchParams(window.location.search).get('authLoader') === '1'
		) {
			beginAuthTransition({
				label: 'Signing you in…',
				detail: 'Verifying your Google account · preparing your workspace'
			});
			authLoaderQaTimer = setTimeout(() => {
				authLoaderQaTimer = null;
				endAuthTransition();
			}, 2400);
		}

		return () => {
			window.removeEventListener('pageshow', onPageShow);
			if (timerInterval) {
				clearInterval(timerInterval);
			}
			if (authLoaderQaTimer) {
				clearTimeout(authLoaderQaTimer);
				authLoaderQaTimer = null;
				failAuthTransition();
			}
		};
	});
</script>

<svelte:head>
	<title>Sign in · Gefifi</title>
</svelte:head>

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
									disabled={isLoading}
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
									disabled={isLoading}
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
									disabled={cooldownSeconds > 0 || isLoading}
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
											disabled={isLoading}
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
									disabled={isLoading}
								/>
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
							? isLoading || !otpCode
							: isLoading || !isPhoneNumberValid(phoneNumber)}
					>
						{otpSent ? 'Verify and sign in' : 'Send verification code'}
					</Button>
				</form>

				<div class="flex items-center gap-3">
					<Separator class="flex-1" />
					<span class="caption text-muted-foreground shrink-0">or continue with Google</span>
					<Separator class="flex-1" />
				</div>

				<a
					href={googleStartHref}
					rel="external"
					class={[
						'border-hairline bg-surface text-ink hover:bg-surface-subtle focus-visible:outline-mint inline-flex h-10 w-full items-center justify-center gap-3 rounded-md border text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
						isLoading ? 'pointer-events-none opacity-60' : ''
					]}
					aria-disabled={isLoading}
					tabindex={isLoading ? -1 : undefined}
					onclick={(event) => {
						if (isLoading) event.preventDefault();
					}}
				>
					<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
						<path
							fill="#4285F4"
							d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
						/>
						<path
							fill="#34A853"
							d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
						/>
						<path
							fill="#FBBC05"
							d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09Z"
						/>
						<path
							fill="#EA4335"
							d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
						/>
					</svg>
					<span>Continue with Google</span>
				</a>

				{#if showDevTestLogin && devTestUsers.length > 0}
					<div class="grid gap-2" data-testid="dev-test-login">
						<div class="flex items-center gap-3">
							<Separator class="flex-1" />
							<span class="caption text-muted-foreground shrink-0">Local dev · test users</span>
							<Separator class="flex-1" />
						</div>
						<div class="grid max-h-56 gap-1 overflow-y-auto pr-1">
							{#each devTestUsers as user (user.id)}
								<Button
									variant="outline"
									size="sm"
									class="w-full"
									disabled={devLoginUserId !== null || isLoading}
									loading={devLoginUserId === user.id}
									loadingText="Signing in…"
									onclick={() => void handleDevTestLogin(user)}
								>
									<span class="body-sm-strong">{user.name}</span>
									<span class="caption text-muted-foreground">
										{user.userType} · {user.email}
									</span>
								</Button>
							{/each}
						</div>
						<p class="caption text-muted-foreground">
							Local seeded accounts only. Dev server feature — never included in production
							builds.
						</p>
					</div>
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
