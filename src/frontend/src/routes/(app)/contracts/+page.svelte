<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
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
		ArrowRightIcon,
		CheckCircleIcon,
		ClipboardTextIcon,
		FileTextIcon,
		SparkleIcon,
		WarningCircleIcon
	} from 'phosphor-svelte';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import apiClient, { ApiError } from '$lib/api';
	import {
		formatDate,
		formatDateTime,
		formatMoney,
		formatRelativeTime,
		formatStatus
	} from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import type { AuthUser, Contract, ContractStatus } from '$lib/types';

	type TabValue = 'action' | 'active' | 'drafts' | 'completed' | 'all';

	type TabOption = {
		value: TabValue;
		label: string;
		shortLabel?: string;
	};

	type ContractRow = {
		contract: Contract;
		isCustomer: boolean;
		otherParty: string;
		title: string;
	};

	const TAB_VALUES: readonly TabValue[] = ['action', 'active', 'drafts', 'completed', 'all'];

	const TAB_OPTIONS: TabOption[] = [
		{ value: 'action', label: 'Action needed', shortLabel: 'Action' },
		{ value: 'active', label: 'Active' },
		{ value: 'drafts', label: 'Drafts' },
		{ value: 'completed', label: 'Completed' },
		{ value: 'all', label: 'All' }
	];

	const COMPLETED_STATUSES: ContractStatus[] = ['completed', 'disputed', 'cancelled', 'terminated'];

	let currentUser = $derived(authState.user);
	const isCustomer = $derived(currentUser?.userType === 'customer');

	let rows = $state<ContractRow[]>([]);
	let isLoading = $state(true);
	let errorMessage = $state('');
	let errorStatus = $state<number | null>(null);

	// The URL is the source of truth so the tab survives reloads and back/forward.
	const activeTab = $derived(parseTab(page.url.searchParams.get('tab')));

	const tabCounts = $derived.by((): Record<TabValue, number> => {
		const counts: Record<TabValue, number> = {
			action: 0,
			active: 0,
			drafts: 0,
			completed: 0,
			all: rows.length
		};

		for (const row of rows) {
			if (needsAction(row)) {
				counts.action += 1;
			} else if (isActive(row)) {
				counts.active += 1;
			} else if (row.contract.status === 'draft') {
				counts.drafts += 1;
			} else if (COMPLETED_STATUSES.includes(row.contract.status)) {
				counts.completed += 1;
			}
		}

		return counts;
	});

	const visibleRows = $derived.by((): ContractRow[] => {
		const filtered = rows.filter((row) => {
			switch (activeTab) {
				case 'action':
					return needsAction(row);
				case 'active':
					return isActive(row);
				case 'drafts':
					return row.contract.status === 'draft';
				case 'completed':
					return COMPLETED_STATUSES.includes(row.contract.status);
				case 'all':
					return true;
			}
		});

		return filtered.sort(
			(a, b) =>
				timeOf(b.contract.updatedAt || b.contract.createdAt) -
				timeOf(a.contract.updatedAt || a.contract.createdAt)
		);
	});

	const hasAnyContracts = $derived(rows.length > 0);

	let loadedUserId = '';
	// The (app) layout renders children only after the session is restored, so
	// afterNavigate covers the first load. Changing tabs also navigates, so the
	// loaded-user guard stops those navigations from refetching.
	afterNavigate(() => {
		const user = authState.user;
		if (!user) {
			loadedUserId = '';
			return;
		}

		if (loadedUserId === user.id) return;
		loadedUserId = user.id;

		if (!authState.token) {
			isLoading = false;
			errorStatus = 401;
			errorMessage = 'Sign in again to view your contracts.';
			return;
		}

		void fetchContracts(user);
	});

	function parseTab(value: string | null | undefined): TabValue {
		return TAB_VALUES.includes(value as TabValue) ? (value as TabValue) : 'action';
	}

	function timeOf(value: string | undefined): number {
		if (!value) return 0;
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function needsAction(row: ContractRow): boolean {
		const contract = row.contract;

		if (contract.status === 'awaiting_signatures') {
			return row.isCustomer ? !contract.customerSigned : !contract.expertSupplierSigned;
		}

		return contract.status === 'revision_requested' && row.isCustomer;
	}

	// A contract whose other party still has to sign is live work, not a draft.
	// Revision requests from the provider's side also stay in Active.
	function isActive(row: ContractRow): boolean {
		const contract = row.contract;

		if (contract.status === 'signed' || contract.status === 'in_progress') return true;
		if (contract.status === 'awaiting_signatures') return !needsAction(row);
		if (contract.status === 'revision_requested') return !row.isCustomer;

		return false;
	}

	function contractStatusVariant(status: ContractStatus): BadgeVariant {
		const variants: Record<ContractStatus, BadgeVariant> = {
			draft: 'outline',
			revision_requested: 'warning',
			awaiting_signatures: 'warning',
			signed: 'success',
			in_progress: 'info',
			completed: 'success',
			disputed: 'destructive',
			cancelled: 'outline',
			terminated: 'destructive'
		};
		return variants[status] ?? 'outline';
	}

	// The linked request is the source of truth when contractType is stale.
	function contractKind(contract: Contract): string {
		if (contract.workRequestId) return 'Expert';
		if (contract.materialRequestId) return 'Material';
		return 'Contract';
	}

	function firstLine(value: string, maxLength = 90): string {
		const line = value.split(/\r?\n/)[0]?.trim() ?? '';
		return line.length > maxLength ? `${line.slice(0, maxLength)}…` : line;
	}

	function contractTitle(contract: Contract, requestTitle: string): string {
		if (requestTitle.trim()) return requestTitle.trim();

		const summary = contract.agreementSummary?.trim();
		if (summary) return firstLine(summary);

		const details = contract.workDetails?.trim();
		if (details) return firstLine(details);

		return 'Contract';
	}

	function displayName(
		user: AuthUser | null,
		role: 'customer' | 'provider',
		fallbackId: string
	): string {
		if (!user) {
			return role === 'customer'
				? `Customer ${fallbackId.slice(0, 8)}`
				: `Provider ${fallbackId.slice(0, 8)}`;
		}

		const fullName = user.profile?.fullName?.trim();
		const companyName = user.profile?.companyName?.trim();
		const emailName = user.email?.split('@')[0];
		const phone = user.phoneNumber?.trim();

		if (role === 'provider' && user.userType === 'supplier') {
			return companyName || fullName || emailName || phone || `Supplier ${fallbackId.slice(0, 8)}`;
		}

		return (
			fullName ||
			companyName ||
			emailName ||
			phone ||
			`${role === 'customer' ? 'Customer' : 'Provider'} ${fallbackId.slice(0, 8)}`
		);
	}

	async function loadProfile(userId: string): Promise<AuthUser | null> {
		try {
			return await apiClient.getUserById(userId);
		} catch {
			return null;
		}
	}

	async function loadRequestTitle(contract: Contract): Promise<string> {
		try {
			if (contract.workRequestId) {
				const request = (await apiClient.getWorkRequestById(contract.workRequestId)) as {
					title?: string;
				};
				return request.title?.trim() ?? '';
			}

			if (contract.materialRequestId) {
				const request = (await apiClient.getMaterialRequestById(contract.materialRequestId)) as {
					title?: string;
				};
				return request.title?.trim() ?? '';
			}
		} catch {
			// Enrichment is best-effort; the contract itself still renders.
		}

		return '';
	}

	async function toRow(contract: Contract, user: AuthUser): Promise<ContractRow> {
		const isCurrentUserCustomer = contract.customerId === user.id;
		const otherPartyId = isCurrentUserCustomer ? contract.expertSupplierId : contract.customerId;

		const [profile, requestTitle] = await Promise.all([
			loadProfile(otherPartyId),
			loadRequestTitle(contract)
		]);

		return {
			contract,
			isCustomer: isCurrentUserCustomer,
			otherParty: displayName(
				profile,
				isCurrentUserCustomer ? 'provider' : 'customer',
				otherPartyId
			),
			title: contractTitle(contract, requestTitle)
		};
	}

	async function fetchContracts(user: AuthUser): Promise<void> {
		isLoading = true;
		errorMessage = '';
		errorStatus = null;

		try {
			const contracts = await apiClient.getUserContracts();
			rows = await Promise.all(contracts.map((contract) => toRow(contract, user)));
		} catch (error: unknown) {
			console.error('Failed to load contracts:', error);
			rows = [];

			if (error instanceof ApiError) {
				errorStatus = error.status;
				errorMessage =
					error.status === 401
						? 'Your session has expired. Sign in again to view your contracts.'
						: error.data?.message || error.message;
			} else {
				errorMessage = error instanceof Error ? error.message : 'Failed to load contracts.';
			}
		} finally {
			isLoading = false;
		}
	}

	function syncUrl(nextTab: TabValue): void {
		const url = new URL(page.url);
		url.searchParams.set('tab', nextTab);

		void goto(resolve(`/contracts${url.search}${url.hash}` as '/contracts'), {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
	}

	function handleTabChange(value: string | null): void {
		const nextTab = parseTab(value);
		if (nextTab === activeTab) return;
		syncUrl(nextTab);
	}

	function retry(): void {
		if (!currentUser) return;
		void fetchContracts(currentUser);
	}

	function emptyCopy(): {
		icon: 'check' | 'file' | 'clipboard';
		title: string;
		description: string;
	} {
		switch (activeTab) {
			case 'action':
				return {
					icon: 'check',
					title: "You're all caught up",
					description: 'No contract is waiting on your signature or revision right now.'
				};
			case 'active':
				return {
					icon: 'file',
					title: 'No active contracts',
					description: 'Signed and in-progress agreements appear here.'
				};
			case 'drafts':
				return {
					icon: 'file',
					title: 'No drafts',
					description: 'Contracts stay in Drafts until they are sent for signature.'
				};
			case 'completed':
				return {
					icon: 'check',
					title: 'No completed contracts',
					description: 'Completed, disputed, cancelled, and terminated agreements land here.'
				};
			case 'all':
				return {
					icon: 'clipboard',
					title: 'No contracts yet',
					description:
						'Contracts are created when a request is agreed. Accept a quote to start one.'
				};
		}
	}
</script>

{#snippet cardSkeleton()}
	<div class="space-y-2 md:hidden" aria-busy="true">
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

{#snippet tableSkeleton()}
	<div
		class="border-hairline bg-surface hidden overflow-hidden rounded-lg border md:block"
		aria-busy="true"
	>
		<div class="border-hairline bg-surface-subtle h-9 border-b"></div>
		{#each [...Array(6).keys()] as rowKey (rowKey)}
			<div class="border-hairline flex items-center gap-4 border-b px-3 py-2 last:border-b-0">
				<Skeleton class="h-4 flex-1" />
				<Skeleton class="h-4 w-28 shrink-0" />
				<Skeleton class="h-5 w-20 shrink-0" />
				<Skeleton class="h-5 w-16 shrink-0" />
				<Skeleton class="h-4 w-16 shrink-0" />
			</div>
		{/each}
	</div>
{/snippet}

<svelte:head>
	<title>Contracts · Gefifi</title>
</svelte:head>

<div class="space-y-6">
	<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
		<div class="min-w-0">
			<p class="eyebrow-mono">
				{#if isLoading}
					Contract inbox
				{:else if rows.length > 0}
					Contract inbox · {rows.length} {rows.length === 1 ? 'agreement' : 'agreements'}
				{:else}
					Contract inbox
				{/if}
			</p>
			<h1 class="display-md text-ink mt-1">Contracts.</h1>
			<p class="body-sm text-muted-foreground mt-1">
				Every agreement you are party to, with the ones waiting on you first.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<Button
				variant="outline"
				class="btn-secondary"
				onclick={() => openAgent({ surface: 'contract' })}
			>
				<SparkleIcon aria-hidden="true" />
				Ask Gefifi
			</Button>
		</div>
	</header>

	{#if !errorMessage}
		<Tabs
			value={activeTab}
			onValueChange={(details) => handleTabChange(details.value)}
			size="sm"
			variant="line"
			aria-label="Contract status"
		>
			<TabsList class="w-full overflow-x-auto">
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
	{/if}

	{#if isLoading}
		{@render cardSkeleton()}
		{@render tableSkeleton()}
	{:else if errorMessage}
		<Alert status="error">
			<AlertIndicator>
				<WarningCircleIcon aria-hidden="true" />
			</AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Could not load your contracts</AlertTitle>
				<AlertDescription class="body-sm">{errorMessage}</AlertDescription>
				<AlertActions>
					<Button size="sm" variant="outline" class="btn-secondary" onclick={retry}>Retry</Button>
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
	{:else if !hasAnyContracts}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<ClipboardTextIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">No contracts yet</EmptyTitle>
				<EmptyDescription class="body-sm">
					Contracts are created when a request is agreed. Accept a quote to start one.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve(isCustomer ? '/requests' : '/opportunities')}>
							{isCustomer ? 'View requests' : 'Browse opportunities'}
						</a>
					{/snippet}
				</Button>
				<Button
					size="sm"
					variant="outline"
					class="btn-secondary"
					onclick={() => openAgent({ surface: 'contract' })}
				>
					Ask Gefifi
				</Button>
			</EmptyActions>
		</Empty>
	{:else if visibleRows.length === 0}
		{@const copy = emptyCopy()}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				{#if copy.icon === 'check'}
					<CheckCircleIcon size={24} aria-hidden="true" />
				{:else if copy.icon === 'file'}
					<FileTextIcon size={24} aria-hidden="true" />
				{:else}
					<ClipboardTextIcon size={24} aria-hidden="true" />
				{/if}
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">{copy.title}</EmptyTitle>
				<EmptyDescription class="body-sm">{copy.description}</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				{#if activeTab !== 'all'}
					<Button
						size="sm"
						variant="outline"
						class="btn-secondary"
						onclick={() => handleTabChange('all')}
					>
						View all contracts
					</Button>
				{/if}
				<Button size="sm" variant="link" onclick={() => openAgent({ surface: 'contract' })}>
					Ask Gefifi
				</Button>
			</EmptyActions>
		</Empty>
	{:else}
		<ul class="space-y-2 md:hidden">
			{#each visibleRows as row (row.contract.id)}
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
											href={resolve(`/contracts/${row.contract.id}`)}
											aria-label={`Open ${row.title}`}
										>
											Open
										</a>
									{/snippet}
								</Button>
							</div>

							<div class="flex flex-wrap items-center gap-2">
								<Badge size="sm" variant={contractStatusVariant(row.contract.status)}>
									{formatStatus(row.contract.status)}
								</Badge>
								<Badge size="sm" variant={row.contract.workRequestId ? 'outline' : 'secondary'}>
									{contractKind(row.contract)}
								</Badge>
							</div>

							<dl class="border-hairline grid grid-cols-2 gap-3 border-t pt-2">
								<div class="min-w-0">
									<dt class="eyebrow-mono">Other party</dt>
									<dd class="body-sm text-ink truncate" title={row.otherParty}>{row.otherParty}</dd>
								</div>
								<div class="min-w-0">
									<dt class="eyebrow-mono">Value</dt>
									<dd class="data-value text-ink truncate">
										{formatMoney(row.contract.totalAmount)}
									</dd>
								</div>
								<div class="min-w-0">
									<dt class="eyebrow-mono">Contract date</dt>
									<dd class="data-value text-ink truncate">
										{formatDate(row.contract.contractDate)}
									</dd>
								</div>
								<div class="min-w-0">
									<dt class="eyebrow-mono">Updated</dt>
									<dd class="data-value text-muted-foreground truncate">
										{formatRelativeTime(row.contract.updatedAt)}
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
						<TableColumnHeader>Contract</TableColumnHeader>
						<TableColumnHeader>Other party</TableColumnHeader>
						<TableColumnHeader numeric>Value</TableColumnHeader>
						<TableColumnHeader>Status</TableColumnHeader>
						<TableColumnHeader>Dates</TableColumnHeader>
						<TableColumnHeader>Updated</TableColumnHeader>
						<TableColumnHeader>
							<span class="sr-only">Open</span>
						</TableColumnHeader>
					</TableRow>
				</TableHeader>
				<TableBody>
					{#each visibleRows as row (row.contract.id)}
						<TableRow>
							<TableCell>
								<span
									class="body-sm-strong text-ink line-clamp-2 block max-w-[26rem]"
									title={row.title}
								>
									{row.title}
								</span>
								<span class="data-value text-muted-foreground mt-0.5 block">
									{contractKind(row.contract)} · {row.contract.id}
								</span>
							</TableCell>
							<TableCell>
								<span class="body-sm text-ink line-clamp-2 max-w-[14rem]" title={row.otherParty}>
									{row.otherParty}
								</span>
							</TableCell>
							<TableCell numeric>
								<span class="data-value">{formatMoney(row.contract.totalAmount)}</span>
							</TableCell>
							<TableCell>
								<Badge size="sm" variant={contractStatusVariant(row.contract.status)}>
									{formatStatus(row.contract.status)}
								</Badge>
							</TableCell>
							<TableCell>
								<span class="data-value block whitespace-nowrap">
									{formatDate(row.contract.contractDate)}
								</span>
								{#if row.contract.startDate}
									<span class="caption text-muted-foreground block whitespace-nowrap">
										Starts {formatDate(row.contract.startDate)}
									</span>
								{:else if row.contract.expectedCompletionDate}
									<span class="caption text-muted-foreground block whitespace-nowrap">
										Due {formatDate(row.contract.expectedCompletionDate)}
									</span>
								{/if}
							</TableCell>
							<TableCell>
								<span
									class="data-value text-muted-foreground whitespace-nowrap"
									title={formatDateTime(row.contract.updatedAt)}
								>
									{formatRelativeTime(row.contract.updatedAt)}
								</span>
							</TableCell>
							<TableCell class="text-end">
								<Button size="xs" variant="ghost">
									{#snippet asChild(props)}
										<a
											{...props()}
											href={resolve(`/contracts/${row.contract.id}`)}
											aria-label={`Open ${row.title}`}
										>
											Open
											<ArrowRightIcon aria-hidden="true" />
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
