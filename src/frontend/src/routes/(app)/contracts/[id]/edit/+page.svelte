<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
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
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import {
		ArrowLeftIcon,
		ArrowSquareOutIcon,
		PencilSimpleIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import { setAgentContext } from '$lib/agent/agentUi.svelte';
	import type { AgentContext } from '$lib/agent/types';
	import apiClient, { ApiError, type ContractData } from '$lib/api';
	import ContractForm from '$lib/contracts/ContractForm.svelte';
	import type { ContractFormValues, ContractRequestContext } from '$lib/contracts/types';
	import { formatStatus } from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import type { Attachment, Contract, ContractStatus } from '$lib/types';

	let contractId = $derived(page.params.id ?? '');
	let contract = $state<Contract | null>(null);
	let isLoading = $state(true);
	let notFound = $state(false);
	let forbidden = $state(false);
	let errorMessage = $state('');
	let fatalError = $state('');
	let dirty = $state(false);
	let loadedKey = '';
	let requestSequence = 0;
	let saved = false;

	onDestroy(() => {
		requestSequence += 1;
	});

	const isCustomer = $derived(authState.user?.userType === 'customer');
	const editable = $derived(contract?.status === 'revision_requested');
	const ownsContract = $derived(
		!!contract && !!authState.user && contract.customerId === authState.user.id
	);
	const requestContext = $derived.by((): ContractRequestContext | null => {
		if (!contract) return null;
		const id = contract.workRequestId || contract.materialRequestId;
		if (!id) return null;
		const type = contract.workRequestId ? 'work' : 'material';
		return {
			id,
			type,
			title: type === 'work' ? 'Linked work request' : 'Linked material request',
			href: `/requests/${id}?type=${type}`
		};
	});
	const contractHref = $derived(contractId ? `/contracts/${contractId}` : '/contracts');

	function messageFor(cause: unknown, fallback: string): string {
		return cause instanceof Error && cause.message ? cause.message : fallback;
	}

	function notEditableDescription(status: ContractStatus): string {
		switch (status) {
			case 'draft':
				return 'This contract is still a draft. Edits are accepted only after a revision is requested from the contract page.';
			case 'awaiting_signatures':
				return 'This contract is out for signature. If the terms need to change, a party must request a revision first.';
			case 'signed':
				return 'This contract is signed. Signed terms cannot be edited.';
			case 'in_progress':
				return 'Work is already in progress. Request a revision before changing the agreed terms.';
			case 'completed':
				return 'This contract is completed and kept as a record.';
			case 'disputed':
				return 'This contract is in dispute. Resolve it through the contract discussion before changing terms.';
			case 'cancelled':
			case 'terminated':
				return 'This contract is closed and can no longer be edited.';
			default:
				return 'This contract can only be edited when a revision has been requested.';
		}
	}

	function firstContextLine(value: string | undefined): string {
		const line = (value ?? '').split('\n')[0]?.trim() ?? '';
		return line.slice(0, 100);
	}

	function contractEditAgentContext(loaded: Contract): AgentContext {
		return {
			surface: 'contract',
			entityType: 'contract',
			entityId: loaded.id,
			title: firstContextLine(loaded.agreementSummary || loaded.workDetails) || 'Contract'
		};
	}

	async function loadContract(id: string): Promise<void> {
		const sequence = ++requestSequence;
		isLoading = true;
		notFound = false;
		forbidden = false;
		errorMessage = '';
		fatalError = '';
		saved = false;

		try {
			const loaded = await apiClient.getContractById(id);
			if (sequence !== requestSequence) return;
			contract = loaded;
			setAgentContext(contractEditAgentContext(loaded));
		} catch (cause) {
			if (sequence !== requestSequence) return;
			setAgentContext({ surface: 'contract' });
			if (cause instanceof ApiError && cause.status === 404) {
				notFound = true;
			} else if (cause instanceof ApiError && (cause.status === 403 || cause.status === 401)) {
				forbidden = true;
			} else {
				errorMessage = messageFor(cause, 'Could not load this contract.');
			}
		} finally {
			if (sequence === requestSequence) isLoading = false;
		}
	}

	async function handleSubmit(values: ContractFormValues): Promise<void> {
		const existing = contract;
		if (!existing) throw new Error('The contract is no longer loaded. Reload the page.');
		if (existing.status !== 'revision_requested') {
			throw new Error('Only a contract with a requested revision can be edited.');
		}

		// The update endpoint rebuilds the attachment list from this payload.
		// Upload new files first so the update can include their metadata.
		let uploaded: Attachment[] = [];
		if (values.newFiles.length > 0) {
			const formData = new FormData();
			for (const file of values.newFiles) {
				formData.append('files', file);
			}
			try {
				const result = await apiClient.uploadEntityAttachments('contracts', existing.id, formData);
				uploaded = result.attachments ?? [];
			} catch (cause) {
				throw new Error(
					`The attachments couldn't upload, so the contract was not saved. ${messageFor(
						cause,
						'Try again.'
					)}`
				);
			}
		}

		const payload: ContractData = {
			customerId: existing.customerId,
			expertSupplierId: existing.expertSupplierId,
			workDetails: values.workDetails,
			agreementSummary: values.agreementSummary,
			contractDate: values.contractDate,
			totalAmount: values.totalAmount,
			paymentTerms: values.paymentTerms,
			advanceAmount: values.advanceAmount ?? 0,
			startDate: values.startDate,
			expectedCompletionDate: values.expectedCompletionDate,
			termsAndConditions: values.termsAndConditions,
			warrantyPeriod: values.warrantyPeriod,
			cancellationPolicy: values.cancellationPolicy,
			attachmentManagement: {
				keepExisting: values.keptAttachments,
				removeExisting: values.removedAttachmentNames,
				hasNewAttachments: uploaded.length > 0,
				...(uploaded.length > 0 ? { newAttachments: uploaded } : {})
			}
		};

		if (existing.workRequestId) {
			payload.workRequestId = existing.workRequestId;
		} else if (existing.materialRequestId) {
			payload.materialRequestId = existing.materialRequestId;
		}

		let updated: Contract;
		try {
			updated = await apiClient.updateContract(existing.id, payload);
		} catch (cause) {
			if (uploaded.length > 0) {
				// The upload route already replaced the stored attachment list.
				// Lock the form and ask for a reload so a retry cannot duplicate
				// the files that are now on the contract record.
				fatalError =
					`The new files uploaded, but the contract was not saved. Reload before retrying. ${messageFor(
						cause,
						''
					)}`.trim();
				dirty = false;
			}
			throw new Error(messageFor(cause, 'Could not save this contract.'));
		}

		contract = updated;
		dirty = false;
		saved = true;
		toast.success('Contract updated', {
			description: `Status is now ${formatStatus(updated.status)}. Both parties can review and sign again.`
		});
		try {
			await goto(resolve(`/contracts/${existing.id}`));
		} catch {
			// The update succeeded; the contract header now shows its new status.
		}
	}

	function handleCancel(): void {
		if (dirty && !window.confirm('Discard your unsaved changes?')) return;
		saved = true;
		void goto(resolve(contractHref as '/'));
	}

	function retry(): void {
		if (!contractId) return;
		void loadContract(contractId);
	}

	function handleBeforeUnload(event: BeforeUnloadEvent) {
		event.preventDefault();
		event.returnValue = '';
	}

	// The (app) layout only mounts children after the session is restored, so
	// an effect covers direct loads for this customer-owned form.
	$effect(() => {
		const user = authState.user;
		const token = authState.token;
		if (!user || !token || user.userType !== 'customer') return;
		if (!contractId) return;

		const key = `${user.id}:${contractId}`;
		if (key === loadedKey) return;
		loadedKey = key;
		void loadContract(contractId);
	});

	beforeNavigate((navigation) => {
		if (saved || !dirty) return;
		// The window handler below owns full-page unloads.
		if (navigation.type === 'leave') return;
		if (!window.confirm('Discard your unsaved changes?')) navigation.cancel();
	});
</script>

<svelte:window onbeforeunload={dirty ? handleBeforeUnload : undefined} />

<svelte:head>
	<title>Edit contract · Gefifi</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-5">
	<Button variant="ghost" size="sm" class="-ml-2 w-fit">
		{#snippet asChild(props)}
			<a {...props()} href={resolve(contractHref as '/')}>
				<ArrowLeftIcon aria-hidden="true" />
				Contract
			</a>
		{/snippet}
	</Button>

	{#if contract}
		<header class="space-y-2">
			<div class="flex flex-wrap items-center gap-2">
				<Badge variant="outline">
					{contract.contractType === 'expert_contract' ? 'Expert contract' : 'Material contract'}
				</Badge>
				<Badge variant="info">{formatStatus(contract.status)}</Badge>
			</div>
			<h1 class="display-md text-ink">Edit contract.</h1>
			<p class="body-sm text-muted-foreground">
				Address the requested revision. Saving resets the contract to draft so both parties can
				review and sign again.
			</p>
			<p class="data-value text-muted-foreground">{contract.id}</p>
		</header>
	{/if}

	{#if authState.isLoading}
		<div class="space-y-5" aria-busy="true">
			<Skeleton class="h-24 w-full rounded-lg" />
			<Skeleton class="h-96 w-full rounded-lg" />
		</div>
	{:else if !authState.user}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Sign in to edit this contract</EmptyTitle>
				<EmptyDescription class="body-sm">
					Only the customer on the contract can edit it.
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
	{:else if !isCustomer}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WrenchIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Only customers can edit contracts</EmptyTitle>
				<EmptyDescription class="body-sm">
					You're signed in as an expert or supplier. Use the contract discussion to request a
					revision; the customer applies the edits.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve(contractHref as '/')}>Back to contract</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else if contractId && isLoading}
		<div class="space-y-5" aria-busy="true">
			<Skeleton class="h-24 w-full rounded-lg" />
			<Skeleton class="h-96 w-full rounded-lg" />
		</div>
	{:else if notFound || !contractId}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Contract not found</EmptyTitle>
				<EmptyDescription class="body-sm">
					No contract matches this link. It may have been removed, or the link may be wrong.
				</EmptyDescription>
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
	{:else if forbidden || (contract && !ownsContract)}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">You can’t edit this contract</EmptyTitle>
				<EmptyDescription class="body-sm">
					Only the customer named on the contract can edit it. If you're the provider, request a
					revision from the contract page instead.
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
	{:else if errorMessage}
		<Alert status="error">
			<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Couldn't load this contract</AlertTitle>
				<AlertDescription class="caption">{errorMessage}</AlertDescription>
			</AlertContent>
			<AlertActions>
				<Button size="sm" onclick={retry}>Retry</Button>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/contracts')}>Contracts</a>
					{/snippet}
				</Button>
			</AlertActions>
		</Alert>
	{:else if contract && !editable}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<PencilSimpleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Editing isn’t open for this contract</EmptyTitle>
				<EmptyDescription class="body-sm">
					{notEditableDescription(contract.status)}
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve(contractHref as '/')}>
							Open contract
							<ArrowSquareOutIcon aria-hidden="true" />
						</a>
					{/snippet}
				</Button>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/contracts')}>Back to contracts</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else if contract && fatalError}
		<Alert status="error">
			<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">The contract wasn’t saved</AlertTitle>
				<AlertDescription class="caption">{fatalError}</AlertDescription>
			</AlertContent>
			<AlertActions>
				<Button size="sm" onclick={() => window.location.reload()}>Reload</Button>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve(contractHref as '/')}>Open contract</a>
					{/snippet}
				</Button>
			</AlertActions>
		</Alert>
	{:else if contract}
		<ContractForm
			contractType={contract.contractType}
			request={requestContext}
			initial={contract}
			mode="edit"
			bind:dirty
			onSubmit={handleSubmit}
			onCancel={handleCancel}
		/>
	{/if}
</div>
