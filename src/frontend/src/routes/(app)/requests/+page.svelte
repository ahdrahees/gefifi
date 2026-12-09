<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onDestroy } from 'svelte';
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
		InputGroup,
		InputGroupAddon,
		InputGroupInput,
		InputGroupText
	} from '@moduix/svelte-tailwind/input-group';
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
	import {
		ClipboardTextIcon,
		CompassIcon,
		MagnifyingGlassIcon,
		PlusIcon,
		SparkleIcon,
		WarningCircleIcon
	} from 'phosphor-svelte';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import apiClient, { ApiError } from '$lib/api';
	import { formatMoney, formatRelativeTime, formatStatus } from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import type { MaterialRequest, WorkRequest } from '$lib/types';

	type RequestType = 'work' | 'material';
	type CustomerRequest =
		| (WorkRequest & { requestType: 'work' })
		| (MaterialRequest & { requestType: 'material' });

	const TAB_VALUES = ['active', 'quotes', 'contracted', 'completed', 'all'] as const;
	type TabValue = (typeof TAB_VALUES)[number];

	const TYPE_VALUES = ['all', 'work', 'material'] as const;
	type TypeFilter = (typeof TYPE_VALUES)[number];

	type TabOption = {
		value: TabValue;
		label: string;
		shortLabel?: string;
	};

	type TypeOption = {
		value: TypeFilter;
		label: string;
	};

	type RequestRowView = {
		key: string;
		id: string;
		title: string;
		type: RequestType;
		status: string;
		value: string;
		updated: string;
	};

	const TAB_OPTIONS: TabOption[] = [
		{ value: 'active', label: 'Active' },
		{ value: 'quotes', label: 'Awaiting quotes', shortLabel: 'Quotes' },
		{ value: 'contracted', label: 'Contracted' },
		{ value: 'completed', label: 'Completed' },
		{ value: 'all', label: 'All' }
	];

	const TYPE_OPTIONS: TypeOption[] = [
		{ value: 'all', label: 'All' },
		{ value: 'work', label: 'Work' },
		{ value: 'material', label: 'Material' }
	];

	// Tab membership overlaps on purpose: a contracted request is both live
	// work and part of the contracted view.
	const TAB_STATUSES = {
		active: [
			'open',
			'in_discussion',
			'awaiting_quotes',
			'quoting',
			'contracted',
			'ordered',
			'in_progress',
			'disputed'
		],
		quotes: ['awaiting_quotes', 'quoting'],
		contracted: ['contracted', 'ordered', 'in_progress'],
		completed: ['completed'],
		all: null
	} satisfies Record<TabValue, readonly string[] | null>;

	let currentUser = $derived(authState.user);
	const isCustomer = $derived(currentUser?.userType === 'customer');

	let workRequests = $state<WorkRequest[]>([]);
	let materialRequests = $state<MaterialRequest[]>([]);
	let isLoading = $state(true);
	let errorMessage = $state('');
	let errorStatus = $state<number | null>(null);

	// The URL is the initial source of truth, then local state drives the view
	// so clicks and typing stay instant; the URL is kept in sync for sharing.
	let activeTab = $state(parseTab(page.url.searchParams.get('tab')));
	let typeFilter = $state(parseType(page.url.searchParams.get('type')));
	let searchInput = $state(page.url.searchParams.get('q') ?? '');
	const normalizedQuery = $derived(searchInput.trim().toLowerCase());
	let searchTimer: ReturnType<typeof setTimeout> | undefined;

	const allRequests = $derived.by((): CustomerRequest[] => [
		...workRequests.map((request) => ({ ...request, requestType: 'work' as const })),
		...materialRequests.map((request) => ({ ...request, requestType: 'material' as const }))
	]);

	const typeFilteredRequests = $derived(
		typeFilter === 'all'
			? allRequests
			: allRequests.filter((request) => request.requestType === typeFilter)
	);

	const tabCounts = $derived.by((): Record<TabValue, number> => {
		const counts: Record<TabValue, number> = {
			active: 0,
			quotes: 0,
			contracted: 0,
			completed: 0,
			all: typeFilteredRequests.length
		};

		for (const request of typeFilteredRequests) {
			for (const option of TAB_OPTIONS) {
				const statuses = TAB_STATUSES[option.value];
				if (statuses?.includes(request.status)) counts[option.value] += 1;
			}
		}

		return counts;
	});

	const visibleRequests = $derived.by((): CustomerRequest[] => {
		const statuses = TAB_STATUSES[activeTab];

		return typeFilteredRequests
			.filter((request) => !statuses || statuses.includes(request.status))
			.filter((request) => matchesQuery(request, normalizedQuery))
			.sort((a, b) => requestTime(b) - requestTime(a));
	});

	const requestRows = $derived.by((): RequestRowView[] =>
		visibleRequests.map((request) => ({
			key: `${request.requestType}-${request.id}`,
			id: request.id,
			title: request.title || 'Untitled request',
			type: request.requestType,
			status: request.status,
			value:
				request.requestType === 'work'
					? formatMoney(request.expectedCost)
					: itemCount(request.items),
			updated: request.updatedAt || request.createdAt
		}))
	);

	const hasFilters = $derived(
		normalizedQuery.length > 0 || typeFilter !== 'all' || activeTab !== 'active'
	);

	onDestroy(() => {
		if (searchTimer) clearTimeout(searchTimer);
	});

	let loadedUserId = '';
	// The (app) layout renders children only after the session is restored, so
	// afterNavigate covers the first load. Filter changes also navigate, so the
	// loaded-user guard keeps them from refetching.
	afterNavigate(() => {
		const user = authState.user;
		const token = authState.token;

		if (!user) {
			loadedUserId = '';
			return;
		}

		if (loadedUserId === user.id) return;
		loadedUserId = user.id;

		if (!token) {
			isLoading = false;
			errorStatus = 401;
			errorMessage = 'Sign in again to view your requests.';
			return;
		}

		if (user.userType !== 'customer') {
			workRequests = [];
			materialRequests = [];
			isLoading = false;
			return;
		}

		void fetchRequests();
	});

	function parseTab(value: string | null | undefined): TabValue {
		return TAB_VALUES.includes(value as TabValue) ? (value as TabValue) : 'active';
	}

	function parseType(value: string | null | undefined): TypeFilter {
		return TYPE_VALUES.includes(value as TypeFilter) ? (value as TypeFilter) : 'all';
	}

	function timeOf(value: string | undefined): number {
		if (!value) return 0;
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function requestTime(request: CustomerRequest): number {
		return timeOf(request.updatedAt || request.createdAt);
	}

	function matchesQuery(request: CustomerRequest, query: string): boolean {
		if (!query) return true;

		const category = request.requestType === 'work' ? request.category : '';
		return [request.title, request.description, category].some((value) =>
			(value ?? '').toLowerCase().includes(query)
		);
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
		const url = new URL(page.url);
		const params: Record<string, string | null> = {
			tab: activeTab,
			type: typeFilter === 'all' ? null : typeFilter,
			q: searchInput.trim() || null
		};

		for (const [key, value] of Object.entries(params)) {
			if (value) url.searchParams.set(key, value);
			else url.searchParams.delete(key);
		}

		// Resolve the route so the URL keeps working under a base path.
		void goto(resolve(`/requests${url.search}${url.hash}` as '/requests'), {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
	}

	function flushSearchTimer(): void {
		if (searchTimer) clearTimeout(searchTimer);
		searchTimer = undefined;
	}

	function handleTabChange(value: string | null): void {
		activeTab = parseTab(value);
		flushSearchTimer();
		syncUrl();
	}

	function handleTypeChange(value: string | null): void {
		typeFilter = parseType(value);
		flushSearchTimer();
		syncUrl();
	}

	function queueSearch(value: string): void {
		searchInput = value;
		flushSearchTimer();

		searchTimer = setTimeout(() => {
			searchTimer = undefined;
			syncUrl();
		}, 250);
	}

	function clearFilters(): void {
		flushSearchTimer();
		activeTab = 'active';
		typeFilter = 'all';
		searchInput = '';
		syncUrl();
	}

	async function fetchRequests(): Promise<void> {
		const user = authState.user;
		if (!user || user.userType !== 'customer') {
			isLoading = false;
			return;
		}

		isLoading = true;
		errorMessage = '';
		errorStatus = null;

		try {
			const [work, material] = (await Promise.all([
				apiClient.getWorkRequestsByCustomerId(user.id),
				apiClient.getMaterialRequestsByCustomerId(user.id)
			])) as [WorkRequest[], MaterialRequest[]];

			workRequests = work;
			materialRequests = material;
		} catch (error: unknown) {
			console.error('Failed to load requests:', error);

			if (error instanceof ApiError) {
				errorStatus = error.status;
				errorMessage =
					error.status === 401
						? 'Your session has expired. Sign in again to view your requests.'
						: error.message;
			} else {
				errorMessage = error instanceof Error ? error.message : 'Failed to load requests.';
			}
		} finally {
			isLoading = false;
		}
	}
</script>

{#snippet requestCardSkeleton()}
	<div class="space-y-2 md:hidden">
		{#each [...Array(4).keys()] as rowKey (rowKey)}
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

{#snippet requestTableSkeleton()}
	<div class="border-hairline bg-surface overflow-hidden rounded-lg border">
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
	<title>Requests · Gefifi</title>
</svelte:head>

<div class="space-y-6">
	<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
		<div class="min-w-0">
			<p class="eyebrow-mono">
				{#if !isCustomer}
					Workspace
				{:else if isLoading}
					Customer inbox
				{:else}
					Customer inbox · {allRequests.length}
					{allRequests.length === 1 ? 'request' : 'requests'}
				{/if}
			</p>
			<h1 class="display-md text-ink mt-1">Requests.</h1>
			<p class="body-sm text-muted-foreground mt-1">
				{#if isCustomer}
					Every work and material request you have posted, with its quotes and contract in one
					place.
				{:else}
					This list belongs to customer accounts. Browse open requests from the opportunities page.
				{/if}
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			{#if isCustomer}
				<Button>
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests/new?type=work')}>
							<PlusIcon aria-hidden="true" />
							New request
						</a>
					{/snippet}
				</Button>
			{/if}
			<Button
				variant="outline"
				class="btn-secondary"
				onclick={() => openAgent({ surface: 'home' })}
			>
				<SparkleIcon aria-hidden="true" />
				Ask Gefifi
			</Button>
		</div>
	</header>

	{#if isCustomer && !errorMessage}
		<div class="space-y-3">
			<Tabs
				value={activeTab}
				onValueChange={(details) => handleTabChange(details.value)}
				size="sm"
				variant="line"
				aria-label="Request status"
			>
				<TabsList>
					<TabsIndicator />
					{#each TAB_OPTIONS as option (option.value)}
						<TabsTrigger value={option.value}>
							{#if option.shortLabel}
								<span class="sm:hidden">{option.shortLabel}</span>
								<span class="hidden sm:inline">{option.label}</span>
							{:else}
								{option.label}
							{/if}
							{#if !isLoading}
								<Badge size="sm" variant="secondary" class="hidden sm:inline-flex">
									{tabCounts[option.value]}
								</Badge>
							{/if}
						</TabsTrigger>
					{/each}
				</TabsList>
			</Tabs>

			<div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
				<div class="flex min-w-0 flex-1 items-center gap-3">
					<InputGroup size="sm" class="w-full sm:max-w-xs">
						<InputGroupAddon align="inline">
							<InputGroupText>
								<MagnifyingGlassIcon aria-hidden="true" />
							</InputGroupText>
						</InputGroupAddon>
						<InputGroupInput
							bind:value={searchInput}
							oninput={(event) => queueSearch(event.currentTarget.value)}
							placeholder="Search requests"
							aria-label="Search requests by title, description, or category"
							autocomplete="off"
						/>
					</InputGroup>

					{#if !isLoading && !errorMessage && allRequests.length > 0}
						<p class="caption text-muted-foreground hidden shrink-0 sm:block" aria-live="polite">
							{requestRows.length} of {typeFilteredRequests.length} shown
						</p>
					{/if}
				</div>

				<div class="flex items-center justify-between gap-2 sm:justify-end">
					<span class="eyebrow-mono hidden sm:inline">Type</span>
					<SegmentGroup
						size="sm"
						value={typeFilter}
						aria-label="Request type"
						onValueChange={(details) => handleTypeChange(details.value)}
					>
						<SegmentGroupIndicator />
						{#each TYPE_OPTIONS as option (option.value)}
							<SegmentGroupItem value={option.value}>
								<SegmentGroupItemHiddenInput />
								<SegmentGroupItemText>{option.label}</SegmentGroupItemText>
							</SegmentGroupItem>
						{/each}
					</SegmentGroup>
				</div>
			</div>
		</div>
	{/if}

	{#if isLoading}
		{@render requestCardSkeleton()}
		<div class="hidden md:block">
			{@render requestTableSkeleton()}
		</div>
	{:else if errorMessage}
		<Alert status="error">
			<AlertIndicator>
				<WarningCircleIcon aria-hidden="true" />
			</AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Could not load your requests</AlertTitle>
				<AlertDescription class="body-sm">{errorMessage}</AlertDescription>
				<AlertActions>
					<Button
						size="sm"
						variant="outline"
						class="btn-secondary"
						onclick={() => void fetchRequests()}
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
	{:else if !isCustomer}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<CompassIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Requests is a customer workspace</EmptyTitle>
				<EmptyDescription class="body-sm">
					Browse open work and material requests from your opportunities page.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/opportunities')}>
							<CompassIcon aria-hidden="true" />
							Browse requests
						</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else if allRequests.length === 0}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<ClipboardTextIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">No requests yet</EmptyTitle>
				<EmptyDescription class="body-sm">
					Describe the work or materials you need. Gefifi drafts the request, and every quote and
					contract lands here.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests/new?type=work')}>
							<PlusIcon aria-hidden="true" />
							Create a request
						</a>
					{/snippet}
				</Button>
				<Button size="sm" variant="link" onclick={() => openAgent({ surface: 'home' })}>
					Ask Gefifi
				</Button>
			</EmptyActions>
		</Empty>
	{:else if requestRows.length === 0}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<MagnifyingGlassIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">No matching requests</EmptyTitle>
				<EmptyDescription class="body-sm">
					{#if hasFilters}
						Try another tab, or clear the search and type filter.
					{:else}
						There is nothing in this view yet.
					{/if}
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				{#if hasFilters}
					<Button size="sm" variant="outline" class="btn-secondary" onclick={clearFilters}>
						Clear filters
					</Button>
				{/if}
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests/new?type=work')}>
							<PlusIcon aria-hidden="true" />
							New request
						</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else}
		<ul class="space-y-2 md:hidden">
			{#each requestRows as row (row.key)}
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
							</div>

							<dl class="border-hairline grid grid-cols-2 gap-3 border-t pt-2">
								<div class="min-w-0">
									<dt class="eyebrow-mono">{row.type === 'work' ? 'Budget' : 'Items'}</dt>
									<dd class="data-value text-ink truncate">{row.value}</dd>
								</div>
								<div class="min-w-0">
									<dt class="eyebrow-mono">Updated</dt>
									<dd class="data-value text-muted-foreground truncate">
										{formatRelativeTime(row.updated)}
									</dd>
								</div>
							</dl>
						</CardBody>
					</Card>
				</li>
			{/each}
		</ul>

		<TableScrollArea class="hidden md:block">
			<Table size="sm" interactive>
				<TableHeader>
					<TableRow>
						<TableColumnHeader>Request</TableColumnHeader>
						<TableColumnHeader>Type</TableColumnHeader>
						<TableColumnHeader>Status</TableColumnHeader>
						<TableColumnHeader numeric>Budget / items</TableColumnHeader>
						<TableColumnHeader>Updated</TableColumnHeader>
						<TableColumnHeader>
							<span class="sr-only">Open</span>
						</TableColumnHeader>
					</TableRow>
				</TableHeader>
				<TableBody>
					{#each requestRows as row (row.key)}
						<TableRow>
							<TableCell>
								<span class="body-sm-strong text-ink line-clamp-2 max-w-[28rem]" title={row.title}>
									{row.title}
								</span>
							</TableCell>
							<TableCell>
								<Badge size="sm" variant={row.type === 'work' ? 'outline' : 'secondary'}>
									{row.type === 'work' ? 'Work' : 'Material'}
								</Badge>
							</TableCell>
							<TableCell>
								<Badge size="sm" variant={requestStatusVariant(row.status)}>
									{formatStatus(row.status)}
								</Badge>
							</TableCell>
							<TableCell numeric>
								<span class="data-value">{row.value}</span>
							</TableCell>
							<TableCell>
								<span class="data-value text-muted-foreground whitespace-nowrap">
									{formatRelativeTime(row.updated)}
								</span>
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
						</TableRow>
					{/each}
				</TableBody>
			</Table>
		</TableScrollArea>
	{/if}
</div>
