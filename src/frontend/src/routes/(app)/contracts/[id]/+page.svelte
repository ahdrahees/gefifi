<script lang="ts">
	import { goto } from '$app/navigation';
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
	import { Avatar, AvatarFallback } from '@moduix/svelte-tailwind/avatar';
	import { Badge, type BadgeVariant } from '@moduix/svelte-tailwind/badge';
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
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import {
		Tabs,
		TabsContent,
		TabsIndicator,
		TabsList,
		TabsTrigger
	} from '@moduix/svelte-tailwind/tabs';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import {
		ArrowLeftIcon,
		ArrowRightIcon,
		CalendarBlankIcon,
		ChatsCircleIcon,
		CheckCircleIcon,
		ClockIcon,
		CurrencyInrIcon,
		DownloadSimpleIcon,
		FileTextIcon,
		PaperclipIcon,
		PencilSimpleIcon,
		SealCheckIcon,
		SignatureIcon,
		SparkleIcon,
		WarningCircleIcon
	} from 'phosphor-svelte';
	import { openAgent, setAgentContext } from '$lib/agent/agentUi.svelte';
	import apiClient, { ApiError } from '$lib/api';
	import {
		formatDate,
		formatDateTime,
		formatFileSize,
		formatMoney,
		formatRelativeTime,
		formatStatus
	} from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import { safeUrl } from '$lib/safeUrl';
	import type { Attachment, AuthUser, Contract, ContractComment, ContractStatus } from '$lib/types';

	type TabKey = 'agreement' | 'discussion' | 'signatures' | 'files';

	const id = $derived(page.params.id ?? '');
	const activeTab = $derived.by((): TabKey => {
		const value = page.url.searchParams.get('tab');
		return value === 'discussion' || value === 'signatures' || value === 'files'
			? value
			: 'agreement';
	});

	let currentUser = $derived(authState.user);

	let contract = $state<Contract | null>(null);
	let customer = $state<AuthUser | null>(null);
	let provider = $state<AuthUser | null>(null);
	let requestTitle = $state('');

	let isLoading = $state(true);
	let notFound = $state(false);
	let accessDenied = $state(false);
	let errorMessage = $state('');
	let errorStatus = $state<number | null>(null);

	let requestSequence = 0;

	onDestroy(() => {
		requestSequence += 1;
	});

	const isCurrentUserCustomer = $derived(
		Boolean(contract && currentUser && contract.customerId === currentUser.id)
	);
	const isCurrentUserProvider = $derived(
		Boolean(contract && currentUser && contract.expertSupplierId === currentUser.id)
	);
	const isParticipant = $derived(isCurrentUserCustomer || isCurrentUserProvider);

	const providerRole = $derived(
		contract?.workRequestId ? 'Expert' : contract?.materialRequestId ? 'Supplier' : 'Provider'
	);
	const typeLabel = $derived(
		contract?.workRequestId
			? 'Expert contract'
			: contract?.materialRequestId
				? 'Material contract'
				: 'Contract'
	);
	const status = $derived(contract?.status ?? 'draft');

	const otherPartyId = $derived(
		contract ? (isCurrentUserCustomer ? contract.expertSupplierId : contract.customerId) : ''
	);
	const otherPartyUser = $derived(isCurrentUserCustomer ? provider : customer);
	const otherPartyName = $derived(
		displayName(otherPartyUser, isCurrentUserCustomer ? 'provider' : 'customer', otherPartyId)
	);
	const otherPartyInitials = $derived(initialsOf(otherPartyName));

	const title = $derived.by((): string => {
		if (!contract) return 'Contract';
		if (requestTitle.trim()) return requestTitle.trim();

		const summary = contract.agreementSummary?.trim();
		if (summary) return firstLine(summary);

		const details = contract.workDetails?.trim();
		if (details) return firstLine(details);

		return 'Contract';
	});

	const requestHref = $derived.by((): string | null => {
		if (!contract) return null;
		if (contract.workRequestId) return `/requests/${contract.workRequestId}?type=work`;
		if (contract.materialRequestId) return `/requests/${contract.materialRequestId}?type=material`;
		return null;
	});

	const comments = $derived.by((): ContractComment[] => {
		const list = contract?.comments ?? [];
		return [...list].sort((a, b) => timeOf(a.timestamp) - timeOf(b.timestamp));
	});

	const attachments = $derived.by((): Attachment[] => contract?.attachments ?? []);

	const balance = $derived.by((): number | null => {
		if (!contract || contract.totalAmount === undefined || contract.totalAmount === null) {
			return null;
		}
		return Math.max(contract.totalAmount - (contract.advanceAmount ?? 0), 0);
	});

	const signedCount = $derived(
		contract
			? Number(Boolean(contract.customerSigned)) + Number(Boolean(contract.expertSupplierSigned))
			: 0
	);

	const currentUserSigned = $derived(
		Boolean(
			contract &&
				isParticipant &&
				(isCurrentUserCustomer ? contract.customerSigned : contract.expertSupplierSigned)
		)
	);

	const currentUserSignatureTimestamp = $derived(
		isCurrentUserCustomer
			? contract?.customerSignatureTimestamp
			: contract?.expertSupplierSignatureTimestamp
	);

	const canSign = $derived(
		Boolean(
			contract &&
				isParticipant &&
				(contract.status === 'draft' || contract.status === 'awaiting_signatures') &&
				((isCurrentUserCustomer && !contract.customerSigned) ||
					(isCurrentUserProvider && !contract.expertSupplierSigned))
		)
	);

	const canComment = $derived(
		Boolean(
			contract &&
				isParticipant &&
				['draft', 'revision_requested', 'awaiting_signatures', 'signed', 'in_progress'].includes(
					contract.status
				)
		)
	);

	const canRequestRevision = $derived(
		Boolean(
			contract &&
				isParticipant &&
				(contract.status === 'draft' || contract.status === 'awaiting_signatures')
		)
	);

	const canEdit = $derived(
		Boolean(contract && isCurrentUserCustomer && contract.status === 'revision_requested')
	);

	const pageTitle = $derived(
		!id || notFound
			? 'Contract not found · Gefifi'
			: contract
				? `${title} · Gefifi`
				: 'Contract · Gefifi'
	);

	const invalidLinkMessage = $derived(
		!id
			? 'This link is missing a contract id.'
			: 'This contract could not be found. It may have been removed, or the link may be wrong.'
	);

	// Comment and action state
	let commentText = $state('');
	let isPostingComment = $state(false);
	let commentError = $state('');
	let commentNotice = $state('');

	let revisionOpen = $state(false);
	let revisionReason = $state('');
	let revisionError = $state('');
	let isSubmittingRevision = $state(false);

	let signOpen = $state(false);
	let signatureNote = $state('');
	let signError = $state('');
	let signNotice = $state('');
	let isSigning = $state(false);

	// The (app) layout only mounts children once the session is restored, so an
	// effect covers direct loads. Changing tabs does not refetch because the
	// id/user key stays the same.
	let loadedKey = '';
	$effect(() => {
		const user = authState.user;
		const token = authState.token;
		const contractId = page.params.id ?? '';

		if (!contractId) return;

		if (!user || !token) {
			loadedKey = '';
			isLoading = false;
			errorStatus = 401;
			errorMessage = 'Sign in again to view this contract.';
			return;
		}

		const key = `${user.id}:${contractId}`;
		if (key === loadedKey) return;

		loadedKey = key;
		void loadContract(contractId);
	});

	function isTabKey(value: string): value is TabKey {
		return (
			value === 'agreement' || value === 'discussion' || value === 'signatures' || value === 'files'
		);
	}

	function selectTab(value: string): void {
		if (!isTabKey(value) || !id) return;

		const url = new URL(page.url);
		url.searchParams.set('tab', value);
		void goto(resolve(`/contracts/${encodeURIComponent(id)}${url.search}${url.hash}`), {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
	}

	function timeOf(value: string | undefined): number {
		if (!value) return 0;
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function firstLine(value: string, maxLength = 100): string {
		const line = value.split(/\r?\n/)[0]?.trim() ?? '';
		return line.length > maxLength ? `${line.slice(0, maxLength)}…` : line;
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

	function initialsOf(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return 'C';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
	}

	function contractStatusVariant(value: ContractStatus): BadgeVariant {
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
		return variants[value] ?? 'outline';
	}

	function commentTypeVariant(type: ContractComment['type']): BadgeVariant {
		if (type === 'revision_request') return 'warning';
		if (type === 'signature_comment') return 'success';
		return 'outline';
	}

	function commentTypeLabel(type: ContractComment['type']): string {
		if (type === 'revision_request') return 'Revision request';
		if (type === 'signature_comment') return 'Signature note';
		return 'Comment';
	}

	function authorUser(authorId: string): AuthUser | null {
		if (customer?.id === authorId) return customer;
		if (provider?.id === authorId) return provider;
		if (currentUser?.id === authorId) return currentUser;
		return null;
	}

	function authorName(authorId: string): string {
		const user = authorUser(authorId);
		if (!user) return `User ${authorId.slice(0, 8)}`;
		const role = contract && authorId === contract.customerId ? 'customer' : 'provider';
		return displayName(user, role, authorId);
	}

	function errorText(error: unknown, fallback: string): string {
		if (error instanceof ApiError) {
			if (error.status === 401) return 'Your session has expired. Sign in again to continue.';
			if (error.status === 403) return 'You do not have access to this contract.';
			return error.data?.message || error.message || fallback;
		}
		if (error instanceof Error) return error.message;
		return fallback;
	}

	function isNotFound(error: unknown): boolean {
		return error instanceof ApiError && error.status === 404;
	}

	function isForbidden(error: unknown): boolean {
		return error instanceof ApiError && error.status === 403;
	}

	async function loadProfile(userId: string): Promise<AuthUser | null> {
		try {
			return await apiClient.getUserById(userId);
		} catch {
			return null;
		}
	}

	async function loadRequestTitle(data: Contract): Promise<string> {
		try {
			if (data.workRequestId) {
				const request = (await apiClient.getWorkRequestById(data.workRequestId)) as {
					title?: string;
				};
				return request.title?.trim() ?? '';
			}

			if (data.materialRequestId) {
				const request = (await apiClient.getMaterialRequestById(data.materialRequestId)) as {
					title?: string;
				};
				return request.title?.trim() ?? '';
			}
		} catch {
			// Enrichment is best-effort; the contract itself still renders.
		}

		return '';
	}

	async function loadRelated(data: Contract, sequence: number): Promise<void> {
		const [customerProfile, providerProfile, relatedTitle] = await Promise.all([
			loadProfile(data.customerId),
			loadProfile(data.expertSupplierId),
			loadRequestTitle(data)
		]);

		if (sequence !== requestSequence) return;

		customer = customerProfile;
		provider = providerProfile;
		requestTitle = relatedTitle;

		setAgentContext({
			surface: 'contract',
			entityType: 'contract',
			entityId: data.id,
			title: relatedTitle || firstLine(data.agreementSummary || data.workDetails || 'Contract')
		});
	}

	async function loadContract(contractId: string): Promise<void> {
		const sequence = ++requestSequence;

		isLoading = true;
		notFound = false;
		accessDenied = false;
		errorMessage = '';
		errorStatus = null;
		contract = null;
		customer = null;
		provider = null;
		requestTitle = '';
		commentText = '';
		commentError = '';
		commentNotice = '';
		signNotice = '';
		signError = '';
		revisionError = '';

		try {
			const data = await apiClient.getContractById(contractId);
			if (sequence !== requestSequence) return;

			contract = data;
			isLoading = false;

			setAgentContext({
				surface: 'contract',
				entityType: 'contract',
				entityId: data.id,
				title: firstLine(data.agreementSummary || data.workDetails || 'Contract')
			});

			void loadRelated(data, sequence);
		} catch (error: unknown) {
			if (sequence !== requestSequence) return;

			if (isNotFound(error)) {
				notFound = true;
			} else if (isForbidden(error)) {
				accessDenied = true;
			} else {
				if (error instanceof ApiError) errorStatus = error.status;
				errorMessage = errorText(error, 'Could not load this contract.');
			}
		} finally {
			if (sequence === requestSequence) isLoading = false;
		}
	}

	// The signing route returns the contract before it appends a signature
	// comment, so refresh once after a successful signature.
	async function refreshContract(contractId: string): Promise<void> {
		try {
			const latest = await apiClient.getContractById(contractId);
			if (contract?.id === contractId) contract = latest;
		} catch {
			// The signature already succeeded; keep the local contract.
		}
	}

	async function submitComment(): Promise<void> {
		if (!contract || !commentText.trim() || isPostingComment) return;

		isPostingComment = true;
		commentError = '';
		commentNotice = '';

		try {
			const result = await apiClient.addContractComment(contract.id, {
				comment: commentText.trim(),
				type: 'general'
			});
			contract = result.contract;
			commentText = '';
			commentNotice = 'Comment posted.';
		} catch (error: unknown) {
			commentError = errorText(error, 'Could not post the comment.');
		} finally {
			isPostingComment = false;
		}
	}

	function openRevisionDialog(): void {
		if (!canRequestRevision) return;
		revisionReason = '';
		revisionError = '';
		revisionOpen = true;
	}

	async function submitRevision(): Promise<void> {
		if (!contract || !revisionReason.trim() || isSubmittingRevision) return;

		isSubmittingRevision = true;
		revisionError = '';

		try {
			const result = await apiClient.addContractComment(contract.id, {
				comment: revisionReason.trim(),
				type: 'revision_request'
			});
			contract = result.contract;
			revisionOpen = false;
			revisionReason = '';
			commentNotice = 'Revision requested. The contract is paused until the customer updates it.';
		} catch (error: unknown) {
			revisionError = errorText(error, 'Could not send the revision request.');
		} finally {
			isSubmittingRevision = false;
		}
	}

	function openSignDialog(): void {
		if (!canSign) return;
		signatureNote = '';
		signError = '';
		signOpen = true;
	}

	async function submitSignature(): Promise<void> {
		if (!contract || !canSign || isSigning) return;

		isSigning = true;
		signError = '';

		try {
			const updated = await apiClient.signContract(contract.id, {
				signatureComment: signatureNote.trim() || undefined
			});
			contract = updated;
			signOpen = false;
			signatureNote = '';
			signNotice = 'Your signature was recorded on the contract.';
			void refreshContract(contract.id);
		} catch (error: unknown) {
			signError = errorText(error, 'Could not sign the contract.');
		} finally {
			isSigning = false;
		}
	}

	function retry(): void {
		if (!id) return;
		void loadContract(id);
	}

	function askGefifi(): void {
		openAgent({
			surface: 'contract',
			entityType: 'contract',
			entityId: id,
			title
		});
	}
</script>

<svelte:head>
	<title>{pageTitle}</title>
</svelte:head>

{#snippet backToContracts()}
	<Button variant="link" size="xs" class="body-sm px-0">
		{#snippet asChild(props)}
			<a {...props()} href={resolve('/contracts')}>
				<ArrowLeftIcon aria-hidden="true" />
				Contracts
			</a>
		{/snippet}
	</Button>
{/snippet}

{#snippet retryAlert(titleText: string, message: string, onRetry: () => void)}
	<Alert status="error">
		<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
		<AlertContent>
			<AlertTitle>{titleText}</AlertTitle>
			<AlertDescription>{message}</AlertDescription>
		</AlertContent>
		<AlertActions>
			<Button size="sm" onclick={onRetry}>Retry</Button>
			{#if errorStatus === 401}
				<Button size="sm" variant="link">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/auth/login')}>Sign in</a>
					{/snippet}
				</Button>
			{/if}
		</AlertActions>
	</Alert>
{/snippet}

{#snippet loadingSkeleton()}
	<div class="space-y-6" aria-busy="true">
		<div class="space-y-3">
			<div class="flex gap-2">
				<Skeleton class="h-6 w-28" />
				<Skeleton class="h-6 w-24" />
			</div>
			<Skeleton class="h-8 w-2/3 max-w-2xl" />
			<div class="flex flex-wrap gap-4">
				<Skeleton class="h-4 w-40 max-w-full" />
				<Skeleton class="h-4 w-32" />
				<Skeleton class="h-4 w-28" />
			</div>
		</div>
		<div class="border-hairline flex gap-4 border-b pb-2">
			{#each ['Agreement', 'Discussion', 'Signatures', 'Files'] as tab (tab)}
				<Skeleton class="h-6 w-20" />
			{/each}
		</div>
		<div class="grid gap-6 lg:grid-cols-3">
			<div class="space-y-3 lg:col-span-2">
				<Skeleton class="h-4 w-24" />
				<Skeleton class="h-20 w-full" />
				<Skeleton class="h-4 w-32" />
				<Skeleton class="h-40 w-full" />
			</div>
			<Skeleton class="h-64 w-full rounded-lg" />
		</div>
	</div>
{/snippet}

<div class="space-y-6">
	{#if id}
		{@render backToContracts()}
	{/if}

	{#if !id}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<p class="eyebrow-mono">Not found</p>
				<EmptyTitle class="display-sm">Contract not found</EmptyTitle>
				<EmptyDescription class="body-sm">{invalidLinkMessage}</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/contracts')}>Back to contracts</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else if notFound}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<p class="eyebrow-mono">Not found</p>
				<EmptyTitle class="display-sm">Contract not found</EmptyTitle>
				<EmptyDescription class="body-sm">{invalidLinkMessage}</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/contracts')}>Back to contracts</a>
					{/snippet}
				</Button>
				<Button size="sm" variant="outline" class="btn-secondary" onclick={retry}>Retry</Button>
			</EmptyActions>
		</Empty>
	{:else if accessDenied}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<p class="eyebrow-mono">Restricted</p>
				<EmptyTitle class="display-sm">You cannot view this contract</EmptyTitle>
				<EmptyDescription class="body-sm">
					This contract belongs to other parties. Open it from your own Contracts list.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/contracts')}>Back to contracts</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else if isLoading}
		{@render loadingSkeleton()}
	{:else if errorMessage}
		{@render retryAlert('Could not load this contract', errorMessage, retry)}
	{:else if contract}
		{@const contractId = contract.id}
		<header class="space-y-4">
			<div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
				<div class="min-w-0 space-y-2">
					<div class="flex flex-wrap items-center gap-2">
						<Badge variant={contract.workRequestId ? 'outline' : 'secondary'}>{typeLabel}</Badge>
						<Badge variant={contractStatusVariant(contract.status)}>
							{formatStatus(contract.status)}
						</Badge>
					</div>

					<h1 class="display-md text-ink min-w-0 break-words">{title}</h1>

					<div class="body-sm text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
						<span class="inline-flex min-w-0 items-center gap-2">
							<Avatar size="xs">
								<AvatarFallback>{otherPartyInitials}</AvatarFallback>
							</Avatar>
							<span class="truncate">{otherPartyName}</span>
						</span>
						<span class="inline-flex items-center gap-1.5">
							<CurrencyInrIcon size={14} aria-hidden="true" />
							<span class="data-value">{formatMoney(contract.totalAmount)}</span>
						</span>
						<span class="inline-flex items-center gap-1.5">
							<CalendarBlankIcon size={14} aria-hidden="true" />
							Contract date {formatDate(contract.contractDate)}
						</span>
						<span
							class="inline-flex items-center gap-1.5"
							title={formatDateTime(contract.updatedAt)}
						>
							<ClockIcon size={14} aria-hidden="true" />
							Updated {formatRelativeTime(contract.updatedAt)}
						</span>
					</div>
				</div>

				<div class="flex shrink-0 flex-wrap gap-2">
					{#if requestHref}
						<Button variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a {...props()} href={resolve(requestHref as '/requests')}>
									<ArrowRightIcon aria-hidden="true" />
									Source request
								</a>
							{/snippet}
						</Button>
					{/if}
					{#if canEdit}
						<Button variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/(app)/contracts/[id]/edit', { id: contractId })}>
									<PencilSimpleIcon aria-hidden="true" />
									Edit contract
								</a>
							{/snippet}
						</Button>
					{/if}
					<Button variant="outline" class="btn-secondary" onclick={askGefifi}>
						<SparkleIcon aria-hidden="true" />
						Ask Gefifi
					</Button>
				</div>
			</div>
		</header>

		<Tabs
			value={activeTab}
			onValueChange={(details) => selectTab(details.value)}
			size="sm"
			variant="line"
			aria-label="Contract sections"
		>
			<TabsList class="w-full overflow-x-auto">
				<TabsIndicator />
				<TabsTrigger value="agreement">Agreement</TabsTrigger>
				<TabsTrigger value="discussion">
					Discussion
					{#if comments.length > 0}
						<Badge size="sm" variant="secondary">{comments.length}</Badge>
					{/if}
				</TabsTrigger>
				<TabsTrigger value="signatures">
					Signatures
					{#if signedCount > 0}
						<Badge size="sm" variant="secondary">{signedCount}/2</Badge>
					{/if}
				</TabsTrigger>
				<TabsTrigger value="files">
					Files
					{#if attachments.length > 0}
						<Badge size="sm" variant="secondary">{attachments.length}</Badge>
					{/if}
				</TabsTrigger>
			</TabsList>

			<TabsContent value="agreement" class="pt-4">
				<div class="grid gap-6 lg:grid-cols-3">
					<div class="space-y-6 lg:col-span-2">
						<section aria-labelledby="contract-summary">
							<h2 id="contract-summary" class="eyebrow-mono">Agreement summary</h2>
							<p class="body-md text-ink mt-2 break-words whitespace-pre-line">
								{contract.agreementSummary?.trim() || 'No summary was recorded for this contract.'}
							</p>
						</section>

						<section aria-labelledby="contract-scope">
							<h2 id="contract-scope" class="eyebrow-mono">
								{contract.workRequestId ? 'Scope of work' : 'Materials and supply'}
							</h2>
							<p class="body-md text-ink mt-2 break-words whitespace-pre-line">
								{contract.workDetails?.trim() || 'No detailed scope was recorded.'}
							</p>
						</section>

						<section aria-labelledby="contract-payment">
							<h2 id="contract-payment" class="eyebrow-mono">Payment</h2>
							<dl class="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-3">
								<div>
									<dt class="caption text-muted-foreground">Total value</dt>
									<dd class="data-value-lg text-ink mt-0.5">
										{formatMoney(contract.totalAmount)}
									</dd>
								</div>
								<div>
									<dt class="caption text-muted-foreground">Advance</dt>
									<dd class="data-value text-ink mt-0.5">
										{formatMoney(contract.advanceAmount)}
									</dd>
								</div>
								<div>
									<dt class="caption text-muted-foreground">Balance</dt>
									<dd class="data-value text-ink mt-0.5">{formatMoney(balance)}</dd>
								</div>
							</dl>
							<div class="mt-4">
								<h3 class="caption text-muted-foreground">Payment terms</h3>
								<p class="body-sm text-ink mt-1 break-words whitespace-pre-line">
									{contract.paymentTerms?.trim() || 'No payment terms were recorded.'}
								</p>
							</div>
						</section>

						<section aria-labelledby="contract-timeline">
							<h2 id="contract-timeline" class="eyebrow-mono">Timeline</h2>
							<dl class="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2">
								<div>
									<dt class="caption text-muted-foreground">Contract date</dt>
									<dd class="data-value text-ink mt-0.5">{formatDate(contract.contractDate)}</dd>
								</div>
								<div>
									<dt class="caption text-muted-foreground">Start date</dt>
									<dd class="data-value text-ink mt-0.5">{formatDate(contract.startDate)}</dd>
								</div>
								<div>
									<dt class="caption text-muted-foreground">Expected completion</dt>
									<dd class="data-value text-ink mt-0.5">
										{formatDate(contract.expectedCompletionDate)}
									</dd>
								</div>
								<div>
									<dt class="caption text-muted-foreground">Actual completion</dt>
									<dd class="data-value text-ink mt-0.5">
										{formatDate(contract.actualCompletionDate)}
									</dd>
								</div>
								<div>
									<dt class="caption text-muted-foreground">Warranty</dt>
									<dd class="body-sm text-ink mt-0.5">
										{contract.warrantyPeriod?.trim() || '—'}
									</dd>
								</div>
							</dl>
						</section>

						<section aria-labelledby="contract-terms">
							<h2 id="contract-terms" class="eyebrow-mono">Terms and cancellation</h2>
							<div class="mt-3 space-y-4">
								<div>
									<h3 class="caption text-muted-foreground">Terms and conditions</h3>
									<p class="body-sm text-ink mt-1 break-words whitespace-pre-line">
										{contract.termsAndConditions?.trim() || 'No additional terms were provided.'}
									</p>
								</div>
								<div>
									<h3 class="caption text-muted-foreground">Cancellation policy</h3>
									<p class="body-sm text-ink mt-1 break-words whitespace-pre-line">
										{contract.cancellationPolicy?.trim() || 'No cancellation policy was recorded.'}
									</p>
								</div>
							</div>
						</section>
					</div>

					<aside class="space-y-4">
						<Card size="sm">
							<CardBody class="p-0">
								<h2 class="eyebrow-mono px-4 pt-4 pb-2">Contract facts</h2>
								<dl class="divide-hairline border-hairline divide-y border-t">
									<div class="flex items-start justify-between gap-4 px-4 py-2.5">
										<dt class="caption text-muted-foreground shrink-0 pt-0.5">Contract ID</dt>
										<dd class="data-value text-ink min-w-0 text-end break-all">{contract.id}</dd>
									</div>
									<div class="flex items-start justify-between gap-4 px-4 py-2.5">
										<dt class="caption text-muted-foreground shrink-0 pt-0.5">Type</dt>
										<dd class="body-sm text-ink min-w-0 text-end">{typeLabel}</dd>
									</div>
									{#if requestHref}
										<div class="flex items-start justify-between gap-4 px-4 py-2.5">
											<dt class="caption text-muted-foreground shrink-0 pt-0.5">Source</dt>
											<dd class="min-w-0 text-end">
												<a
													href={resolve(requestHref as '/requests')}
													class="body-sm text-brand break-words hover:underline"
												>
													Open request
												</a>
											</dd>
										</div>
									{/if}
									<div class="flex items-start justify-between gap-4 px-4 py-2.5">
										<dt class="caption text-muted-foreground shrink-0 pt-0.5">Created</dt>
										<dd class="data-value text-ink min-w-0 text-end">
											{formatDate(contract.createdAt)}
										</dd>
									</div>
									<div class="flex items-start justify-between gap-4 px-4 py-2.5">
										<dt class="caption text-muted-foreground shrink-0 pt-0.5">Last updated</dt>
										<dd class="data-value text-ink min-w-0 text-end">
											{formatDateTime(contract.updatedAt)}
										</dd>
									</div>
								</dl>
							</CardBody>
						</Card>
					</aside>
				</div>
			</TabsContent>

			<TabsContent value="discussion" class="pt-4">
				<div class="max-w-3xl space-y-5">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h2 class="eyebrow-mono">Discussion</h2>
						{#if canRequestRevision}
							<Button
								size="sm"
								variant="outline"
								class="btn-secondary"
								onclick={openRevisionDialog}
							>
								<PencilSimpleIcon aria-hidden="true" />
								Request revision
							</Button>
						{/if}
					</div>

					{#if canComment}
						<Card size="sm">
							<CardBody class="space-y-3">
								<Field>
									<FieldLabel for="new-contract-comment">Add a comment</FieldLabel>
									<Textarea
										id="new-contract-comment"
										bind:value={commentText}
										rows={3}
										placeholder="Ask a question or record an agreement note."
									/>
									<FieldHelperText>
										Comments are visible to both parties and stored on the contract.
									</FieldHelperText>
								</Field>
								<div class="flex justify-end">
									<Button
										size="sm"
										onclick={submitComment}
										loading={isPostingComment}
										loadingText="Posting"
										disabled={!commentText.trim() || isPostingComment}
									>
										Post comment
									</Button>
								</div>
							</CardBody>
						</Card>
					{:else}
						<p class="caption text-muted-foreground">
							Comments are closed while the contract is {formatStatus(status).toLowerCase()}.
						</p>
					{/if}

					{#if commentNotice}
						<Alert status="success">
							<AlertIndicator><CheckCircleIcon aria-hidden="true" /></AlertIndicator>
							<AlertContent>
								<AlertDescription class="body-sm">{commentNotice}</AlertDescription>
							</AlertContent>
						</Alert>
					{/if}

					{#if commentError}
						<Alert status="error">
							<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
							<AlertContent>
								<AlertTitle class="body-sm-strong">Comment not posted</AlertTitle>
								<AlertDescription class="body-sm">{commentError}</AlertDescription>
							</AlertContent>
						</Alert>
					{/if}

					{#if comments.length === 0}
						<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
							<EmptyIcon class="text-muted-foreground bg-transparent p-0">
								<ChatsCircleIcon size={24} aria-hidden="true" />
							</EmptyIcon>
							<EmptyContent>
								<EmptyTitle class="display-sm">No discussion yet</EmptyTitle>
								<EmptyDescription class="body-sm">
									Questions, revision requests, and signature notes will appear here.
								</EmptyDescription>
							</EmptyContent>
						</Empty>
					{:else}
						<ol class="space-y-5">
							{#each comments as comment (comment.id)}
								{@const name = authorName(comment.authorId)}
								<li class="flex items-start gap-3">
									<Avatar size="sm" class="shrink-0">
										<AvatarFallback>{initialsOf(name)}</AvatarFallback>
									</Avatar>
									<div class="min-w-0 flex-1">
										<div class="flex flex-wrap items-center gap-2">
											<span class="body-sm-strong text-ink">{name}</span>
											<Badge size="sm" variant={commentTypeVariant(comment.type)}>
												{commentTypeLabel(comment.type)}
											</Badge>
											<time class="data-value text-muted-foreground" datetime={comment.timestamp}>
												{formatDateTime(comment.timestamp)}
											</time>
										</div>
										<p class="body-sm text-ink mt-1 break-words whitespace-pre-line">
											{comment.comment}
										</p>
										{#if comment.attachments?.length}
											<ul class="mt-2 space-y-1">
												{#each comment.attachments as file, index (`${comment.id}-${file.filePath}-${index}`)}
													<li>
														<a
															href={safeUrl(file.filePath) ?? undefined}
															target="_blank"
															rel="external noopener noreferrer"
															class="text-brand caption inline-flex max-w-full items-center gap-1.5 hover:underline"
														>
															<PaperclipIcon size={12} aria-hidden="true" />
															<span class="truncate">{file.fileName}</span>
														</a>
													</li>
												{/each}
											</ul>
										{/if}
									</div>
								</li>
							{/each}
						</ol>
					{/if}
				</div>
			</TabsContent>

			<TabsContent value="signatures" class="pt-4">
				<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
					<div class="space-y-4">
						{#if signNotice}
							<Alert status="success">
								<AlertIndicator><CheckCircleIcon aria-hidden="true" /></AlertIndicator>
								<AlertContent>
									<AlertDescription class="body-sm">{signNotice}</AlertDescription>
								</AlertContent>
							</Alert>
						{/if}

						<ul
							class="divide-hairline border-hairline bg-surface divide-y overflow-hidden rounded-lg border"
						>
							<li class="flex flex-wrap items-center gap-3 px-4 py-3">
								<Avatar size="sm">
									<AvatarFallback
										>{initialsOf(
											displayName(customer, 'customer', contract.customerId)
										)}</AvatarFallback
									>
								</Avatar>
								<div class="min-w-0 flex-1">
									<div class="flex flex-wrap items-center gap-2">
										<span class="body-sm-strong text-ink">
											{displayName(customer, 'customer', contract.customerId)}
										</span>
										<Badge size="sm" variant="outline">Customer</Badge>
										{#if isCurrentUserCustomer}
											<Badge size="sm" variant="secondary">You</Badge>
										{/if}
									</div>
									<p class="caption text-muted-foreground">
										{contract.customerSigned
											? `Signed ${formatDateTime(contract.customerSignatureTimestamp)}`
											: 'Awaiting signature'}
									</p>
								</div>
								<Badge size="sm" variant={contract.customerSigned ? 'success' : 'warning'}>
									{contract.customerSigned ? 'Signed' : 'Pending'}
								</Badge>
							</li>

							<li class="flex flex-wrap items-center gap-3 px-4 py-3">
								<Avatar size="sm">
									<AvatarFallback
										>{initialsOf(
											displayName(provider, 'provider', contract.expertSupplierId)
										)}</AvatarFallback
									>
								</Avatar>
								<div class="min-w-0 flex-1">
									<div class="flex flex-wrap items-center gap-2">
										<span class="body-sm-strong text-ink">
											{displayName(provider, 'provider', contract.expertSupplierId)}
										</span>
										<Badge size="sm" variant="outline">{providerRole}</Badge>
										{#if isCurrentUserProvider}
											<Badge size="sm" variant="secondary">You</Badge>
										{/if}
									</div>
									<p class="caption text-muted-foreground">
										{contract.expertSupplierSigned
											? `Signed ${formatDateTime(contract.expertSupplierSignatureTimestamp)}`
											: 'Awaiting signature'}
									</p>
								</div>
								<Badge size="sm" variant={contract.expertSupplierSigned ? 'success' : 'warning'}>
									{contract.expertSupplierSigned ? 'Signed' : 'Pending'}
								</Badge>
							</li>
						</ul>

						<p class="caption text-muted-foreground">
							A contract becomes active when both parties have signed. Signing records your name,
							role, and the time on this agreement.
						</p>
					</div>

					<aside>
						<Card size="sm">
							<CardBody class="space-y-3">
								{#if canSign}
									<p class="eyebrow-mono">Your signature</p>
									<p class="body-sm text-muted-foreground">
										Review the agreement before signing. You can add an optional note that is stored
										with your signature.
									</p>
									<Button class="w-full" onclick={openSignDialog}>
										<SignatureIcon aria-hidden="true" />
										Sign contract
									</Button>
								{:else if currentUserSigned}
									<p class="eyebrow-mono">Your signature</p>
									<div class="flex items-center gap-2">
										<SealCheckIcon size={18} class="text-success-ink" aria-hidden="true" />
										<p class="body-sm-strong text-ink">Signed</p>
									</div>
									<p class="caption text-muted-foreground">
										Recorded {formatDateTime(currentUserSignatureTimestamp)}.
									</p>
									{#if contract.status === 'awaiting_signatures'}
										<p class="caption text-muted-foreground">Waiting on the other party to sign.</p>
									{/if}
								{:else}
									<p class="eyebrow-mono">Your signature</p>
									<p class="body-sm text-muted-foreground">
										{#if contract.status === 'draft' || contract.status === 'awaiting_signatures'}
											Signing is available to both parties on this contract.
										{:else}
											This contract is {formatStatus(contract.status).toLowerCase()}, so signing is
											closed.
										{/if}
									</p>
								{/if}
							</CardBody>
						</Card>
					</aside>
				</div>
			</TabsContent>

			<TabsContent value="files" class="pt-4">
				<div class="max-w-3xl space-y-3">
					<h2 class="eyebrow-mono">Contract documents</h2>

					{#if attachments.length === 0}
						<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
							<EmptyIcon class="text-muted-foreground bg-transparent p-0">
								<FileTextIcon size={24} aria-hidden="true" />
							</EmptyIcon>
							<EmptyContent>
								<EmptyTitle class="display-sm">No files attached</EmptyTitle>
								<EmptyDescription class="body-sm">
									Documents attached to this contract will be listed here.
								</EmptyDescription>
							</EmptyContent>
						</Empty>
					{:else}
						<ul
							class="divide-hairline border-hairline bg-surface divide-y overflow-hidden rounded-lg border"
						>
							{#each attachments as file, index (`${file.filePath}-${index}`)}
								<li>
									<a
										href={safeUrl(file.filePath) ?? undefined}
										target="_blank"
										rel="external noopener noreferrer"
										class="hover:bg-surface-subtle flex items-center gap-3 px-3 py-2"
									>
										<FileTextIcon
											size={16}
											class="text-muted-foreground shrink-0"
											aria-hidden="true"
										/>
										<span class="min-w-0 flex-1">
											<span class="body-sm-strong text-ink block truncate">
												{file.fileName || `Attachment ${index + 1}`}
											</span>
											<span class="caption text-muted-foreground block truncate">
												{[file.fileType?.trim(), file.size > 0 ? formatFileSize(file.size) : '']
													.filter(Boolean)
													.join(' · ') || 'Attachment'}
											</span>
										</span>
										<DownloadSimpleIcon
											size={16}
											class="text-muted-foreground shrink-0"
											aria-hidden="true"
										/>
									</a>
								</li>
							{/each}
						</ul>
						<p class="caption text-muted-foreground">
							Files open in a new tab. Only contract parties can access them.
						</p>
					{/if}
				</div>
			</TabsContent>
		</Tabs>
	{:else}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Contract unavailable</EmptyTitle>
				<EmptyDescription class="body-sm">
					The contract could not be displayed. Retry or return to your contracts list.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm" onclick={retry}>Retry</Button>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/contracts')}>Back to contracts</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{/if}
</div>

<Dialog bind:open={signOpen}>
	<DialogBackdrop />
	<DialogPositioner>
		<DialogContent size="md">
			<DialogHeader>
				<DialogTitle class="display-sm">Sign this contract</DialogTitle>
				<DialogCloseIcon />
				<DialogDescription class="body-sm">
					Signing records your name, role, and timestamp on this agreement. Review every term before
					you continue.
				</DialogDescription>
			</DialogHeader>

			<DialogBody class="space-y-4">
				{#if signError}
					<Alert status="error">
						<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
						<AlertContent>
							<AlertTitle class="body-sm-strong">Contract not signed</AlertTitle>
							<AlertDescription class="body-sm">{signError}</AlertDescription>
						</AlertContent>
					</Alert>
				{/if}

				<Field>
					<FieldLabel for="signature-note">Note (optional)</FieldLabel>
					<Textarea
						id="signature-note"
						bind:value={signatureNote}
						rows={3}
						placeholder="e.g. Approved with the agreed start date."
					/>
					<FieldHelperText>
						Stored as a signature note on the contract, visible to both parties.
					</FieldHelperText>
				</Field>
			</DialogBody>

			<DialogFooter>
				<DialogCloseTrigger>
					{#snippet asChild(props)}
						<Button {...props()} variant="outline" class="btn-secondary">Cancel</Button>
					{/snippet}
				</DialogCloseTrigger>
				<Button onclick={submitSignature} loading={isSigning} loadingText="Signing">
					<SignatureIcon aria-hidden="true" />
					Sign contract
				</Button>
			</DialogFooter>
		</DialogContent>
	</DialogPositioner>
</Dialog>

<Dialog bind:open={revisionOpen}>
	<DialogBackdrop />
	<DialogPositioner>
		<DialogContent size="md">
			<DialogHeader>
				<DialogTitle class="display-sm">Request a revision</DialogTitle>
				<DialogCloseIcon />
				<DialogDescription class="body-sm">
					This pauses signing and moves the contract back to revision requested. The customer can
					then update the terms.
				</DialogDescription>
			</DialogHeader>

			<DialogBody class="space-y-4">
				{#if revisionError}
					<Alert status="error">
						<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
						<AlertContent>
							<AlertTitle class="body-sm-strong">Revision not requested</AlertTitle>
							<AlertDescription class="body-sm">{revisionError}</AlertDescription>
						</AlertContent>
					</Alert>
				{/if}

				<Field>
					<FieldLabel for="revision-reason">What needs to change?</FieldLabel>
					<Textarea
						id="revision-reason"
						bind:value={revisionReason}
						rows={4}
						placeholder="Describe the amount, date, scope, or term that needs revising."
					/>
					<FieldHelperText>Be specific; this note is visible to both parties.</FieldHelperText>
				</Field>
			</DialogBody>

			<DialogFooter>
				<DialogCloseTrigger>
					{#snippet asChild(props)}
						<Button {...props()} variant="outline" class="btn-secondary">Cancel</Button>
					{/snippet}
				</DialogCloseTrigger>
				<Button
					onclick={submitRevision}
					loading={isSubmittingRevision}
					loadingText="Sending"
					disabled={!revisionReason.trim() || isSubmittingRevision}
				>
					Send revision request
				</Button>
			</DialogFooter>
		</DialogContent>
	</DialogPositioner>
</Dialog>
