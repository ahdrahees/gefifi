<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		Alert,
		AlertActions,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Avatar, AvatarFallback } from '@moduix/svelte-tailwind/avatar';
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
	import {
		CheckCircleIcon,
		ClipboardTextIcon,
		CompassIcon,
		FileTextIcon,
		MapPinIcon,
		PlusIcon,
		QuotesIcon,
		SparkleIcon,
		TruckIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import apiClient from '$lib/api';
	import { formatDate, formatMoney, formatRelativeTime, formatStatus } from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import type {
		AuthUser,
		Chat,
		Contract,
		ContractStatus,
		EnrichedChat,
		MaterialRequest,
		UserProfileUI,
		WorkRequest
	} from '$lib/types';

	type AllRequest =
		| (WorkRequest & { requestType: 'work' })
		| (MaterialRequest & { requestType: 'material' });

	type RequestRowView = {
		id: string;
		title: string;
		type: 'work' | 'material';
		status: string;
		value: string;
		updated: string;
	};

	type ProviderRowView = {
		id: string;
		title: string;
		location: string;
		value: string;
		status: string;
	};

	type IconComponent = typeof FileTextIcon;

	type NeedItem = {
		key: string;
		kind: 'contract' | 'work' | 'material' | 'opportunities';
		entityId: string;
		title: string;
		meta: string;
		icon: IconComponent;
	};

	type Suggestion = {
		label: string;
		prompt: string;
	};

	let currentUser = $derived(authState.user);

	let workRequests = $state<WorkRequest[]>([]);
	let materialRequests = $state<MaterialRequest[]>([]);
	let allMyRequests = $state<AllRequest[]>([]);
	let recentChats = $state<EnrichedChat[]>([]);
	let activeContracts = $state<Contract[]>([]);
	let contractsAwaiting = $state<Contract[]>([]);
	let isLoading = $state(true);
	let errorMessage = $state('');

	const isCustomer = $derived(currentUser?.userType === 'customer');
	const isExpert = $derived(currentUser?.userType === 'expert');

	const greeting = $derived.by(() => {
		const hour = new Date().getHours();
		const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
		return `${part}, ${firstNameOf(currentUser)}.`;
	});

	const suggestions = $derived.by((): Suggestion[] => {
		if (isCustomer) {
			return [
				{
					label: 'I need waterproofing',
					prompt: 'I need a waterproofing quote for a 2BHK bathroom.'
				},
				{
					label: 'Order cement and steel',
					prompt: 'I need cement and TMT steel delivered to my site.'
				},
				{
					label: 'Review a contract',
					prompt: 'Help me review the contract that is waiting for my signature.'
				}
			];
		}

		if (isExpert) {
			return [
				{
					label: 'Find work nearby',
					prompt: 'Show me open work requests I can quote for.'
				},
				{
					label: 'Draft a quote',
					prompt: 'Help me draft a quote for a work request.'
				},
				{
					label: 'Review a contract',
					prompt: 'Explain the contract terms I am about to sign.'
				}
			];
		}

		return [
			{
				label: 'Find material requests',
				prompt: 'Show me open material requests in my category.'
			},
			{
				label: 'Draft a quote',
				prompt: 'Help me draft a material quote with delivery terms.'
			},
			{
				label: 'Delivery terms',
				prompt: 'Help me write delivery and payment terms for a material quote.'
			}
		];
	});

	const totalRequests = $derived(
		isCustomer ? allMyRequests.length : isExpert ? workRequests.length : materialRequests.length
	);

	const customerRows = $derived.by((): RequestRowView[] =>
		allMyRequests.slice(0, 5).map((request) => ({
			id: request.id,
			title: request.title,
			type: request.requestType,
			status: String(request.status),
			value:
				request.requestType === 'work'
					? formatMoney(request.expectedCost)
					: itemCount(request.items),
			updated: request.updatedAt
		}))
	);

	const providerRows = $derived.by((): ProviderRowView[] => {
		if (isExpert) {
			return workRequests.slice(0, 5).map((request) => ({
				id: request.id,
				title: request.title,
				location: request.location || '—',
				value: formatMoney(request.expectedCost),
				status: String(request.status)
			}));
		}

		if (currentUser?.userType !== 'supplier') return [];

		return materialRequests.slice(0, 5).map((request) => ({
			id: request.id,
			title: request.title,
			location: request.deliveryLocation || '—',
			value: itemCount(request.items),
			status: String(request.status)
		}));
	});

	const needsItems = $derived.by((): NeedItem[] => {
		const user = currentUser;
		if (!user) return [];

		const signatureRows: NeedItem[] = contractsAwaiting
			.filter((contract) =>
				user.userType === 'customer' ? !contract.customerSigned : !contract.expertSupplierSigned
			)
			.map((contract) => {
				const metaParts = [contractTitle(contract)];
				if (typeof contract.totalAmount === 'number') {
					metaParts.push(formatMoney(contract.totalAmount));
				}
				metaParts.push(formatDate(contract.contractDate || contract.createdAt));

				return {
					key: `contract-${contract.id}`,
					kind: 'contract',
					entityId: contract.id,
					title: 'Contract awaiting your signature',
					meta: metaParts.join(' · '),
					icon: FileTextIcon
				};
			});

		if (user.userType === 'customer') {
			const quoteRows: NeedItem[] = [];
			const materialRows: NeedItem[] = [];

			for (const request of allMyRequests) {
				if (request.requestType === 'work' && request.status === 'awaiting_quotes') {
					const quoteCount = request.quotes?.length ?? 0;
					quoteRows.push({
						key: `work-${request.id}`,
						kind: 'work',
						entityId: request.id,
						title: quoteCount > 0 ? 'Quotes ready to review' : 'Request awaiting quotes',
						meta: `${request.title} · ${
							quoteCount > 0
								? `${quoteCount} quote${quoteCount === 1 ? '' : 's'} received`
								: 'No quotes yet'
						}`,
						icon: QuotesIcon
					});
				}

				if (request.requestType === 'material' && request.status === 'quoting') {
					materialRows.push({
						key: `material-${request.id}`,
						kind: 'material',
						entityId: request.id,
						title: 'Material quotes in progress',
						meta: `${request.title} · ${itemCount(request.items)}`,
						icon: TruckIcon
					});
				}
			}

			return [...signatureRows, ...quoteRows, ...materialRows];
		}

		const opportunityRows: NeedItem[] = [];

		if (user.userType === 'expert' && workRequests.length > 0) {
			opportunityRows.push({
				key: 'opportunities',
				kind: 'opportunities',
				entityId: '',
				title: 'New work opportunities',
				meta: `${workRequests.length} open work request${
					workRequests.length === 1 ? '' : 's'
				} to review`,
				icon: WrenchIcon
			});
		}

		if (user.userType === 'supplier' && materialRequests.length > 0) {
			opportunityRows.push({
				key: 'opportunities',
				kind: 'opportunities',
				entityId: '',
				title: 'New material requests',
				meta: `${materialRequests.length} material request${
					materialRequests.length === 1 ? '' : 's'
				} to quote`,
				icon: TruckIcon
			});
		}

		return [...opportunityRows, ...signatureRows];
	});

	const visibleContracts = $derived(activeContracts.slice(0, 3));
	const visibleChats = $derived(recentChats.slice(0, 3));

	function firstNameOf(user: AuthUser | null | undefined): string {
		if (!user) return 'there';

		// Suppliers work under their business name; experts and customers under
		// their personal name.
		if (user.userType === 'supplier') {
			const companyName = user.profile?.companyName?.trim();
			if (companyName) return companyName;
		}

		const fullName = user.profile?.fullName?.trim();
		if (fullName) return fullName.split(/\s+/)[0];
		const companyName = user.profile?.companyName?.trim();
		if (companyName) return companyName;
		return user.email?.split('@')[0] || 'there';
	}

	function timeOf(value: string | undefined): number {
		if (!value) return 0;
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function itemCount(items: unknown[] | undefined): string {
		const count = items?.length ?? 0;
		return `${count} ${count === 1 ? 'item' : 'items'}`;
	}

	function contractTitle(contract: Contract): string {
		const raw = (contract.workDetails || contract.agreementSummary || '').trim();
		if (!raw) return `Contract ${contract.id.slice(0, 8)}`;

		const firstLine = raw.split(/\r?\n/)[0]?.trim() || raw;
		const sentenceEnd = firstLine.indexOf('. ');
		const firstSentence = sentenceEnd > 0 ? firstLine.slice(0, sentenceEnd) : firstLine;
		return firstSentence.length > 64 ? `${firstSentence.slice(0, 64).trimEnd()}…` : firstSentence;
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

	function formatDisplayName(otherUser: UserProfileUI | undefined): string {
		if (!otherUser) return '';

		if (otherUser.userType === 'supplier') {
			return (
				otherUser.profile?.companyName ||
				otherUser.profile?.fullName ||
				otherUser.email?.split('@')[0] ||
				otherUser.phoneNumber ||
				''
			);
		}

		return (
			otherUser.profile?.fullName || otherUser.email?.split('@')[0] || otherUser.phoneNumber || ''
		);
	}

	function chatInitials(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return 'C';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
	}

	function formatCount(value: number): string {
		return String(value).padStart(2, '0');
	}

	async function fetchData(): Promise<void> {
		const user = authState.user;
		const token = authState.token;

		if (!user || !token) {
			errorMessage = 'Sign in to load your workspace.';
			isLoading = false;
			return;
		}

		isLoading = true;
		errorMessage = '';

		allMyRequests = [];
		workRequests = [];
		materialRequests = [];
		recentChats = [];
		activeContracts = [];
		contractsAwaiting = [];

		try {
			const [chats, contracts] = await Promise.all([
				apiClient.getUserChats(),
				apiClient.getUserContracts()
			]);

			contractsAwaiting = contracts
				.filter((contract) => contract.status === 'awaiting_signatures')
				.sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt));

			activeContracts = contracts
				.filter((contract) => ['signed', 'in_progress'].includes(contract.status))
				.sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt));

			// Resolve the other participant once per unique user; the chat list
			// needs a readable name.
			const otherParticipantIds: string[] = [];
			chats.forEach((chat: Chat) => {
				chat.participants
					.filter((participantId) => participantId !== user.id)
					.forEach((participantId) => {
						if (!otherParticipantIds.includes(participantId)) {
							otherParticipantIds.push(participantId);
						}
					});
			});

			const profiles: Record<string, UserProfileUI> = {};
			await Promise.all(
				otherParticipantIds.map(async (participantId) => {
					try {
						profiles[participantId] = await apiClient.getUserById(participantId);
					} catch {
						// Leave the name as the fallback; a retry can resolve it later.
					}
				})
			);

			recentChats = chats
				.map((chat) => {
					const otherParticipantIdsForChat = chat.participants.filter(
						(participantId) => participantId !== user.id
					);

					let displayName = 'Conversation';
					let avatarUrl: string | undefined;
					let otherUserProfile: UserProfileUI | undefined;

					if (otherParticipantIdsForChat.length > 0) {
						otherUserProfile = profiles[otherParticipantIdsForChat[0]];
						displayName = formatDisplayName(otherUserProfile) || 'Conversation';
						avatarUrl = otherUserProfile?.profile?.avatarUrl;
					} else if (chat.participants.length === 1 && chat.participants[0] === user.id) {
						displayName = 'Personal notes';
					}

					let lastMessageSnippet = 'No messages yet';
					const lastMessage = chat.lastMessage;
					if (lastMessage) {
						if (lastMessage.audioType === 'voice') {
							lastMessageSnippet =
								lastMessage.senderId === user.id ? 'You: Voice message' : 'Voice message';
						} else if (lastMessage.images && lastMessage.images.length > 0) {
							lastMessageSnippet = lastMessage.senderId === user.id ? 'You: Photo' : 'Photo';
						} else if (lastMessage.content?.trim()) {
							lastMessageSnippet =
								(lastMessage.senderId === user.id ? 'You: ' : '') + lastMessage.content.trim();
						}
					}

					return {
						...chat,
						displayName,
						avatarUrl,
						otherUserProfile,
						lastMessageSnippet
					};
				})
				.sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt));

			if (user.userType === 'customer') {
				const [customerWorkRequests, customerMaterialRequests] = (await Promise.all([
					apiClient.getWorkRequestsByCustomerId(user.id),
					apiClient.getMaterialRequestsByCustomerId(user.id)
				])) as [WorkRequest[], MaterialRequest[]];

				const isActiveWork = (status: string) =>
					['open', 'in_discussion', 'awaiting_quotes', 'in_progress'].includes(status);
				const isActiveMaterial = (status: string) =>
					['open', 'quoting', 'ordered'].includes(status);

				allMyRequests = [
					...customerWorkRequests
						.filter((request) => isActiveWork(request.status))
						.map((request) => ({ ...request, requestType: 'work' as const })),
					...customerMaterialRequests
						.filter((request) => isActiveMaterial(request.status))
						.map((request) => ({ ...request, requestType: 'material' as const }))
				].sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
			} else if (user.userType === 'expert') {
				const openWorkRequests = (await apiClient.getWorkRequests()) as WorkRequest[];
				workRequests = openWorkRequests
					.filter((request) =>
						['open', 'awaiting_quotes', 'in_discussion'].includes(request.status)
					)
					.sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
			} else if (user.userType === 'supplier') {
				const openMaterialRequests = (await apiClient.getMaterialRequests()) as MaterialRequest[];
				materialRequests = openMaterialRequests
					.filter((request) => ['open', 'quoting'].includes(request.status))
					.sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
			}
		} catch (error: unknown) {
			console.error('Homepage data fetch error:', error);
			errorMessage =
				error instanceof Error ? error.message : 'An error occurred while loading homepage data.';
		} finally {
			isLoading = false;
		}
	}

	// Fetch once auth is ready, and again only when the signed-in user changes.
	let loadedUserId = '';
	$effect(() => {
		const user = authState.user;
		const token = authState.token;
		const authLoading = authState.isLoading;

		if (!user) {
			loadedUserId = '';
			return;
		}

		if (authLoading || !token || loadedUserId === user.id) return;

		loadedUserId = user.id;
		void fetchData();
	});
