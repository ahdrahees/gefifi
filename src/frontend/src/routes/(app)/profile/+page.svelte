<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import {
		Alert,
		AlertActions,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Avatar, AvatarFallback, AvatarImage } from '@moduix/svelte-tailwind/avatar';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Card, CardBody, CardHeader, CardTitle } from '@moduix/svelte-tailwind/card';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import {
		Field,
		FieldErrorText,
		FieldHelperText,
		FieldLabel,
		FieldRequiredIndicator
	} from '@moduix/svelte-tailwind/field';
	import {
		FileUpload,
		FileUploadHiddenInput,
		FileUploadDropzone,
		FileUploadItemGroup,
		FileUploadItems,
		FileUploadLabel,
		type FileUploadFileRejectDetails
	} from '@moduix/svelte-tailwind/file-upload';
	import { Input } from '@moduix/svelte-tailwind/input';
	import {
		Select,
		SelectDropdown,
		SelectField,
		SelectOption,
		createListCollection
	} from '@moduix/svelte-tailwind/select';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import {
		ArrowRightIcon,
		BuildingsIcon,
		CameraIcon,
		CheckCircleIcon,
		FileTextIcon,
		LifebuoyIcon,
		PhoneIcon,
		ShieldCheckIcon,
		SignOutIcon,
		UserCircleIcon,
		WarningCircleIcon
	} from 'phosphor-svelte';
	import apiClient, { ApiError } from '$lib/api';
	import { formatDate } from '$lib/format';
	import { authState, logout, setAuthUser } from '$lib/states/auth.svelte';
	import type { AuthUser } from '$lib/types';

	type ProfileForm = {
		fullName: string;
		companyName: string;
		category: string;
		expertise: string;
		experience: string;
		location: string;
		email: string;
	};

	type ProfileErrors = Partial<
		Record<'fullName' | 'companyName' | 'category' | 'expertise' | 'email', string>
	>;

	type SelectItem = { label: string; value: string };

	const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	const AVATAR_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,image/svg+xml';
	const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

	const EXPERTISE_OPTIONS = [
		'General Construction',
		'Renovation',
		'Repair',
		'Plumbing',
		'Electrical',
		'Painting',
		'Flooring',
		'Roofing',
		'HVAC',
		'Masonry',
		'Carpentry',
		'Interior Design',
		'Landscaping',
		'Other'
	];

	const SUPPLIER_CATEGORIES = [
		'Cement & Steel',
		'Paints & Finishes',
		'Electrical Supplies',
		'Plumbing Materials',
		'Tools & Equipment',
		'Tiles & Sanitaryware',
		'Timber & Plywood',
		'Glass & Aluminium',
		'Other'
	];

	function blankForm(): ProfileForm {
		return {
			fullName: '',
			companyName: '',
			category: '',
			expertise: '',
			experience: '',
			location: '',
			email: ''
		};
	}

	function formFromUser(user: AuthUser): ProfileForm {
		return {
			fullName: user.profile?.fullName ?? '',
			companyName: user.profile?.companyName ?? '',
			category: user.profile?.category ?? '',
			expertise: user.profile?.expertise ?? '',
			experience: user.profile?.experience ?? '',
			location: user.profile?.location ?? '',
			email: user.email ?? ''
		};
	}

	function roleLabel(role: AuthUser['userType']): string {
		if (role === 'expert') return 'Expert';
		if (role === 'supplier') return 'Supplier';
		return 'Customer';
	}

	function initials(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return '?';
		return parts
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('');
	}

	function messageFor(error: unknown, fallback: string): string {
		if (error instanceof ApiError) return error.data?.message || error.message || fallback;
		if (error instanceof Error) return error.message || fallback;
		return fallback;
	}

	function selectItems(options: string[], current: string): SelectItem[] {
		const items: SelectItem[] = options.map((option) => ({ label: option, value: option }));
		const clean = current.trim();
		if (clean && !items.some((item) => item.value === clean)) {
			items.unshift({ label: clean, value: clean });
		}
		return items;
	}

	let currentUser = $derived(authState.user);
	const role = $derived<AuthUser['userType']>(currentUser?.userType ?? 'customer');
	const emailLocked = $derived(Boolean(currentUser?.googleId));

	let isLoading = $state(true);
	let loadError = $state('');
	let loadErrorStatus = $state<number | null>(null);

	let form = $state<ProfileForm>(blankForm());
	let avatarFiles = $state<File[]>([]);
	let avatarError = $state('');

	let attempted = $state(false);
	let isSaving = $state(false);
	let saveState = $state<'idle' | 'success' | 'error'>('idle');
	let saveError = $state('');
	const skeletonRows = Array.from({ length: 6 }, (_, index) => index);
	let saveErrorStatus = $state<number | null>(null);
	let isSigningOut = $state(false);

	const baseline = $derived(currentUser ? formFromUser(currentUser) : blankForm());

	const displayName = $derived(
		(role === 'supplier' ? currentUser?.profile?.companyName : currentUser?.profile?.fullName) ||
			currentUser?.profile?.fullName ||
			currentUser?.profile?.companyName ||
			'Your account'
	);

	const phoneDisplay = $derived(
		currentUser?.profile?.phoneNumber || currentUser?.phoneNumber || ''
	);

	const contactLine = $derived.by(() => {
		const values = [
			currentUser?.email,
			currentUser?.profile?.phoneNumber || currentUser?.phoneNumber
		].filter((value): value is string => Boolean(value));
		return values.length > 0 ? values.join(' · ') : 'No contact details on file';
	});

	const memberSince = $derived(currentUser ? formatDate(currentUser.createdAt) : '—');
	const lastUpdated = $derived(currentUser ? formatDate(currentUser.updatedAt) : '—');

	const isDirty = $derived.by(() => {
		if (avatarFiles.length > 0) return true;
		const keys = Object.keys(form) as Array<keyof ProfileForm>;
		return keys.some((key) => form[key] !== baseline[key]);
	});

	const formErrors = $derived.by((): ProfileErrors => {
		if (!attempted) return {};
		const errors: ProfileErrors = {};

		if (role === 'supplier') {
			if (!form.companyName.trim()) errors.companyName = 'Company name is required.';
			if (!form.category.trim()) errors.category = 'Choose a material category.';
		} else {
			if (!form.fullName.trim()) errors.fullName = 'Full name is required.';
			if (role === 'expert' && !form.expertise.trim()) {
				errors.expertise = 'Choose your main expertise.';
			}
		}

		if (!emailLocked && form.email.trim() && !EMAIL_REGEX.test(form.email.trim())) {
			errors.email = 'Enter a valid email address.';
		}

		return errors;
	});

	const hasErrors = $derived(Object.keys(formErrors).length > 0);

	const saveErrorTitle = $derived(
		saveErrorStatus === 409
			? 'That email is already in use'
			: saveErrorStatus === 400
				? 'Check your profile details'
				: 'Could not save your profile'
	);

	const expertiseItems = $derived(selectItems(EXPERTISE_OPTIONS, form.expertise));
	const expertiseCollection = $derived(createListCollection({ items: expertiseItems }));
	const categoryItems = $derived(selectItems(SUPPLIER_CATEGORIES, form.category));
	const categoryCollection = $derived(createListCollection({ items: categoryItems }));

	// The (app) layout only mounts this page once auth is resolved.
	onMount(() => {
		const user = authState.user;
		if (!user) {
			isLoading = false;
			return;
		}
		form = formFromUser(user);
		void loadProfile();
	});

	async function loadProfile() {
		isLoading = true;
		loadError = '';
		loadErrorStatus = null;

		try {
			const user = await apiClient.getUserProfile();
			setAuthUser(user);
			form = formFromUser(user);
			attempted = false;
		} catch (error: unknown) {
			loadErrorStatus = error instanceof ApiError ? error.status : null;
			loadError = messageFor(
				error,
				'Could not refresh your profile. Showing the details saved in this session.'
			);
		} finally {
			isLoading = false;
		}
	}

	function buildPayload(): Parameters<typeof apiClient.updateUserProfile>[0] {
		const payload: Parameters<typeof apiClient.updateUserProfile>[0] = {
			fullName: form.fullName.trim(),
			location: form.location.trim()
		};

		if (role === 'expert') {
			payload.expertise = form.expertise.trim();
			payload.experience = form.experience.trim();
		} else if (role === 'supplier') {
			payload.companyName = form.companyName.trim();
			payload.category = form.category.trim();
			payload.experience = form.experience.trim();
		}

		if (!emailLocked) payload.email = form.email.trim();

		const avatar = avatarFiles[0];
		if (avatar) payload.avatar = avatar;

		return payload;
	}

	async function handleSave(event?: SubmitEvent) {
		event?.preventDefault();
		attempted = true;
		saveState = 'idle';
		saveError = '';
		saveErrorStatus = null;

		if (hasErrors || !currentUser) return;

		isSaving = true;

		try {
			const { user } = await apiClient.updateUserProfile(buildPayload());
			setAuthUser(user);
			form = formFromUser(user);
			avatarFiles = [];
			avatarError = '';
			attempted = false;
			saveState = 'success';
		} catch (error: unknown) {
			saveErrorStatus = error instanceof ApiError ? error.status : null;
			saveError = messageFor(error, 'Could not save your profile. Try again.');
			saveState = 'error';
		} finally {
			isSaving = false;
		}
	}

	function handleReset() {
		form = currentUser ? formFromUser(currentUser) : blankForm();
		avatarFiles = [];
		avatarError = '';
		attempted = false;
		saveState = 'idle';
		saveError = '';
		saveErrorStatus = null;
	}

	function handleAvatarReject(details: FileUploadFileRejectDetails) {
		const names = details.files
			.map(({ file }) => file.name)
			.filter(Boolean)
			.join(', ');
		avatarError = `Couldn't add ${names || 'that file'}. Use one JPG, PNG, GIF, WebP or SVG under 2 MB.`;
	}

	async function handleSignOut() {
		isSigningOut = true;
		try {
			await logout();
		} finally {
			await goto(resolve('/auth/login'));
			isSigningOut = false;
		}
	}
