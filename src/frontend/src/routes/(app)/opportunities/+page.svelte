<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		Alert,
		AlertActions,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Badge, type BadgeVariant } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Card, CardBody } from '@moduix/svelte-tailwind/card';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import {
		SegmentGroup,
		SegmentGroupIndicator,
		SegmentGroupItem,
		SegmentGroupItemHiddenInput,
		SegmentGroupItemText
	} from '@moduix/svelte-tailwind/segment-group';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import {
		Table,
		TableBody,
		TableCell,
		TableColumnHeader,
		TableHeader,
		TableRow,
		TableScrollArea
	} from '@moduix/svelte-tailwind/table';
	import { Tabs, TabsIndicator, TabsList, TabsTrigger } from '@moduix/svelte-tailwind/tabs';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import {
		ArrowRightIcon,
		CheckCircleIcon,
		CompassIcon,
		MapPinIcon,
		PaperPlaneTiltIcon,
		SparkleIcon,
		WarningCircleIcon
	} from 'phosphor-svelte';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import apiClient, { ApiError } from '$lib/api';
	import { formatDate, formatMoney, formatRelativeTime, formatStatus } from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import type { MaterialRequest, WorkRequest } from '$lib/types';
	import { coarseLocation } from '$lib/utils/location';

	type RequestType = 'work' | 'material';

	type OpportunityRequest =
		| (WorkRequest & { requestType: 'work' })
		| (MaterialRequest & { requestType: 'material' });

	type OpportunityRow = {
		key: string;
		id: string;
		type: RequestType;
		title: string;
		location: string;
		value: string;
		status: string;
		updated: string;
		expires?: string;
		customerId: string;
		interested: boolean;
	};

	type StatusOption = {
		value: string;
		label: string;
	};

	// These mirror the statuses the interest route accepts. A request that the
	// backend will not accept interest for must not appear in the feed.
	const WORK_DISCOVERY_STATUSES = ['open', 'in_discussion', 'awaiting_quotes'];
	const MATERIAL_DISCOVERY_STATUSES = ['open', 'quoting'];
	const KNOWN_STATUSES = ['open', 'in_discussion', 'awaiting_quotes', 'quoting'] satisfies string[];

	let currentUser = $derived(authState.user);
	const isCustomer = $derived(currentUser?.userType === 'customer');
	const isExpert = $derived(currentUser?.userType === 'expert');
	const isSupplier = $derived(currentUser?.userType === 'supplier');

	let workRequests = $state<WorkRequest[]>([]);
	let materialRequests = $state<MaterialRequest[]>([]);
	let isLoading = $state(true);
	let errorMessage = $state('');
	let errorStatus = $state<number | null>(null);
	let interestPendingKey = $state('');
	let interestedKeys = $state<Record<string, true>>({});

	const initialTab: RequestType = (() => {
		const fromUrl = page.url.searchParams.get('tab');
		if (fromUrl === 'work' || fromUrl === 'material') return fromUrl;
		return authState.user?.userType === 'supplier' ? 'material' : 'work';
	})();

	let activeTab = $state<RequestType>(initialTab);
	let statusFilter = $state<string>(parseStatus(page.url.searchParams.get('status')));

	const allowedStatuses = $derived.by((): string[] => {
		if (activeTab === 'work') return isExpert ? WORK_DISCOVERY_STATUSES : ['open'];
		return isSupplier ? MATERIAL_DISCOVERY_STATUSES : ['open'];
	});

	const canExpressInterest = $derived(
		(activeTab === 'work' && isExpert) || (activeTab === 'material' && isSupplier)
	);

	const statusOptions = $derived.by((): StatusOption[] => [
		{ value: 'all', label: 'All' },
		...allowedStatuses.map((status) => ({ value: status, label: formatStatus(status) }))
	]);

	const tabCounts = $derived.by(
		(): Record<RequestType, number> => ({
			work: workRequests.filter((request) =>
				(isExpert ? WORK_DISCOVERY_STATUSES : ['open']).includes(request.status)
			).length,
			material: materialRequests.filter((request) =>
				(isSupplier ? MATERIAL_DISCOVERY_STATUSES : ['open']).includes(request.status)
			).length
		})
	);

	const rows = $derived.by((): OpportunityRow[] => {
		const user = currentUser;
		if (!user) return [];

		const requests: OpportunityRequest[] =
			activeTab === 'work'
				? workRequests.map((request) => ({ ...request, requestType: 'work' as const }))
				: materialRequests.map((request) => ({ ...request, requestType: 'material' as const }));

		return requests
			.filter((request) => allowedStatuses.includes(request.status))
			.filter((request) => statusFilter === 'all' || request.status === statusFilter)
			.sort((a, b) => requestTime(b) - requestTime(a))
			.map((request) => {
				const key = `${request.requestType}:${request.id}`;
				const alreadyInterested =
					request.requestType === 'work'
						? Boolean(request.interestedExperts?.includes(user.id))
						: Boolean(request.interestedSuppliers?.includes(user.id));
				const hasRelationship =
					request.requestType === 'work'
						? alreadyInterested || Boolean(request.invitedExperts?.includes(user.id))
						: alreadyInterested || Boolean(request.invitedSuppliers?.includes(user.id));

				const rawLocation =
					request.requestType === 'work' ? request.location : request.deliveryLocation;

				return {
					key,
					id: request.id,
					type: request.requestType,
					title: request.title || 'Untitled request',
					location: hasRelationship
						? rawLocation
						: coarseLocation(rawLocation) || 'Location shared after interest',
					value:
						request.requestType === 'work'
							? formatMoney(request.expectedCost)
							: itemCount(request.items),
					status: request.status,
					updated: request.updatedAt || request.createdAt,
					expires: request.expirationDate,
					customerId: request.customerId,
					interested: alreadyInterested || Boolean(interestedKeys[key])
				};
			});
	});

	const agentPrompt = $derived(
		isSupplier
			? 'Find open material requests I can quote for.'
			: isExpert
				? 'Find open work requests I can quote for.'
				: 'Find professionals for my project.'
	);

	let loadedSessionKey = '';

	// The (app) layout mounts this page after the session is restored, so an
	// effect covers direct loads and refreshes. URL sync does not refetch
	// because the loaded-session guard stays set.
	$effect(() => {
		const user = authState.user;
		const token = authState.token;

		if (!user) {
			loadedSessionKey = '';
			return;
		}

		const sessionKey = `${user.id}:${user.userType}`;
		if (loadedSessionKey === sessionKey) return;
		loadedSessionKey = sessionKey;

		if (user.userType === 'customer') {
			workRequests = [];
			materialRequests = [];
			errorMessage = '';
			errorStatus = null;
			isLoading = false;
			return;
		}

		if (!token) {
			isLoading = false;
			errorStatus = 401;
			errorMessage = 'Sign in again to browse opportunities.';
			return;
		}

		void fetchOpportunities();
	});

	function parseStatus(value: string | null | undefined): string {
		return value && KNOWN_STATUSES.includes(value) ? value : 'all';
	}

	function timeOf(value: string | undefined): number {
		if (!value) return 0;
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function requestTime(request: OpportunityRequest): number {
		return timeOf(request.updatedAt || request.createdAt);
	}

	function itemCount(items: MaterialRequest['items'] | undefined): string {
		const count = items?.length ?? 0;
		return `${count} ${count === 1 ? 'item' : 'items'}`;
	}

	function requestStatusVariant(status: string): BadgeVariant {
		const variants: Record<string, BadgeVariant> = {
			open: 'info',
			in_discussion: 'warning',
			awaiting_quotes: 'warning',
			quoting: 'warning',
			in_progress: 'success',
			contracted: 'success',
			ordered: 'success',
			completed: 'success',
			disputed: 'destructive',
			closed: 'outline',
			cancelled: 'outline',
			expired: 'outline'
		};
		return variants[status] ?? 'outline';
	}

	function syncUrl(): void {
		const params = new URLSearchParams();
		params.set('tab', activeTab);
		if (statusFilter !== 'all') params.set('status', statusFilter);

		// Resolve the route so the URL keeps working under a base path.
		void goto(resolve(`/opportunities?${params.toString()}` as '/opportunities'), {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
	}

	function handleTabChange(value: string | null): void {
		activeTab = value === 'material' ? 'material' : 'work';
		if (!statusOptions.some((option) => option.value === statusFilter)) {
			statusFilter = 'all';
		}
		syncUrl();
	}

	function handleStatusChange(value: string | null): void {
		statusFilter = parseStatus(value);
		syncUrl();
	}

	function clearFilters(): void {
		statusFilter = 'all';
		syncUrl();
	}

	async function fetchOpportunities(): Promise<void> {
		const user = authState.user;
		if (!user || user.userType === 'customer') {
			isLoading = false;
			return;
		}

		isLoading = true;
		errorMessage = '';
		errorStatus = null;

		try {
			const [work, material] = (await Promise.all([
				apiClient.getWorkRequests(),
				apiClient.getMaterialRequests()
			])) as [WorkRequest[], MaterialRequest[]];

			workRequests = work;
			materialRequests = material;
		} catch (error: unknown) {
			console.error('Failed to load opportunities:', error);

			if (error instanceof ApiError) {
				errorStatus = error.status;
				errorMessage =
					error.status === 401
						? 'Your session has expired. Sign in again to browse opportunities.'
						: error.message;
			} else {
				errorMessage = error instanceof Error ? error.message : 'Failed to load opportunities.';
			}
		} finally {
			isLoading = false;
		}
	}

	async function refreshOpportunity(row: OpportunityRow): Promise<void> {
		try {
			if (row.type === 'work') {
				const updated = (await apiClient.getWorkRequestById(row.id)) as WorkRequest;
				workRequests = workRequests.map((request) => (request.id === row.id ? updated : request));
			} else {
				const updated = (await apiClient.getMaterialRequestById(row.id)) as MaterialRequest;
				materialRequests = materialRequests.map((request) =>
					request.id === row.id ? updated : request
				);
			}
		} catch (error: unknown) {
			// The interest itself succeeded; keep the row and try again on reload.
			console.warn('Could not refresh the opportunity after interest:', error);
		}
	}

	async function expressInterest(row: OpportunityRow): Promise<void> {
		if (!currentUser || !canExpressInterest || row.interested || interestPendingKey) return;

		interestPendingKey = row.key;

		try {
			const response = await apiClient.sendInterest({
				targetUserId: row.customerId,
				...(row.type === 'work' ? { workRequestId: row.id } : { materialRequestId: row.id }),
				predefinedMessageKey:
					row.type === 'work'
						? 'PROVIDER_INTEREST_IN_WORK_REQUEST'
						: 'SUPPLIER_INTEREST_IN_MATERIAL_REQUEST'
			});

			interestedKeys = { ...interestedKeys, [row.key]: true };
			void refreshOpportunity(row);

			const chatId = response?.chatId;
			toast.success('Interest sent', {
				description: 'The customer can reply in chat.',
				action: chatId
					? { label: 'Open chat', onClick: () => void goto(resolve(`/chat/${chatId}`)) }
					: undefined
			});
		} catch (error: unknown) {
			if (error instanceof ApiError && error.status === 409) {
				interestedKeys = { ...interestedKeys, [row.key]: true };
				toast.info('Already interested', {
					description: 'You have already contacted this customer about this request.'
				});
			} else if (error instanceof ApiError && error.status === 401) {
				toast.error('Session expired', { description: 'Sign in again to send interest.' });
			} else {
				toast.error('Could not send interest', {
					description: error instanceof Error ? error.message : 'Try again in a moment.'
				});
			}
		} finally {
			interestPendingKey = '';
		}
	}
</script>

{#snippet cardSkeleton(rowsToShow: number)}
	<div class="space-y-2 md:hidden">
		{#each [...Array(rowsToShow).keys()] as rowKey (rowKey)}
			<Card size="sm">
				<CardBody class="space-y-2">
					<div class="flex items-start justify-between gap-3">
						<Skeleton class="h-4 w-2/3" />
						<Skeleton class="h-7 w-14 shrink-0" />
					</div>
					<div class="flex flex-wrap items-center gap-2">
						<Skeleton class="h-4 w-16" />
						<Skeleton class="h-4 w-24" />
					</div>
					<div class="border-hairline grid grid-cols-2 gap-3 border-t pt-2">
						<Skeleton class="h-3 w-20" />
						<Skeleton class="h-3 w-16" />
					</div>
				</CardBody>
			</Card>
		{/each}
	</div>
{/snippet}

{#snippet tableSkeleton()}
	<div class="border-hairline bg-surface hidden overflow-hidden rounded-lg border md:block">
		<div class="border-hairline bg-surface-subtle h-9 border-b"></div>
		{#each [...Array(6).keys()] as rowKey (rowKey)}
			<div class="border-hairline flex items-center gap-4 border-b px-3 py-2 last:border-b-0">
				<Skeleton class="h-4 flex-1" />
				<Skeleton class="h-5 w-14 shrink-0" />
				<Skeleton class="h-5 w-20 shrink-0" />
				<Skeleton class="h-4 w-16 shrink-0" />
			</div>
		{/each}
	</div>
{/snippet}

<svelte:head>
	<title>Opportunities · Gefifi</title>
</svelte:head>

<div class="space-y-6">
	<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
		<div class="min-w-0">
			<p class="eyebrow-mono">
				{#if isCustomer}
					Customer workspace
				{:else if isLoading}
					Provider feed
				{:else}
					Provider feed · {tabCounts[activeTab]}
					{tabCounts[activeTab] === 1 ? 'opportunity' : 'opportunities'}
				{/if}
			</p>
			<h1 class="display-md text-ink mt-1">Opportunities.</h1>
			<p class="body-sm text-muted-foreground mt-1">
				{#if isCustomer}
					Opportunities is the provider feed. Your posted requests and their quotes live in the
					customer workspace.
				{:else}
					Open work and material requests from customers. Express interest to start a conversation.
				{/if}
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<Button
				variant="outline"
				class="btn-secondary"
				onclick={() => openAgent({ surface: 'opportunity' }, agentPrompt)}
			>
				<SparkleIcon aria-hidden="true" />
				Ask Gefifi
			</Button>
		</div>
	</header>

	{#if isCustomer}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<CompassIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Opportunities is a provider feed</EmptyTitle>
				<EmptyDescription class="body-sm">
					Expert and supplier accounts browse open requests here. Your requests, quotes, and
					contracts are in the customer workspace.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>
							<ArrowRightIcon aria-hidden="true" />
							Go to Requests
						</a>
					{/snippet}
				</Button>
				<Button size="sm" variant="link" onclick={() => openAgent({ surface: 'opportunity' })}>
					Ask Gefifi
				</Button>
			</EmptyActions>
		</Empty>
	{:else}
		<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
			<Tabs
				value={activeTab}
				onValueChange={(details) => handleTabChange(details.value)}
				size="sm"
				variant="line"
				aria-label="Opportunity type"
			>
				<TabsList>
					<TabsIndicator />
					<TabsTrigger value="work">
						Work
						{#if !isLoading}
							<Badge size="sm" variant="secondary" class="hidden sm:inline-flex">
								{tabCounts.work}
							</Badge>
						{/if}
					</TabsTrigger>
					<TabsTrigger value="material">
						Material
						{#if !isLoading}
							<Badge size="sm" variant="secondary" class="hidden sm:inline-flex">
								{tabCounts.material}
							</Badge>
						{/if}
					</TabsTrigger>
				</TabsList>
			</Tabs>

			{#if statusOptions.length > 2}
				<div class="flex items-center justify-between gap-2 lg:justify-end">
					<span class="eyebrow-mono">Status</span>
					<SegmentGroup
						size="sm"
						value={statusFilter}
						aria-label="Opportunity status"
						onValueChange={(details) => handleStatusChange(details.value)}
					>
						<SegmentGroupIndicator />
						{#each statusOptions as option (option.value)}
							<SegmentGroupItem value={option.value}>
								<SegmentGroupItemHiddenInput />
								<SegmentGroupItemText>{option.label}</SegmentGroupItemText>
							</SegmentGroupItem>
						{/each}
					</SegmentGroup>
				</div>
			{/if}
		</div>

		{#if isLoading}
			{@render cardSkeleton(4)}
			{@render tableSkeleton()}
		{:else if errorMessage}
			<Alert status="error">
				<AlertIndicator>
					<WarningCircleIcon aria-hidden="true" />
				</AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">Could not load opportunities</AlertTitle>
					<AlertDescription class="body-sm">{errorMessage}</AlertDescription>
					<AlertActions>
						<Button
							size="sm"
							variant="outline"
							class="btn-secondary"
							onclick={() => void fetchOpportunities()}
						>
							Retry
						</Button>
						{#if errorStatus === 401}
							<Button size="sm" variant="link">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/auth/login')}>Sign in</a>
								{/snippet}
							</Button>
						{/if}
					</AlertActions>
				</AlertContent>
			</Alert>
		{:else if rows.length === 0}
			<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
				<EmptyIcon class="text-muted-foreground bg-transparent p-0">
					<CompassIcon size={24} aria-hidden="true" />
				</EmptyIcon>
				<EmptyContent>
					<EmptyTitle class="display-sm">
						{#if statusFilter !== 'all'}
							No {activeTab} opportunities with this status
						{:else}
							No open {activeTab} opportunities
						{/if}
					</EmptyTitle>
					<EmptyDescription class="body-sm">
						{#if statusFilter !== 'all'}
							Try another status or show all {activeTab} requests.
						{:else}
							New requests appear here as customers publish them. Check back soon, or ask Gefifi to
							look with you.
						{/if}
					</EmptyDescription>
				</EmptyContent>
				<EmptyActions>
					{#if statusFilter !== 'all'}
						<Button size="sm" variant="outline" class="btn-secondary" onclick={clearFilters}>
							Show all
						</Button>
					{/if}
					<Button size="sm">
						{#snippet asChild(props)}
							<a {...props()} href={resolve('/home')}>
								<ArrowRightIcon aria-hidden="true" />
								Back to home
							</a>
						{/snippet}
					</Button>
					<Button
						size="sm"
						variant="link"
						onclick={() => openAgent({ surface: 'opportunity' }, agentPrompt)}
					>
						Ask Gefifi
					</Button>
				</EmptyActions>
			</Empty>
		{:else}
			{#if !canExpressInterest}
				<p class="caption text-muted-foreground">
					{#if activeTab === 'work'}
						Work requests are read-only for suppliers. Switch to Material to express interest.
					{:else}
						Material requests are read-only for experts. Switch to Work to express interest.
					{/if}
				</p>
			{/if}

			<ul class="space-y-2 md:hidden">
				{#each rows as row (row.key)}
					<li>
						<Card size="sm">
							<CardBody class="space-y-2">
								<div class="flex items-start gap-3">
									<p class="body-sm-strong text-ink line-clamp-2 min-w-0 flex-1" title={row.title}>
										{row.title}
									</p>
									<Button size="xs" variant="outline" class="btn-secondary shrink-0">
										{#snippet asChild(props)}
											<a
												{...props()}
												href={resolve(`/requests/${row.id}?type=${row.type}`)}
												aria-label={`Open ${row.title}`}
											>
												Open
											</a>
										{/snippet}
									</Button>
								</div>

								<div class="flex flex-wrap items-center gap-2">
									<Badge size="sm" variant={row.type === 'work' ? 'outline' : 'secondary'}>
										{row.type === 'work' ? 'Work' : 'Material'}
									</Badge>
									<Badge size="sm" variant={requestStatusVariant(row.status)}>
										{formatStatus(row.status)}
									</Badge>
									{#if row.expires}
										<span class="caption text-muted-foreground">
											Expires {formatDate(row.expires)}
										</span>
									{/if}
								</div>

								<dl class="border-hairline grid grid-cols-2 gap-3 border-t pt-2">
									<div class="min-w-0">
										<dt class="eyebrow-mono">{row.type === 'work' ? 'Budget' : 'Items'}</dt>
										<dd class="data-value text-ink truncate">{row.value}</dd>
									</div>
									<div class="min-w-0">
										<dt class="eyebrow-mono">Location</dt>
										<dd
											class="text-muted-foreground inline-flex max-w-full min-w-0 items-center gap-2"
										>
											<MapPinIcon size={14} class="shrink-0" aria-hidden="true" />
											<span class="truncate">{row.location}</span>
										</dd>
									</div>
									<div class="min-w-0">
										<dt class="eyebrow-mono">Updated</dt>
										<dd class="data-value text-muted-foreground truncate">
											{formatRelativeTime(row.updated)}
										</dd>
									</div>
									<div class="min-w-0">
										<dt class="eyebrow-mono">Expires</dt>
										<dd class="data-value text-muted-foreground truncate">
											{row.expires ? formatDate(row.expires) : '—'}
										</dd>
									</div>
								</dl>

								{#if canExpressInterest}
									<div class="border-hairline border-t pt-2">
										{#if row.interested}
											<Badge size="sm" variant="success">Interested</Badge>
										{:else}
											<Button
												size="xs"
												variant="outline"
												class="btn-secondary w-full"
												loading={interestPendingKey === row.key}
												disabled={interestPendingKey !== ''}
												onclick={() => void expressInterest(row)}
											>
												<PaperPlaneTiltIcon aria-hidden="true" />
												Express interest
											</Button>
										{/if}
									</div>
								{/if}
							</CardBody>
						</Card>
					</li>
				{/each}
			</ul>

			<TableScrollArea class="hidden md:block">
				<Table size="sm" interactive>
					<TableHeader>
						<TableRow>
							<TableColumnHeader>Opportunity</TableColumnHeader>
							<TableColumnHeader>Location</TableColumnHeader>
							<TableColumnHeader numeric>Budget / items</TableColumnHeader>
							<TableColumnHeader>Status</TableColumnHeader>
							<TableColumnHeader>Updated / expires</TableColumnHeader>
							<TableColumnHeader>
								<span class="sr-only">Open</span>
							</TableColumnHeader>
							<TableColumnHeader>Interest</TableColumnHeader>
						</TableRow>
					</TableHeader>
					<TableBody>
						{#each rows as row (row.key)}
							<TableRow>
								<TableCell>
									<span
										class="body-sm-strong text-ink line-clamp-2 max-w-[24rem]"
										title={row.title}
									>
										{row.title}
									</span>
								</TableCell>
								<TableCell>
									<span class="text-muted-foreground inline-flex min-w-0 items-center gap-2">
										<MapPinIcon size={16} class="shrink-0" aria-hidden="true" />
										<span class="truncate">{row.location}</span>
									</span>
								</TableCell>
								<TableCell numeric>
									<span class="data-value">{row.value}</span>
								</TableCell>
								<TableCell>
									<Badge size="sm" variant={requestStatusVariant(row.status)}>
										{formatStatus(row.status)}
									</Badge>
								</TableCell>
								<TableCell>
									<span class="data-value text-muted-foreground block whitespace-nowrap">
										{formatRelativeTime(row.updated)}
									</span>
									{#if row.expires}
										<span class="caption text-muted-foreground whitespace-nowrap">
											Expires {formatDate(row.expires)}
										</span>
									{/if}
								</TableCell>
								<TableCell class="text-end">
									<Button size="xs" variant="ghost">
										{#snippet asChild(props)}
											<a
												{...props()}
												href={resolve(`/requests/${row.id}?type=${row.type}`)}
												aria-label={`Open ${row.title}`}
											>
												Open
											</a>
										{/snippet}
									</Button>
								</TableCell>
								<TableCell class="text-end">
									{#if canExpressInterest}
										{#if row.interested}
											<Badge size="sm" variant="success">
												<CheckCircleIcon size={12} aria-hidden="true" />
												Interested
											</Badge>
										{:else}
											<Button
												size="xs"
												variant="outline"
												class="btn-secondary"
												loading={interestPendingKey === row.key}
												disabled={interestPendingKey !== ''}
												onclick={() => void expressInterest(row)}
												aria-label={`Express interest in ${row.title}`}
											>
												<PaperPlaneTiltIcon aria-hidden="true" />
												Interest
											</Button>
										{/if}
									{:else}
										<span class="caption text-muted-foreground">—</span>
									{/if}
								</TableCell>
							</TableRow>
						{/each}
					</TableBody>
				</Table>
			</TableScrollArea>
		{/if}
	{/if}
</div>