</script>

{#snippet listSkeleton(rows: number)}
	<div class="border-hairline bg-surface overflow-hidden rounded-lg border">
		{#each [...Array(rows).keys()] as rowKey (rowKey)}
			<div class="border-hairline flex items-center gap-3 border-b px-3 py-2 last:border-b-0">
				<Skeleton class="size-4 shrink-0" />
				<div class="min-w-0 flex-1 space-y-1">
					<Skeleton class="h-3 w-2/3" />
					<Skeleton class="h-3 w-1/2" />
				</div>
				<Skeleton class="h-6 w-14 shrink-0" />
			</div>
		{/each}
	</div>
{/snippet}

{#snippet tableSkeleton()}
	<div class="border-hairline bg-surface overflow-hidden rounded-lg border">
		<div class="border-hairline bg-surface-subtle h-9 border-b"></div>
		{#each [...Array(5).keys()] as rowKey (rowKey)}
			<div class="border-hairline flex items-center gap-4 border-b px-3 py-2 last:border-b-0">
				<Skeleton class="h-4 flex-1" />
				<Skeleton class="h-5 w-14 shrink-0" />
				<Skeleton class="h-5 w-20 shrink-0" />
				<Skeleton class="h-4 w-16 shrink-0" />
			</div>
		{/each}
	</div>
{/snippet}

{#snippet cardSkeleton(rows: number)}
	<div class="space-y-2 md:hidden">
		{#each [...Array(rows).keys()] as rowKey (rowKey)}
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

<svelte:head>
	<title>Home · Gefifi</title>
</svelte:head>

{#if !currentUser}
	<div class="space-y-6" aria-busy="true">
		<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
			<div class="space-y-2">
				<Skeleton class="h-3 w-24" />
				<Skeleton class="h-8 w-80 max-w-full" />
				<Skeleton class="h-4 w-64 max-w-full" />
			</div>
			<div class="flex flex-wrap gap-2">
				<Skeleton class="h-10 w-32" />
				<Skeleton class="h-10 w-28" />
			</div>
		</header>
		<Skeleton class="h-32 w-full rounded-lg" />
		<Skeleton class="h-64 w-full rounded-lg" />
	</div>
{:else}
	<div class="space-y-6">
		<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
			<div class="min-w-0">
				<p class="eyebrow-mono">{formatDate(new Date())}</p>
				<h1 class="display-md text-ink mt-1">{greeting}</h1>
				<p class="body-sm text-muted-foreground mt-1">Here is what needs your attention today.</p>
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
				{:else}
					<Button>
						{#snippet asChild(props)}
							<a {...props()} href={resolve('/opportunities')}>
								<CompassIcon aria-hidden="true" />
								Find opportunities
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

		<Card size="sm">
			<CardBody class="flex flex-col gap-4 sm:flex-row sm:items-start">
				<div
					class="border-hairline-strong text-ink flex size-8 shrink-0 items-center justify-center rounded-md border"
					aria-hidden="true"
				>
					<SparkleIcon size={16} />
				</div>

				<div class="min-w-0 flex-1">
					<h2 class="display-sm">Start with a sentence.</h2>
					<p class="body-sm text-muted-foreground mt-1 max-w-3xl">
						Describe the work or materials. Gefifi drafts the request, quote, or contract and asks
						before anything is sent.
					</p>

					<div class="mt-3 flex flex-wrap items-center gap-2">
						{#each suggestions as suggestion (suggestion.label)}
							<Button
								size="sm"
								variant="outline"
								class="btn-secondary"
								onclick={() => openAgent({ surface: 'home' }, suggestion.prompt)}
							>
								{suggestion.label}
							</Button>
						{/each}

						{#if isCustomer}
							<Button size="xs" variant="link" class="body-sm">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/requests/new?type=work')}>
										Fill a form instead
									</a>
								{/snippet}
							</Button>
						{:else}
							<Button size="xs" variant="link" class="body-sm">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/opportunities')}>Browse open requests</a>
								{/snippet}
							</Button>
						{/if}
					</div>
				</div>
			</CardBody>
		</Card>

		{#if errorMessage}
			<Alert status="error">
				<AlertIndicator>
					<WarningCircleIcon aria-hidden="true" />
				</AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">Could not load your workspace</AlertTitle>
					<AlertDescription class="body-sm">{errorMessage}</AlertDescription>
					<AlertActions>
						<Button
							size="sm"
							variant="outline"
							class="btn-secondary"
							onclick={() => void fetchData()}
						>
							Retry
						</Button>
					</AlertActions>
				</AlertContent>
			</Alert>
		{:else}
			<section aria-labelledby="needs-you-title" class="space-y-3">
				<div class="flex flex-wrap items-baseline justify-between gap-2">
					<h2 id="needs-you-title" class="display-sm">Needs you</h2>
					{#if !isLoading}
						<span class="eyebrow-mono">
							{needsItems.length}
							{needsItems.length === 1 ? 'item' : 'items'}
						</span>
					{/if}
				</div>

				{#if isLoading}
					{@render listSkeleton(2)}
				{:else if needsItems.length === 0}
					<Empty class="border-hairline-strong bg-surface gap-2 rounded-lg border-dashed px-4 py-6">
						<EmptyIcon class="text-muted-foreground bg-transparent p-0">
							<CheckCircleIcon size={20} aria-hidden="true" />
						</EmptyIcon>
						<EmptyContent>
							<EmptyTitle class="body-sm-strong">Nothing needs you right now.</EmptyTitle>
							<EmptyDescription class="caption">
								New signatures and quotes will appear here.
							</EmptyDescription>
						</EmptyContent>
					</Empty>
				{:else}
					<ul
						class="divide-hairline border-hairline bg-surface divide-y overflow-hidden rounded-lg border"
					>
						{#each needsItems as item (item.key)}
							{@const Icon = item.icon}
							<li class="flex items-center gap-3 px-3 py-2">
								<Icon size={16} class="text-muted-foreground shrink-0" aria-hidden="true" />
								<div class="min-w-0 flex-1">
									<p class="body-sm-strong text-ink truncate">{item.title}</p>
									<p class="caption text-muted-foreground truncate">{item.meta}</p>
								</div>
								<Button size="xs" variant="outline" class="btn-secondary shrink-0">
									{#snippet asChild(props)}
										<a
											{...props()}
											href={item.kind === 'contract'
												? resolve(`/contracts/${item.entityId}`)
												: item.kind === 'work'
													? resolve(`/requests/${item.entityId}?type=work&tab=quotes`)
													: item.kind === 'material'
														? resolve(`/requests/${item.entityId}?type=material&tab=quotes`)
														: resolve('/opportunities')}
											aria-label={`Open ${item.title}`}
										>
											Open
										</a>
									{/snippet}
								</Button>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
				<section
					id="opportunities"
					aria-labelledby="requests-title"
					class="min-w-0 scroll-mt-20 space-y-3 lg:col-span-2"
				>
					<div class="flex flex-wrap items-baseline justify-between gap-2">
						<div class="flex items-baseline gap-2">
							<h2 id="requests-title" class="display-sm">
								{isCustomer ? 'Requests' : 'Opportunities'}
							</h2>
							{#if isLoading}
								<Skeleton class="h-3 w-16" />
							{:else}
								<span class="eyebrow-mono">
									{formatCount(totalRequests)}
									{isCustomer ? 'active' : 'live'}
								</span>
							{/if}
						</div>

						<Button variant="link" size="xs" class="body-sm text-ink">
							{#snippet asChild(props)}
								<a
									{...props()}
									href={isCustomer ? resolve('/requests') : resolve('/opportunities')}
								>
									View all
								</a>
							{/snippet}
						</Button>
					</div>

					{#if isLoading}
						{@render cardSkeleton(3)}
						<div class="hidden md:block">
							{@render tableSkeleton()}
						</div>
					{:else if isCustomer}
						{#if customerRows.length === 0}
							<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
								<EmptyIcon class="text-muted-foreground bg-transparent p-0">
									<ClipboardTextIcon size={24} aria-hidden="true" />
								</EmptyIcon>
								<EmptyContent>
									<EmptyTitle class="display-sm">No active requests</EmptyTitle>
									<EmptyDescription class="body-sm">
										Describe the work in a sentence above, or create the request with a form.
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
						{:else}
							<ul class="space-y-2 md:hidden">
								{#each customerRows as row (row.id)}
									<li>
										<Card size="sm">
											<CardBody class="space-y-2">
												<div class="flex items-start gap-3">
													<p
														class="body-sm-strong text-ink line-clamp-2 min-w-0 flex-1"
														title={row.title}
													>
														{row.title || 'Untitled request'}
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
														<dt class="eyebrow-mono">
															{row.type === 'work' ? 'Budget' : 'Items'}
														</dt>
														<dd class="data-value text-ink truncate">
															{row.value}
														</dd>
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
										{#each customerRows as row (row.id)}
											<TableRow>
												<TableCell>
													<span class="body-sm-strong text-ink line-clamp-2" title={row.title}>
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
					{:else if providerRows.length === 0}
						<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
							<EmptyIcon class="text-muted-foreground bg-transparent p-0">
								<CompassIcon size={24} aria-hidden="true" />
							</EmptyIcon>
							<EmptyContent>
								<EmptyTitle class="display-sm">No open opportunities</EmptyTitle>
								<EmptyDescription class="body-sm">Check back soon.</EmptyDescription>
							</EmptyContent>
						</Empty>
					{:else}
						<ul class="space-y-2 md:hidden">
							{#each providerRows as row (row.id)}
								<li>
									<Card size="sm">
										<CardBody class="space-y-2">
											<div class="flex items-start gap-3">
												<p
													class="body-sm-strong text-ink line-clamp-2 min-w-0 flex-1"
													title={row.title}
												>
													{row.title || 'Untitled request'}
												</p>
												<Button size="xs" variant="outline" class="btn-secondary shrink-0">
													{#snippet asChild(props)}
														<a
															{...props()}
															href={isExpert
																? resolve(`/requests/${row.id}?type=work`)
																: resolve(`/requests/${row.id}?type=material`)}
															aria-label={`Open ${row.title}`}
														>
															Open
														</a>
													{/snippet}
												</Button>
											</div>

											<div class="flex flex-wrap items-center gap-2">
												<Badge size="sm" variant={isExpert ? 'outline' : 'secondary'}>
													{isExpert ? 'Work' : 'Material'}
												</Badge>
												<Badge size="sm" variant={requestStatusVariant(row.status)}>
													{formatStatus(row.status)}
												</Badge>
											</div>

											<dl class="border-hairline grid grid-cols-2 gap-3 border-t pt-2">
												<div class="min-w-0">
													<dt class="eyebrow-mono">
														{isExpert ? 'Budget' : 'Items'}
													</dt>
													<dd class="data-value text-ink truncate">
														{row.value}
													</dd>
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
										<TableColumnHeader>Opportunity</TableColumnHeader>
										<TableColumnHeader>Location</TableColumnHeader>
										<TableColumnHeader numeric>Budget / items</TableColumnHeader>
										<TableColumnHeader>Status</TableColumnHeader>
										<TableColumnHeader>
											<span class="sr-only">Open</span>
										</TableColumnHeader>
									</TableRow>
								</TableHeader>
								<TableBody>
									{#each providerRows as row (row.id)}
										<TableRow>
											<TableCell>
												<span class="body-sm-strong text-ink line-clamp-2" title={row.title}>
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
											<TableCell class="text-end">
												<Button size="xs" variant="ghost">
													{#snippet asChild(props)}
														<a
															{...props()}
															href={isExpert
																? resolve(`/requests/${row.id}?type=work`)
																: resolve(`/requests/${row.id}?type=material`)}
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

					{#if !isLoading && !isCustomer && totalRequests > providerRows.length}
						<p class="caption text-muted-foreground">
							Showing {providerRows.length} of {totalRequests}.
						</p>
					{/if}
				</section>

				<div class="min-w-0 space-y-6">
					<section aria-labelledby="contracts-title" class="space-y-3">
						<div class="flex items-center justify-between gap-3">
							<div class="flex items-baseline gap-2">
								<h2 id="contracts-title" class="body-sm-strong">Contracts</h2>
								{#if !isLoading}
									<span class="eyebrow-mono">{activeContracts.length}</span>
								{/if}
							</div>
							<Button variant="link" size="xs" class="body-sm text-ink">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/contracts')}>View all</a>
								{/snippet}
							</Button>
						</div>

						{#if isLoading}
							{@render listSkeleton(2)}
						{:else if visibleContracts.length === 0}
							<Empty
								class="border-hairline-strong bg-surface gap-1 rounded-lg border-dashed px-4 py-6"
							>
								<EmptyContent>
									<EmptyTitle class="body-sm-strong">No active contracts</EmptyTitle>
									<EmptyDescription class="caption">
										Signed agreements will appear here.
									</EmptyDescription>
								</EmptyContent>
							</Empty>
						{:else}
							<ul
								class="divide-hairline border-hairline bg-surface divide-y overflow-hidden rounded-lg border"
							>
								{#each visibleContracts as contract (contract.id)}
									<li class="flex items-center gap-3 px-3 py-2">
										<div class="min-w-0 flex-1">
											<p class="body-sm-strong text-ink truncate">
												{contractTitle(contract)}
											</p>
											<p class="data-value text-muted-foreground truncate">
												{formatMoney(contract.totalAmount)} ·
												{formatDate(contract.contractDate || contract.updatedAt)}
											</p>
										</div>
										<Badge size="sm" variant={contractStatusVariant(contract.status)}>
											{formatStatus(contract.status)}
										</Badge>
										<Button size="xs" variant="outline" class="btn-secondary shrink-0">
											{#snippet asChild(props)}
												<a
													{...props()}
													href={resolve(`/contracts/${contract.id}`)}
													aria-label={`Open ${contractTitle(contract)}`}
												>
													Open
												</a>
											{/snippet}
										</Button>
									</li>
								{/each}
							</ul>
						{/if}
					</section>

					<section aria-labelledby="chats-title" class="space-y-3">
						<div class="flex items-center justify-between gap-3">
							<div class="flex items-baseline gap-2">
								<h2 id="chats-title" class="body-sm-strong">Recent chats</h2>
								{#if !isLoading}
									<span class="eyebrow-mono">{recentChats.length}</span>
								{/if}
							</div>
							<Button variant="link" size="xs" class="body-sm text-ink">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/chat')}>View all</a>
								{/snippet}
							</Button>
						</div>

						{#if isLoading}
							{@render listSkeleton(2)}
						{:else if visibleChats.length === 0}
							<Empty
								class="border-hairline-strong bg-surface gap-1 rounded-lg border-dashed px-4 py-6"
							>
								<EmptyContent>
									<EmptyTitle class="body-sm-strong">No conversations yet</EmptyTitle>
									<EmptyDescription class="caption">
										Chats with experts and suppliers appear here.
									</EmptyDescription>
								</EmptyContent>
							</Empty>
						{:else}
							<ul
								class="divide-hairline border-hairline bg-surface divide-y overflow-hidden rounded-lg border"
							>
								{#each visibleChats as chat (chat.id)}
									<li class="flex items-center gap-3 px-3 py-2">
										<Avatar size="sm">
											<AvatarFallback>{chatInitials(chat.displayName)}</AvatarFallback>
										</Avatar>
										<div class="min-w-0 flex-1">
											<div class="flex items-baseline justify-between gap-2">
												<p class="body-sm-strong text-ink truncate">
													{chat.displayName}
												</p>
												<span class="data-value text-muted-foreground shrink-0">
													{formatRelativeTime(chat.updatedAt)}
												</span>
											</div>
											<p class="caption text-muted-foreground truncate">
												{chat.lastMessageSnippet}
											</p>
										</div>
										<Button size="xs" variant="outline" class="btn-secondary shrink-0">
											{#snippet asChild(props)}
												<a
													{...props()}
													href={resolve(`/chat/${chat.id}`)}
													aria-label={`Open conversation with ${chat.displayName}`}
												>
													Open
												</a>
											{/snippet}
										</Button>
									</li>
								{/each}
							</ul>
						{/if}
					</section>
				</div>
			</div>
		{/if}
	</div>
{/if}