</script>

<svelte:head>
	<title>Profile · Gefifi</title>
</svelte:head>

<div class="mx-auto w-full max-w-5xl space-y-6">
	<header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
		<div class="min-w-0">
			<p class="eyebrow-mono">Account</p>
			<h1 class="display-md text-ink mt-1">Profile.</h1>
			<p class="body-sm text-muted-foreground mt-1">
				Keep your account and professional details current.
			</p>
		</div>
		{#if currentUser}
			<Button
				variant="outline"
				class="btn-secondary w-fit"
				onclick={handleSignOut}
				loading={isSigningOut}
				loadingText="Signing out"
			>
				<SignOutIcon aria-hidden="true" />
				Sign out
			</Button>
		{/if}
	</header>

	{#if isLoading || authState.isLoading}
		<div class="space-y-6" aria-busy="true">
			<Card>
				<CardBody class="flex items-center gap-4">
					<Skeleton class="size-16 shrink-0 rounded-full" />
					<div class="w-full space-y-2">
						<Skeleton class="h-5 w-48" />
						<Skeleton class="h-3 w-64" />
						<Skeleton class="h-5 w-36" />
					</div>
				</CardBody>
			</Card>
			<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
				<Card>
					<CardBody class="grid gap-4 sm:grid-cols-2">
						{#each skeletonRows as row (row)}
							<div class="space-y-2">
								<Skeleton class="h-3 w-24" />
								<Skeleton class="h-10 w-full" />
							</div>
						{/each}
					</CardBody>
				</Card>
				<Card>
					<CardBody class="space-y-3">
						<Skeleton class="h-3 w-20" />
						<Skeleton class="h-4 w-28" />
						<Skeleton class="h-3 w-20" />
						<Skeleton class="h-4 w-24" />
					</CardBody>
				</Card>
			</div>
		</div>
	{:else if !currentUser}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<UserCircleIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Sign in to view your profile</EmptyTitle>
				<EmptyDescription class="body-sm">
					Your account details appear here once you sign in.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/auth/login')}>Sign in</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else}
		{#if loadError}
			<Alert status="error">
				<AlertIndicator>
					<WarningCircleIcon aria-hidden="true" />
				</AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">Could not refresh your profile</AlertTitle>
					<AlertDescription class="body-sm">{loadError}</AlertDescription>
					<AlertActions>
						<Button
							size="sm"
							variant="outline"
							class="btn-secondary"
							onclick={() => void loadProfile()}
						>
							Retry
						</Button>
						{#if loadErrorStatus === 401}
							<Button size="sm" variant="link">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/auth/login')}>Sign in again</a>
								{/snippet}
							</Button>
						{/if}
					</AlertActions>
				</AlertContent>
			</Alert>
		{/if}

		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
			<div class="space-y-6">
				<Card>
					<CardBody class="flex flex-col gap-4 sm:flex-row sm:items-center">
						<Avatar size="xl">
							{#if currentUser.profile?.avatarUrl}
								<AvatarImage src={currentUser.profile.avatarUrl} alt={displayName} />
							{/if}
							<AvatarFallback>{initials(displayName)}</AvatarFallback>
						</Avatar>

						<div class="min-w-0 flex-1">
							<h2 class="display-sm text-ink break-words">{displayName}</h2>
							<p class="body-sm text-muted-foreground mt-1 break-words">{contactLine}</p>
							<div class="mt-2 flex flex-wrap items-center gap-2">
								<Badge variant="outline">{roleLabel(role)}</Badge>
								<Badge variant="secondary">Member since {memberSince}</Badge>
							</div>
						</div>
					</CardBody>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle class="display-sm">Profile details</CardTitle>
						<p class="caption text-muted-foreground mt-1">
							Fields marked required must be filled before saving.
						</p>
					</CardHeader>

					<CardBody class="space-y-4">
						{#if saveState === 'success'}
							<Alert status="success">
								<AlertIndicator>
									<CheckCircleIcon aria-hidden="true" />
								</AlertIndicator>
								<AlertContent>
									<AlertTitle class="body-sm-strong">Profile updated</AlertTitle>
									<AlertDescription class="body-sm">
										Your account now shows the latest details.
									</AlertDescription>
								</AlertContent>
							</Alert>
						{:else if saveState === 'error'}
							<Alert status="error">
								<AlertIndicator>
									<WarningCircleIcon aria-hidden="true" />
								</AlertIndicator>
								<AlertContent>
									<AlertTitle class="body-sm-strong">{saveErrorTitle}</AlertTitle>
									<AlertDescription class="body-sm">{saveError}</AlertDescription>
									{#if saveErrorStatus === 401}
										<AlertActions>
											<Button size="sm" variant="link">
												{#snippet asChild(props)}
													<a {...props()} href={resolve('/auth/login')}>Sign in again</a>
												{/snippet}
											</Button>
										</AlertActions>
									{/if}
								</AlertContent>
							</Alert>
						{/if}

						<form class="grid gap-4 sm:grid-cols-2" onsubmit={handleSave}>
							{#if role === 'supplier'}
								<Field invalid={!!formErrors.companyName}>
									<FieldLabel>
										Company name
										<FieldRequiredIndicator />
									</FieldLabel>
									<Input
										bind:value={form.companyName}
										autocomplete="organization"
										placeholder="e.g. Shree Cement Depot"
										aria-invalid={!!formErrors.companyName}
									/>
									{#if formErrors.companyName}
										<FieldErrorText>{formErrors.companyName}</FieldErrorText>
									{:else}
										<FieldHelperText>Customers see this name in the directory.</FieldHelperText>
									{/if}
								</Field>

								<Field>
									<FieldLabel>
										Contact person
										<span class="text-muted-foreground font-normal">(optional)</span>
									</FieldLabel>
									<Input
										bind:value={form.fullName}
										autocomplete="name"
										placeholder="Who should customers ask for?"
									/>
									<FieldHelperText>The person handling enquiries for this company.</FieldHelperText>
								</Field>

								<Field invalid={!!formErrors.category}>
									<FieldLabel>
										Material category
										<FieldRequiredIndicator />
									</FieldLabel>
									<Select
										class="w-full"
										collection={categoryCollection}
										value={[form.category]}
										onValueChange={(details) => {
											form.category = details.value[0] ?? '';
										}}
									>
										<SelectField
											placeholder="Choose a category"
											triggerProps={{ 'aria-label': 'Material category' }}
										/>
										<SelectDropdown>
											{#each categoryCollection.items as item (item.value)}
												<SelectOption {item}>{item.label}</SelectOption>
											{/each}
										</SelectDropdown>
									</Select>
									{#if formErrors.category}
										<FieldErrorText>{formErrors.category}</FieldErrorText>
									{:else}
										<FieldHelperText
											>Pick the closest match; you can refine it later.</FieldHelperText
										>
									{/if}
								</Field>
							{:else}
								<Field invalid={!!formErrors.fullName}>
									<FieldLabel>
										Full name
										<FieldRequiredIndicator />
									</FieldLabel>
									<Input
										bind:value={form.fullName}
										autocomplete="name"
										placeholder="Your full name"
										aria-invalid={!!formErrors.fullName}
									/>
									{#if formErrors.fullName}
										<FieldErrorText>{formErrors.fullName}</FieldErrorText>
									{:else}
										<FieldHelperText>This is the name shown across your workspace.</FieldHelperText>
									{/if}
								</Field>

								{#if role === 'expert'}
									<Field invalid={!!formErrors.expertise}>
										<FieldLabel>
											Main expertise
											<FieldRequiredIndicator />
										</FieldLabel>
										<Select
											class="w-full"
											collection={expertiseCollection}
											value={[form.expertise]}
											onValueChange={(details) => {
												form.expertise = details.value[0] ?? '';
											}}
										>
											<SelectField
												placeholder="Choose your expertise"
												triggerProps={{ 'aria-label': 'Main expertise' }}
											/>
											<SelectDropdown>
												{#each expertiseCollection.items as item (item.value)}
													<SelectOption {item}>{item.label}</SelectOption>
												{/each}
											</SelectDropdown>
										</Select>
										{#if formErrors.expertise}
											<FieldErrorText>{formErrors.expertise}</FieldErrorText>
										{:else}
											<FieldHelperText>Customers use this to find your trade.</FieldHelperText>
										{/if}
									</Field>
								{/if}
							{/if}

							{#if role === 'expert' || role === 'supplier'}
								<Field class="sm:col-span-2">
									<FieldLabel>
										Experience
										<span class="text-muted-foreground font-normal">(optional)</span>
									</FieldLabel>
									<Textarea
										bind:value={form.experience}
										rows={2}
										placeholder={role === 'expert'
											? 'e.g. 8 years in waterproofing and tiling'
											: 'e.g. 10 years supplying cement, steel, and aggregates'}
									/>
									<FieldHelperText>A short summary customers can scan.</FieldHelperText>
								</Field>
							{/if}

							<Field>
								<FieldLabel>
									Location
									<span class="text-muted-foreground font-normal">(optional)</span>
								</FieldLabel>
								<Input
									bind:value={form.location}
									autocomplete="address-level2"
									placeholder="Area, city"
								/>
								<FieldHelperText>Used for nearby requests and the directory.</FieldHelperText>
							</Field>

							<Field invalid={!!formErrors.email}>
								<FieldLabel>
									Email
									<span class="text-muted-foreground font-normal">
										{emailLocked ? '(managed by Google)' : '(optional)'}
									</span>
								</FieldLabel>
								<Input
									bind:value={form.email}
									type="email"
									autocomplete="email"
									placeholder="name@example.com"
									disabled={emailLocked}
									aria-invalid={!!formErrors.email}
								/>
								{#if formErrors.email}
									<FieldErrorText>{formErrors.email}</FieldErrorText>
								{:else}
									<FieldHelperText>
										{emailLocked
											? 'This email comes from your Google account and cannot be edited here.'
											: 'Used for account recovery. You can leave it blank.'}
									</FieldHelperText>
								{/if}
							</Field>

							<Field>
								<FieldLabel>Phone number</FieldLabel>
								<Input value={phoneDisplay} disabled placeholder="No phone number on file" />
								<FieldHelperText>
									{phoneDisplay
										? "The phone number verified at sign-in can't be changed here."
										: 'No phone number is linked to this account.'}
								</FieldHelperText>
							</Field>

							<div class="border-hairline border-t pt-4 sm:col-span-2">
								<FileUpload
									accept={AVATAR_ACCEPT}
									maxFiles={1}
									maxFileSize={MAX_AVATAR_BYTES}
									bind:acceptedFiles={avatarFiles}
									onFileReject={handleAvatarReject}
									disabled={isSaving}
									class="w-full"
								>
									<FileUploadHiddenInput />
									<FileUploadLabel class="body-sm-strong">
										Profile photo
										<span class="text-muted-foreground font-normal">(optional)</span>
									</FileUploadLabel>
									<FileUploadDropzone class="min-h-20 gap-1 p-3">
										<CameraIcon class="text-muted-foreground" size={20} aria-hidden="true" />
										<div>
											<p class="body-sm-strong text-ink">Add a profile photo</p>
											<p class="caption text-muted-foreground">
												JPG, PNG, GIF, WebP or SVG · up to 2 MB
											</p>
										</div>
									</FileUploadDropzone>
									<FileUploadItemGroup>
										<FileUploadItems />
									</FileUploadItemGroup>
								</FileUpload>
								{#if avatarError}
									<p class="caption text-danger-ink mt-2" role="alert">{avatarError}</p>
								{:else}
									<p class="caption text-muted-foreground mt-2">
										Leave empty to keep your current photo.
									</p>
								{/if}
							</div>

							<div
								class="border-hairline flex flex-col gap-3 border-t pt-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between"
							>
								<p class="caption text-muted-foreground">
									{isDirty ? 'Unsaved changes.' : 'No unsaved changes.'}
								</p>
								<div class="flex items-center gap-2">
									<Button
										type="button"
										variant="ghost"
										onclick={handleReset}
										disabled={!isDirty || isSaving}
									>
										Reset
									</Button>
									<Button
										type="submit"
										loading={isSaving}
										loadingText="Saving"
										disabled={!isDirty || isSaving || hasErrors}
									>
										Save changes
									</Button>
								</div>
							</div>
						</form>
					</CardBody>
				</Card>
			</div>

			<aside class="space-y-6">
				<Card>
					<CardHeader>
						<CardTitle class="body-sm-strong">Account</CardTitle>
					</CardHeader>
					<CardBody class="space-y-4">
						<div>
							<p class="eyebrow-mono">Role</p>
							<p class="body-sm mt-1">{roleLabel(role)}</p>
						</div>
						<div>
							<p class="eyebrow-mono">Member since</p>
							<p class="data-value mt-1">{memberSince}</p>
						</div>
						<div>
							<p class="eyebrow-mono">Last updated</p>
							<p class="data-value mt-1">{lastUpdated}</p>
						</div>
						{#if role === 'supplier' && currentUser.profile?.companyName}
							<div>
								<p class="eyebrow-mono">Company</p>
								<p class="body-sm mt-1 flex items-center gap-2">
									<BuildingsIcon
										class="text-muted-foreground shrink-0"
										size={14}
										aria-hidden="true"
									/>
									{currentUser.profile.companyName}
								</p>
							</div>
						{/if}
					</CardBody>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle class="body-sm-strong">Help and legal</CardTitle>
					</CardHeader>
					<CardBody class="grid gap-1">
						<a
							href={resolve('/help')}
							class="hover:bg-surface-subtle focus-visible:outline-mint -mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
						>
							<LifebuoyIcon class="text-muted-foreground" size={16} aria-hidden="true" />
							<span class="body-sm text-ink flex-1">Help centre</span>
							<ArrowRightIcon class="text-muted-foreground" size={14} aria-hidden="true" />
						</a>
						<a
							href={resolve('/privacy')}
							class="hover:bg-surface-subtle focus-visible:outline-mint -mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
						>
							<ShieldCheckIcon class="text-muted-foreground" size={16} aria-hidden="true" />
							<span class="body-sm text-ink flex-1">Privacy policy</span>
							<ArrowRightIcon class="text-muted-foreground" size={14} aria-hidden="true" />
						</a>
						<a
							href={resolve('/terms')}
							class="hover:bg-surface-subtle focus-visible:outline-mint -mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
						>
							<FileTextIcon class="text-muted-foreground" size={16} aria-hidden="true" />
							<span class="body-sm text-ink flex-1">Terms of service</span>
							<ArrowRightIcon class="text-muted-foreground" size={14} aria-hidden="true" />
						</a>
					</CardBody>
				</Card>

				<Card size="sm">
					<CardBody class="flex items-start gap-3">
						<PhoneIcon class="text-muted-foreground mt-0.5 shrink-0" size={16} aria-hidden="true" />
						<p class="caption text-muted-foreground">
							{#if emailLocked}
								Your Google email is managed by your sign-in provider. A phone number added
								during onboarding is a contact detail, not verified by Google.
							{:else if phoneDisplay}
								Your verified phone number stays read-only. Use the email field for an additional
								contact.
							{:else}
								This account has no phone number linked. Add an optional email for another contact.
							{/if}
						</p>
					</CardBody>
				</Card>
			</aside>
		</div>
	{/if}
</div>
