<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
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
	import { Card, CardBody } from '@moduix/svelte-tailwind/card';
	import {
		Dialog,
		DialogBackdrop,
		DialogBody,
		DialogCloseIcon,
		DialogCloseTrigger,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogPositioner,
		DialogTitle
	} from '@moduix/svelte-tailwind/dialog';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import { Field, FieldHelperText, FieldLabel } from '@moduix/svelte-tailwind/field';
	import {
		InputGroup,
		InputGroupAddon,
		InputGroupInput,
		InputGroupText
	} from '@moduix/svelte-tailwind/input-group';
	import {
		Select,
		SelectDropdown,
		SelectField,
		SelectOption,
		createListCollection
	} from '@moduix/svelte-tailwind/select';
	import {
		SegmentGroup,
		SegmentGroupIndicator,
		SegmentGroupItem,
		SegmentGroupItemHiddenInput,
		SegmentGroupItemText
	} from '@moduix/svelte-tailwind/segment-group';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import {
		ArrowLeftIcon,
		BriefcaseIcon,
		ChatCircleTextIcon,
		CheckCircleIcon,
		MagnifyingGlassIcon,
		MapPinIcon,
		PaperPlaneTiltIcon,
		TruckIcon,
		UsersThreeIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import apiClient, { ApiError } from '$lib/api';
	import { authState } from '$lib/states/auth.svelte';
	import type { AuthUser } from '$lib/types';

	type RoleFilter = 'all' | 'expert' | 'supplier';
	type Provider = AuthUser & { userType: 'expert' | 'supplier' };
	type CategoryItem = { label: string; value: string };

	function readRole(value: string | null): RoleFilter {
		return value === 'expert' || value === 'supplier' ? value : 'all';
	}

	function messageFor(error: unknown, fallback: string): string {
		if (error instanceof ApiError) return error.data?.message || error.message || fallback;
		if (error instanceof Error) return error.message || fallback;
		return fallback;
	}

	function displayName(provider: AuthUser): string {
		const profile = provider.profile;
		if (provider.userType === 'supplier') {
			return profile?.companyName?.trim() || profile?.fullName?.trim() || 'Supplier';
		}
		return profile?.fullName?.trim() || profile?.companyName?.trim() || 'Expert';
	}

	function categoryOf(provider: AuthUser): string {
		const value =
			provider.userType === 'expert' ? provider.profile?.expertise : provider.profile?.category;
		return value?.trim() ?? '';
	}

	function roleLabel(provider: AuthUser): string {
		return provider.userType === 'supplier' ? 'Supplier' : 'Expert';
	}

	function initials(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return '?';
		return parts
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('');
	}

	let currentUser = $derived(authState.user);
	const isCustomer = $derived(currentUser?.userType === 'customer');
	const inviteRequestId = $derived((page.url.searchParams.get('request-id') ?? '').trim());
	const inviteMode = $derived(inviteRequestId.length > 0);
	const inviteRole = $derived<'expert' | 'supplier'>(
		page.url.searchParams.get('type') === 'supplier' ? 'supplier' : 'expert'
	);
	const inviteRequestType = $derived(inviteRole === 'supplier' ? 'material' : 'work');

	let roleFilter = $state<RoleFilter>(
		(page.url.searchParams.get('request-id') ?? '').trim()
			? page.url.searchParams.get('type') === 'supplier'
				? 'supplier'
				: 'expert'
			: readRole(page.url.searchParams.get('type'))
	);
	let searchTerm = $state(page.url.searchParams.get('q') ?? '');
	let categoryFilter = $state('all');

	let providers = $state<Provider[]>([]);
	let isLoading = $state(true);
	let loadErrorMessage = $state('');
	let errorStatus = $state<number | null>(null);

	const showLoading = $derived(authState.isLoading || isLoading);

	let messageOpen = $state(false);
	let messageTarget = $state<AuthUser | null>(null);
	let messageText = $state('');
	let messageError = $state('');
	let isSending = $state(false);

	let invitingId = $state<string | null>(null);
	let invitedIds = $state<string[]>([]);
	const skeletonRows = Array.from({ length: 6 }, (_, index) => index);

	// The (app) layout only mounts this page once auth is resolved.
	onMount(() => {
		if (authState.user?.userType === 'customer') {
			void loadProviders();
		}
	});

	async function loadProviders() {
		isLoading = true;
		loadErrorMessage = '';
		errorStatus = null;

		try {
			const [experts, suppliers] = await Promise.all([
				apiClient.getExperts(),
				apiClient.getSuppliers()
			]);
			const currentId = currentUser?.id;

			providers = [...experts, ...suppliers]
				.filter(
					(provider): provider is Provider =>
						provider.userType === 'expert' || provider.userType === 'supplier'
				)
				.filter((provider) => provider.id !== currentId);
		} catch (error: unknown) {
			errorStatus = error instanceof ApiError ? error.status : null;
			loadErrorMessage = messageFor(error, 'Could not load the professional directory.');
		} finally {
			isLoading = false;
		}
	}

	function categoriesFor(role: RoleFilter): string[] {
		const values: string[] = [];
		for (const provider of providers) {
			if (inviteMode && provider.userType !== inviteRole) continue;
			if (role !== 'all' && provider.userType !== role) continue;
			const value = categoryOf(provider);
			if (value && !values.includes(value)) values.push(value);
		}
		return values.sort((a, b) => a.localeCompare(b));
	}

	const categoryValues = $derived(categoriesFor(roleFilter));

	const categoryItems = $derived.by((): CategoryItem[] => [
		{ label: 'All categories', value: 'all' },
		...categoryValues.map((value) => ({ label: value, value }))
	]);

	const categoryCollection = $derived(createListCollection({ items: categoryItems }));

	const filteredProviders = $derived.by((): Provider[] => {
		const terms = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);

		return providers
			.filter((provider) => {
				if (inviteMode && provider.userType !== inviteRole) return false;
				if (roleFilter !== 'all' && provider.userType !== roleFilter) return false;

				const category = categoryOf(provider);
				if (categoryFilter !== 'all' && category !== categoryFilter) return false;

				if (terms.length === 0) return true;

				const haystack = [
					displayName(provider),
					provider.profile?.companyName ?? '',
					provider.profile?.fullName ?? '',
					category,
					provider.profile?.location ?? '',
					provider.profile?.experience ?? ''
				]
					.join(' ')
					.toLowerCase();

				return terms.every((term) => haystack.includes(term));
			})
			.sort((a, b) => displayName(a).localeCompare(displayName(b)));
	});

	const hasFilters = $derived(
		searchTerm.trim() !== '' || roleFilter !== 'all' || categoryFilter !== 'all'
	);

	function setRoleFilter(next: RoleFilter) {
		roleFilter = next;
		if (categoryFilter !== 'all' && !categoriesFor(next).includes(categoryFilter)) {
			categoryFilter = 'all';
		}
	}

	function clearFilters() {
		searchTerm = '';
		setRoleFilter('all');
		categoryFilter = 'all';
	}

	function openMessage(provider: AuthUser) {
		messageTarget = provider;
		messageText = '';
		messageError = '';
		messageOpen = true;
	}

	async function sendMessage() {
		if (!messageTarget || isSending) return;

		isSending = true;
		messageError = '';

		try {
			const result = await apiClient.sendInterest({
				targetUserId: messageTarget.id,
				...(messageText.trim()
					? { initialMessageContent: messageText.trim() }
					: { predefinedMessageKey: 'CUSTOMER_INTEREST_IN_PROVIDER' })
			});

			messageOpen = false;
			await goto(result?.chatId ? resolve(`/chat/${result.chatId}`) : resolve('/chat'));
		} catch (error: unknown) {
			messageError = messageFor(error, 'Could not start the chat. Try again.');
		} finally {
			isSending = false;
		}
	}

	async function inviteProvider(provider: AuthUser) {
		if (!inviteMode || !inviteRequestId || invitingId || invitedIds.includes(provider.id)) return;

		invitingId = provider.id;

		try {
			if (provider.userType === 'expert') {
				await apiClient.inviteToWorkRequest(inviteRequestId, {
					userIds: [provider.id],
					userType: 'expert'
				});
			} else {
				await apiClient.inviteToMaterialRequest(inviteRequestId, {
					userIds: [provider.id]
				});
			}

			invitedIds = [...invitedIds, provider.id];
			toast.success('Invitation sent', {
				description: `${displayName(provider)} will see this request in their opportunities.`
			});
		} catch (error: unknown) {
			toast.error('Could not send the invitation', {
				description: messageFor(error, 'Check the request status and try again.')
			});
		} finally {
			invitingId = null;
		}
	}
