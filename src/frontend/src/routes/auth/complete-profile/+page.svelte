<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Alert,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Card, CardBody } from '@moduix/svelte-tailwind/card';
	import {
		Field,
		FieldHelperText,
		FieldLabel,
		FieldRequiredIndicator
	} from '@moduix/svelte-tailwind/field';
	import { Input } from '@moduix/svelte-tailwind/input';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import { SignOutIcon, WarningCircleIcon } from 'phosphor-svelte';
	import Logo from '$lib/shell/Logo.svelte';
	import { getAuthState, logout, setAuthUser } from '$lib/states/auth.svelte';
	import apiClient, { ApiError } from '$lib/api';

	type ProfileField =
		| 'fullName'
		| 'phoneNumber'
		| 'email'
		| 'location'
		| 'expertise'
		| 'experience'
		| 'companyName'
		| 'category';

	const auth = getAuthState();
	const currentUser = $derived(auth.user);
	const loginPath = resolve('/auth/login');

	let isLoading = $state(false);
	let errorMessage = $state('');

	// A profile with a name and a contact/location detail has already been
	// through this step. The form is only for new accounts.
	const profileComplete = $derived(
		Boolean(
			currentUser?.profile?.fullName?.trim() &&
				(currentUser.profile.phoneNumber?.trim() || currentUser.profile.location?.trim())
		)
	);

	// Editable values live here; anything untouched falls back to the account
	// data already on file, so the form pre-fills without copying state in an
	// effect (which would race the session restore).
	let overrides = $state<Partial<Record<ProfileField, string>>>({});

	const profileData = {
		// Common
		get fullName() {
			return overrides.fullName ?? currentUser?.profile?.fullName ?? '';
		},
		set fullName(value: string) {
			overrides.fullName = value;
		},
		get phoneNumber() {
			return (
				overrides.phoneNumber ??
				(currentUser?.profile?.phoneNumber || currentUser?.phoneNumber || '')
			);
		},
		set phoneNumber(value: string) {
			overrides.phoneNumber = value;
		},
		get email() {
			return overrides.email ?? currentUser?.email ?? '';
		},
		set email(value: string) {
			overrides.email = value;
		},
		get location() {
			return overrides.location ?? currentUser?.profile?.location ?? '';
		},
		set location(value: string) {
			overrides.location = value;
		},
		// Expert
		get expertise() {
			return overrides.expertise ?? currentUser?.profile?.expertise ?? '';
		},
		set expertise(value: string) {
			overrides.expertise = value;
		},
		get experience() {
			return overrides.experience ?? currentUser?.profile?.experience ?? '';
		},
		set experience(value: string) {
			overrides.experience = value;
		},
		// Supplier
		get companyName() {
			return overrides.companyName ?? currentUser?.profile?.companyName ?? '';
		},
		set companyName(value: string) {
			overrides.companyName = value;
		},
		get category() {
			return overrides.category ?? currentUser?.profile?.category ?? '';
		},
		set category(value: string) {
			overrides.category = value;
		}
	};

	// Wait for session restore before deciding the user is unauthenticated.
	let authChecked = false;
	$effect(() => {
		if (authChecked || auth.isLoading) return;
		authChecked = true;

		if (!auth.isAuthenticated) {
			goto(loginPath); // If not authenticated, redirect to login
			return;
		}
		if (profileComplete) {
			goto(resolve('/home'), { replaceState: true });
		}
	});

	async function handleSubmit() {
		if (!currentUser) return;
		isLoading = true;
		errorMessage = '';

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

		// Validate formats if entered
		const PHONE_REGEX = /^\+[1-9]\d{1,14}$/;
		const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

		if (profileData.phoneNumber) {
			profileData.phoneNumber = formatPhoneNumber(profileData.phoneNumber);
			if (!PHONE_REGEX.test(profileData.phoneNumber)) {
				errorMessage =
					'Please enter a valid E.164 phone number (e.g. +919999999999). If using another country code, prepend it with + (e.g. +1).';
				isLoading = false;
				return;
			}
		}

		if (profileData.email && !EMAIL_REGEX.test(profileData.email)) {
			errorMessage = 'Please enter a valid email address.';
			isLoading = false;
			return;
		}

		const payload = {
			fullName: profileData.fullName,
			phoneNumber: profileData.phoneNumber,
			email: profileData.email,
			location: profileData.location,
			expertise: profileData.expertise,
			experience: profileData.experience,
			companyName: profileData.companyName,
			category: profileData.category
		};

		try {
			const { user: updatedUser } = await apiClient.updateUserProfile(payload);
			// Update the auth state with the complete user profile
			setAuthUser(updatedUser);
			// Redirect to the main home page
			goto(resolve('/home'));
		} catch (error: unknown) {
			if (error instanceof ApiError && error.status === 409) {
				errorMessage = error.data?.message || 'This detail is already linked to another account.';
			} else {
				errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			}
			console.error('Profile completion error:', error);
		} finally {
			isLoading = false;
		}
	}

	async function handleSignOut() {
		await logout();
		goto(resolve('/auth/login'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>Complete your profile · Gefifi</title>
</svelte:head>

<div class="bg-canvas flex min-h-dvh flex-col items-center justify-center px-4 py-10 sm:px-6">
	<div class="w-full max-w-2xl">
		<header class="mb-6 flex flex-col items-center gap-4 text-center sm:mb-8">
			<a
				href={resolve('/')}
				aria-label="Gefifi home"
				class="focus-visible:outline-mint rounded-md focus-visible:outline-2 focus-visible:outline-offset-4"
			>
				<Logo size={32} wordmark />
			</a>
			<div class="grid gap-1">
				<h1 class="display-md">Complete your profile</h1>
				<p class="body-sm text-muted-foreground">
					{#if currentUser}
						A few details to finish setting up your {currentUser.userType} account.
					{:else}
						A few details to finish setting up your account.
					{/if}
				</p>
			</div>
		</header>

		<Card variant="outline" size="md" class="border-hairline shadow-level-5 rounded-xl">
			<CardBody class="grid gap-6">
				{#if currentUser}
					<div
						class="border-hairline flex flex-wrap items-center justify-between gap-3 border-b pb-4"
					>
						<div class="flex flex-wrap items-center gap-2">
							<span class="eyebrow-mono">Account type</span>
							<Badge variant="outline" class="capitalize">{currentUser.userType}</Badge>
						</div>
						<Button
							variant="link"
							size="xs"
							class="body-sm px-0"
							onclick={handleSignOut}
							disabled={isLoading}
						>
							<SignOutIcon aria-hidden="true" />
							Sign out
						</Button>
					</div>

					<form
						class="grid gap-6"
						onsubmit={(event) => {
							event.preventDefault();
							void handleSubmit();
						}}
					>
						<div class="grid gap-5 sm:grid-cols-2">
							<!-- Customer and Expert Fields -->
							{#if currentUser.userType === 'customer' || currentUser.userType === 'expert'}
								<Field required class="sm:col-span-2">
									<FieldLabel>
										Full name
										<FieldRequiredIndicator />
									</FieldLabel>
									<Input
										bind:value={profileData.fullName}
										autocomplete="name"
										placeholder="e.g. Ravi Menon"
									/>
									<FieldHelperText>Shown on requests, quotes, and contracts.</FieldHelperText>
								</Field>
							{/if}

							<!-- Supplier Fields -->
							{#if currentUser.userType === 'supplier'}
								<Field required>
									<FieldLabel>
										Company name
										<FieldRequiredIndicator />
									</FieldLabel>
									<Input
										bind:value={profileData.companyName}
										autocomplete="organization"
										placeholder="e.g. Shree Cement Depot"
									/>
								</Field>
								<Field required>
									<FieldLabel>
										Main material category
										<FieldRequiredIndicator />
									</FieldLabel>
									<Input bind:value={profileData.category} placeholder="e.g. Cement and steel" />
									<FieldHelperText>The material line you mainly supply.</FieldHelperText>
								</Field>
							{/if}

							<!-- Expert Fields -->
							{#if currentUser.userType === 'expert'}
								<Field required>
									<FieldLabel>
										Primary expertise
										<FieldRequiredIndicator />
									</FieldLabel>
									<Input bind:value={profileData.expertise} placeholder="e.g. Waterproofing" />
									<FieldHelperText>The trade customers should find you for.</FieldHelperText>
								</Field>
							{/if}

							<!-- Shared Expert/Supplier Fields -->
							{#if currentUser.userType === 'expert' || currentUser.userType === 'supplier'}
								<Field required>
									<FieldLabel>
										{currentUser.userType === 'expert'
											? 'Years of experience'
											: 'Years in business'}
										<FieldRequiredIndicator />
									</FieldLabel>
									<Input
										bind:value={profileData.experience}
										placeholder={currentUser.userType === 'expert'
											? 'e.g. 8 years'
											: 'e.g. 12 years'}
									/>
									<FieldHelperText>
										{currentUser.userType === 'expert'
											? 'Total years working in your trade.'
											: 'How long your business has been operating.'}
									</FieldHelperText>
								</Field>
							{/if}

							<!-- Common Optional Fields -->
							{#if currentUser.googleId}
								<Field>
									<FieldLabel>Phone number</FieldLabel>
									<Input
										bind:value={profileData.phoneNumber}
										type="tel"
										inputmode="tel"
										autocomplete="tel"
										placeholder="e.g. +919999999999"
									/>
									<FieldHelperText>
										Optional. Used for site and delivery coordination.
									</FieldHelperText>
								</Field>
							{:else}
								<Field disabled>
									<FieldLabel>Verified phone number</FieldLabel>
									<Input bind:value={profileData.phoneNumber} type="tel" disabled />
									<FieldHelperText>
										Verified at sign-in. Contact support to change it.
									</FieldHelperText>
								</Field>
								<Field>
									<FieldLabel>Email address</FieldLabel>
									<Input
										bind:value={profileData.email}
										type="email"
										autocomplete="email"
										placeholder="e.g. user@example.com"
									/>
									<FieldHelperText>Optional. Used for receipts and updates.</FieldHelperText>
								</Field>
							{/if}

							<Field class="sm:col-span-2">
								<FieldLabel>Primary location</FieldLabel>
								<Input
									bind:value={profileData.location}
									autocomplete="address-level2"
									placeholder="e.g. Mumbai, Maharashtra"
								/>
								<FieldHelperText>Optional. The city or area you usually work in.</FieldHelperText>
							</Field>
						</div>

						{#if errorMessage}
							<Alert status="error" role="alert">
								<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
								<AlertContent>
									<AlertTitle>Couldn't save your profile</AlertTitle>
									<AlertDescription>{errorMessage}</AlertDescription>
								</AlertContent>
							</Alert>
						{/if}

						<div
							class="border-hairline flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between"
						>
							<p class="caption text-muted-foreground">
								Fields marked <span class="text-destructive">*</span> are required.
							</p>
							<Button
								type="submit"
								size="md"
								class="w-full sm:w-auto"
								loading={isLoading}
								loadingText="Saving…"
							>
								{#snippet loadingIndicator()}
									<Spinner decorative size="sm" />
								{/snippet}
								Save and continue
							</Button>
						</div>
					</form>
				{:else}
					<div class="text-muted-foreground flex items-center justify-center gap-2 py-8">
						<Spinner size="sm" />
						<span class="body-sm">Loading your account…</span>
					</div>
				{/if}
			</CardBody>
		</Card>
	</div>
</div>