</script>

<svelte:head>
	<title>Find professionals · Gefifi</title>
</svelte:head>

<div class="space-y-6">
	<header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
		<div class="min-w-0">
			<p class="eyebrow-mono">{inviteMode ? 'Invite' : 'Directory'}</p>
			<h1 class="display-md text-ink mt-1">
				{inviteMode
					? `Invite ${inviteRole === 'supplier' ? 'suppliers' : 'experts'}.`
					: 'Find professionals.'}
			</h1>
			<p class="body-sm text-muted-foreground mt-1 max-w-2xl">
				{inviteMode
					? `Invite ${inviteRole === 'supplier' ? 'suppliers' : 'experts'} to quote on this request. They will see it in their opportunities and can express interest.`
					: "Browse experts and suppliers by trade, category, and location. Details come from each provider's profile."}
			</p>
		</div>
		{#if inviteMode && inviteRequestId}
			<Button size="sm" variant="outline" class="btn-secondary shrink-0">
				{#snippet asChild(props)}
					<a
						{...props()}
						href={resolve(`/requests/${inviteRequestId}?type=${inviteRequestType}` as '/requests')}
					>
						<ArrowLeftIcon aria-hidden="true" />
						Open request
					</a>
				{/snippet}
			</Button>
		{:else if isCustomer && !showLoading && !loadErrorMessage}
			<p class="caption text-muted-foreground shrink-0" aria-live="polite">
				{filteredProviders.length} of {providers.length} shown
			</p>
		{/if}
	</header>

	{#if isCustomer && !showLoading && !loadErrorMessage}
		<div class="border-hairline bg-surface rounded-lg border p-3">
			<div class="flex flex-col gap-3 lg:flex-row lg:items-center">
				<InputGroup size="sm" class="w-full lg:max-w-sm">
					<InputGroupAddon align="inline">
						<InputGroupText>
							<MagnifyingGlassIcon aria-hidden="true" />
						</InputGroupText>
					</InputGroupAddon>
					<InputGroupInput
						bind:value={searchTerm}
						placeholder="Search name, company, trade, location"
						aria-label="Search professionals"
						autocomplete="off"
					/>
				</InputGroup>

				<div class="flex flex-wrap items-center gap-2 lg:ml-auto">
					{#if !inviteMode}
						<span class="eyebrow-mono">Role</span>
						<SegmentGroup
							size="sm"
							value={roleFilter}
							aria-label="Filter by role"
							onValueChange={(details) => {
								if (details.value) setRoleFilter(details.value as RoleFilter);
							}}
						>
							<SegmentGroupIndicator />
							<SegmentGroupItem value="all">
								<SegmentGroupItemHiddenInput />
								<SegmentGroupItemText>All</SegmentGroupItemText>
							</SegmentGroupItem>
							<SegmentGroupItem value="expert">
								<SegmentGroupItemHiddenInput />
								<SegmentGroupItemText>Experts</SegmentGroupItemText>
							</SegmentGroupItem>
							<SegmentGroupItem value="supplier">
								<SegmentGroupItemHiddenInput />
								<SegmentGroupItemText>Suppliers</SegmentGroupItemText>
							</SegmentGroupItem>
						</SegmentGroup>
					{/if}

					{#if categoryValues.length > 0}
						<Select
							class="w-full sm:w-52"
							collection={categoryCollection}
							value={[categoryFilter]}
							onValueChange={(details) => {
								categoryFilter = details.value[0] ?? 'all';
							}}
						>
							<SelectField
								placeholder="All categories"
								triggerProps={{ 'aria-label': 'Filter by category' }}
							/>
							<SelectDropdown>
								{#each categoryCollection.items as item (item.value)}
									<SelectOption {item}>{item.label}</SelectOption>
								{/each}
							</SelectDropdown>
						</Select>
					{/if}
				</div>
			</div>
		</div>
	{/if}

	{#if !isCustomer}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<UsersThreeIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">The directory is for customers</EmptyTitle>
				<EmptyDescription class="body-sm">
					Experts and suppliers find work from the opportunities page. This directory is where
					customers browse providers.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/home')}>Back to home</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else if showLoading}
		<div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
			{#each skeletonRows as row (row)}
				<Card size="sm">
					<CardBody class="flex flex-col gap-4">
						<div class="flex items-start gap-3">
							<Skeleton class="size-10 rounded-full" />
							<div class="flex-1 space-y-2">
								<Skeleton class="h-4 w-40" />
								<Skeleton class="h-3 w-24" />
							</div>
						</div>
						<div class="space-y-2">
							<Skeleton class="h-3 w-32" />
							<Skeleton class="h-3 w-48" />
						</div>
						<Skeleton class="h-8 w-28" />
					</CardBody>
				</Card>
			{/each}
		</div>
	{:else if loadErrorMessage}
		<Alert status="error">
			<AlertIndicator>
				<WarningCircleIcon aria-hidden="true" />
			</AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Could not load the directory</AlertTitle>
				<AlertDescription class="body-sm">{loadErrorMessage}</AlertDescription>
				<AlertActions>
					<Button
						size="sm"
						variant="outline"
						class="btn-secondary"
						onclick={() => void loadProviders()}
					>
						Retry
					</Button>
					{#if errorStatus === 401}
						<Button size="sm" variant="link">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/auth/login')}>Sign in again</a>
							{/snippet}
						</Button>
					{/if}
				</AlertActions>
			</AlertContent>
		</Alert>
	{:else if filteredProviders.length === 0}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<UsersThreeIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">
					{hasFilters ? 'No professionals match these filters' : 'No professionals yet'}
				</EmptyTitle>
				<EmptyDescription class="body-sm">
					{hasFilters
						? 'Try a different search term, role, or category.'
						: 'Providers appear here after they complete their profile.'}
				</EmptyDescription>
			</EmptyContent>
			{#if hasFilters}
				<EmptyActions>
					<Button size="sm" variant="outline" class="btn-secondary" onclick={clearFilters}>
						Clear search and filters
					</Button>
				</EmptyActions>
			{/if}
		</Empty>
	{:else}
		<ul class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
			{#each filteredProviders as provider (provider.id)}
				<li>
					<Card size="sm" class="h-full">
						<CardBody class="flex h-full flex-col gap-4">
							<div class="flex items-start gap-3">
								<Avatar size="md">
									{#if provider.profile?.avatarUrl}
										<AvatarImage src={provider.profile.avatarUrl} alt={displayName(provider)} />
									{/if}
									<AvatarFallback>{initials(displayName(provider))}</AvatarFallback>
								</Avatar>

								<div class="min-w-0 flex-1">
									<p class="body-sm-strong text-ink break-words">{displayName(provider)}</p>
									<div class="mt-1 flex flex-wrap items-center gap-2">
										<Badge variant="outline" size="sm" class="gap-1">
											{#if provider.userType === 'supplier'}
												<TruckIcon size={12} aria-hidden="true" />
											{:else}
												<WrenchIcon size={12} aria-hidden="true" />
											{/if}
											{roleLabel(provider)}
										</Badge>
										{#if categoryOf(provider)}
											<span class="caption text-muted-foreground">{categoryOf(provider)}</span>
										{/if}
									</div>
								</div>
							</div>

							{#if provider.profile?.location || provider.profile?.experience}
								<dl class="grid gap-2">
									{#if provider.profile?.location}
										<div class="flex items-start gap-2">
											<MapPinIcon
												class="text-muted-foreground mt-0.5 shrink-0"
												size={14}
												aria-hidden="true"
											/>
											<div class="min-w-0">
												<dt class="sr-only">Location</dt>
												<dd class="body-sm text-ink truncate">{provider.profile.location}</dd>
											</div>
										</div>
									{/if}
									{#if provider.profile?.experience}
										<div class="flex items-start gap-2">
											<BriefcaseIcon
												class="text-muted-foreground mt-0.5 shrink-0"
												size={14}
												aria-hidden="true"
											/>
											<div class="min-w-0">
												<dt class="sr-only">Experience</dt>
												<dd class="body-sm text-ink">{provider.profile.experience}</dd>
											</div>
										</div>
									{/if}
								</dl>
							{/if}

							<div class="mt-auto flex items-center justify-end pt-1">
								{#if inviteMode}
									<Button
										size="sm"
										variant={invitedIds.includes(provider.id) ? 'outline' : 'default'}
										class={invitedIds.includes(provider.id) ? 'btn-secondary' : ''}
										disabled={invitingId === provider.id || invitedIds.includes(provider.id)}
										onclick={() => void inviteProvider(provider)}
									>
										{#if invitedIds.includes(provider.id)}
											<CheckCircleIcon aria-hidden="true" />
											Invited
										{:else if invitingId === provider.id}
											Inviting…
										{:else}
											<PaperPlaneTiltIcon aria-hidden="true" />
											Invite
										{/if}
									</Button>
								{:else}
									<Button
										size="sm"
										variant="outline"
										class="btn-secondary"
										onclick={() => openMessage(provider)}
									>
										<ChatCircleTextIcon aria-hidden="true" />
										Message
									</Button>
								{/if}
							</div>
						</CardBody>
					</Card>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<Dialog bind:open={messageOpen}>
	<DialogBackdrop />
	<DialogPositioner>
		<DialogContent size="sm">
			<DialogHeader>
				<DialogTitle class="display-sm">
					{messageTarget ? `Message ${displayName(messageTarget)}` : 'Start a chat'}
				</DialogTitle>
				<DialogCloseIcon />
				<DialogDescription class="body-sm">
					{messageTarget
						? `This opens a chat with ${displayName(messageTarget)} in your Chats list.`
						: 'Choose a professional to start a chat.'}
				</DialogDescription>
			</DialogHeader>

			<DialogBody class="grid gap-4">
				<Field>
					<FieldLabel>
						Message
						<span class="text-muted-foreground font-normal">(optional)</span>
					</FieldLabel>
					<Textarea
						bind:value={messageText}
						rows={4}
						placeholder={messageTarget
							? `Tell ${displayName(messageTarget)} what you need…`
							: 'Describe what you need…'}
					/>
					<FieldHelperText>Leave it blank to send a short introduction.</FieldHelperText>
				</Field>

				{#if messageError}
					<Alert status="error">
						<AlertIndicator>
							<WarningCircleIcon aria-hidden="true" />
						</AlertIndicator>
						<AlertContent>
							<AlertTitle class="body-sm-strong">Could not start the chat</AlertTitle>
							<AlertDescription class="body-sm">{messageError}</AlertDescription>
						</AlertContent>
					</Alert>
				{/if}
			</DialogBody>

			<DialogFooter>
				<DialogCloseTrigger>
					{#snippet asChild(props)}
						<Button {...props()} variant="outline" class="btn-secondary">Cancel</Button>
					{/snippet}
				</DialogCloseTrigger>
				<Button onclick={sendMessage} loading={isSending} loadingText="Starting chat">
					<ChatCircleTextIcon aria-hidden="true" />
					Start chat
				</Button>
			</DialogFooter>
		</DialogContent>
	</DialogPositioner>
</Dialog>
