<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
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
	import {
		ArrowLeftIcon,
		ArrowSquareOutIcon,
		CheckCircleIcon,
		QuotesIcon,
		SignInIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import apiClient, { ApiError, type ContractData } from '$lib/api';
	import ContractForm from '$lib/contracts/ContractForm.svelte';
	import type { ContractFormValues, ContractRequestContext } from '$lib/contracts/types';
	import { formatMoney, formatStatus } from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import type { AuthUser, Contract, MaterialRequest, Quote, WorkRequest } from '$lib/types';

	type RequestType = 'work' | 'material';
	type ContractRequest = WorkRequest | MaterialRequest;

	type ProblemAction = { label: string; href: string };
	type Problem = {
		title: string;
		description: string;
		primary: ProblemAction;
		secondary?: ProblemAction;
	};

	let stage = $state<'loading' | 'ready' | 'empty' | 'error'>('loading');
	let problem = $state<Problem | null>(null);
	let errorMessage = $state('');

	let request = $state<ContractRequest | null>(null);
	let requestType = $state<RequestType | null>(null);
	let acceptedQuote = $state<Quote | null>(null);
	let providerId = $state('');
	let provider = $state<AuthUser | null>(null);

	let createdContractId = $state('');
	let attachmentWarning = $state('');
	let dirty = $state(false);

	let loadedKey = '';
	let requestSequence = 0;
	let saved = false;

	const isCustomer = $derived(authState.user?.userType === 'customer');

	const requestHref = $derived(
		request && requestType ? `/requests/${request.id}?type=${requestType}` : '/requests'
	);
	const contractKind = $derived(
		requestType === 'work' ? ('expert_contract' as const) : ('material_contract' as const)
	);
	const requestContext = $derived<ContractRequestContext | null>(
		request && requestType
			? {
					id: request.id,
					type: requestType,
					title: request.title?.trim() || 'Untitled request',
					href: requestHref
				}
			: null
	);
	const providerName = $derived(
		provider
			? provider.profile?.companyName?.trim() ||
					provider.profile?.fullName?.trim() ||
					provider.email?.trim() ||
					`Provider ${providerId.slice(0, 8)}`
			: providerId
				? `Provider ${providerId.slice(0, 8)}`
				: 'Provider not set'
	);
	const providerRole = $derived(
		provider?.userType === 'supplier'
			? 'Supplier'
			: provider?.userType === 'expert'
				? 'Expert'
				: 'Provider'
	);

	/**
	 * Quote terms are stored as JSON for the quote cart. Contract fields are
	 * plain text, so map the known keys instead of copying the serialization
	 * into the legal terms textarea.
	 */
	function readableQuoteTerms(quote: Quote | null): {
		paymentTerms?: string;
		termsAndConditions?: string;
	} {
		const raw = quote?.additionalTerms?.trim();
		if (!raw) return {};

		if (raw.startsWith('{')) {
			try {
				const parsed: unknown = JSON.parse(raw);
				if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
					const values = parsed as Record<string, unknown>;
					const read = (key: string): string => {
						const value = values[key];
						return typeof value === 'string' ? value.trim() : '';
					};
					const paymentTerms = read('paymentTerms');
					const humanize = (key: string): string =>
						key
							.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
							.replace(/^./, (character) => character.toUpperCase());
					const readableValue = (value: unknown): string => {
						if (typeof value === 'string') return value.trim();
						if (typeof value === 'number' || typeof value === 'boolean') return String(value);
						if (Array.isArray(value)) {
							return value.map(readableValue).filter(Boolean).join(', ');
						}
						if (value && typeof value === 'object') {
							return Object.entries(value as Record<string, unknown>)
								.map(([key, entry]) => {
									const text = readableValue(entry);
									return text ? `${humanize(key)}: ${text}` : '';
								})
								.filter(Boolean)
								.join('; ');
						}
						return '';
					};
					const lines = Object.entries(values)
						.filter(([key, value]) => {
							if (value === null || value === undefined) return false;
							// Ordinary string payment terms go into their own field.
							return !(key === 'paymentTerms' && typeof value === 'string' && value.trim());
						})
						.map(([key, value]) => {
							const text = readableValue(value);
							if (!text) return '';
							if (key === 'deliveryTime') return `Delivery: ${text}`;
							if (key === 'warranty') return `Warranty: ${text}`;
							if (key === 'notes') return `Notes: ${text}`;
							return `${humanize(key)}: ${text}`;
						})
						.filter(Boolean);
					return {
						paymentTerms: paymentTerms || undefined,
						// Parsed JSON is not legal text; never copy the serialization
						// into the terms field when every key is mapped or empty.
						termsAndConditions: lines.length > 0 ? lines.join('\n') : undefined
					};
				}
			} catch {
				// Legacy plain-text terms may look like JSON; keep them verbatim.
			}
		}

		return { termsAndConditions: raw };
	}

	const initialContract = $derived.by((): Partial<Contract> | null => {
		if (!request || !requestType || !providerId) return null;
		const today = todayString();
		const quoteTerms = readableQuoteTerms(acceptedQuote);
		return {
			customerId: request.customerId,
			expertSupplierId: providerId,
			requestType,
			contractType: contractKind,
			workDetails: buildScope(request, requestType, acceptedQuote),
			agreementSummary: buildSummary(request, acceptedQuote),
			contractDate: today,
			startDate: today,
			expectedCompletionDate: suggestedCompletion(request, requestType),
			totalAmount: acceptedQuote?.amount,
			paymentTerms: quoteTerms.paymentTerms,
			termsAndConditions: quoteTerms.termsAndConditions
		};
	});

	function todayString(): string {
		const now = new Date();
		const month = String(now.getMonth() + 1).padStart(2, '0');
		const day = String(now.getDate()).padStart(2, '0');
		return `${now.getFullYear()}-${month}-${day}`;
	}

	function buildScope(value: ContractRequest, type: RequestType, quote: Quote | null): string {
		const base =
			quote?.description?.trim() || value.description?.trim() || value.title?.trim() || '';
		if (type !== 'material') return base;

		const material = value as MaterialRequest;
		const items = Array.isArray(material.items) ? material.items : [];
		if (items.length === 0) return base;

		const lines = items.map((item, index) => {
			const notes = item.notes?.trim();
			return `${index + 1}. ${item.itemName} — ${item.quantity}${notes ? ` (${notes})` : ''}`;
		});
		return `${base}\n\nMaterials:\n${lines.join('\n')}`.trim();
	}

	function buildSummary(value: ContractRequest, quote: Quote | null): string {
		if (!quote) return `Contract for ${value.title?.trim() || 'this request'}.`;

		const parts = [`Accepted quote: ${quote.title?.trim() || 'Quote'}.`];
		if (quote.amount !== undefined && quote.amount !== null) {
			parts.push(`Agreed value ${formatMoney(quote.amount, quote.currency)}.`);
		}
		if (quote.validityDays) {
			parts.push(`Quote validity ${quote.validityDays} days.`);
		}
		return parts.join(' ');
	}

	function suggestedCompletion(value: ContractRequest, type: RequestType): string {
		if (type !== 'material') return '';
		const deliveryDate = (value as MaterialRequest).deliveryDate;
		const dateOnly = deliveryDate?.trim().slice(0, 10) ?? '';
		return /^\d{4}-\d{2}-\d{2}$/.test(dateOnly) ? dateOnly : '';
	}

	function messageFor(cause: unknown, fallback: string): string {
		return cause instanceof Error && cause.message ? cause.message : fallback;
	}

	function isTerminal(status: string): boolean {
		return [
			'completed',
			'cancelled',
			'closed',
			'expired',
			'disputed',
			'ordered',
			'in_progress'
		].includes(status);
	}

	/**
	 * A link can arrive with only a quoteId. There is no single-quote endpoint,
	 * so look through the customer's contracted requests for it. Requests are
	 * capped so a large account cannot turn this into an unbounded scan.
	 */
	async function findQuoteAcrossRequests(
		customerId: string,
		quoteId: string
	): Promise<{ requestId: string; requestType: RequestType; quote: Quote } | null> {
		const [work, material] = await Promise.allSettled([
			apiClient.getWorkRequestsByCustomerId(customerId),
			apiClient.getMaterialRequestsByCustomerId(customerId)
		]);

		if (work.status === 'rejected' && material.status === 'rejected') {
			throw work.reason;
		}

		const candidates: Array<{ id: string; type: RequestType }> = [];
		if (work.status === 'fulfilled') {
			for (const item of work.value) {
				if (['contracted', 'in_progress'].includes(item.status)) {
					candidates.push({ id: item.id, type: 'work' });
				}
			}
		}
		if (material.status === 'fulfilled') {
			for (const item of material.value) {
				if (['contracted', 'ordered', 'in_progress'].includes(item.status)) {
					candidates.push({ id: item.id, type: 'material' });
				}
			}
		}

		const capped = candidates.slice(0, 30);
		const results = await Promise.allSettled(
			capped.map((candidate) => apiClient.getQuotesForRequest(candidate.id, candidate.type))
		);

		for (let index = 0; index < results.length; index += 1) {
			const result = results[index];
			const candidate = capped[index];
			if (!result || result.status !== 'fulfilled') continue;
			const quotes = (result.value.quotes ?? []) as Quote[];
			const quote = quotes.find((item) => item.id === quoteId);
			if (quote) {
				return { requestId: candidate.id, requestType: candidate.type, quote };
			}
		}

		return null;
	}

	async function loadContext(): Promise<void> {
		const user = authState.user;
		if (!user || user.userType !== 'customer') return;

		const sequence = ++requestSequence;
		stage = 'loading';
		problem = null;
		errorMessage = '';
		request = null;
		requestType = null;
		acceptedQuote = null;
		providerId = '';
		provider = null;
		createdContractId = '';
		attachmentWarning = '';
		dirty = false;
		saved = false;

		const params = page.url.searchParams;
		const quoteIdParam = (params.get('quoteId') ?? '').trim();
		const requestIdParam = (params.get('requestId') ?? '').trim();
		const workRequestId = (params.get('workRequestId') ?? '').trim();
		const materialRequestId = (params.get('materialRequestId') ?? '').trim();
		const typeParam = (params.get('type') ?? '').trim();
		const providerParam =
			[
				params.get('expertSupplierId'),
				params.get('expertId'),
				params.get('supplierId'),
				params.get('professionalId')
			]
				.map((value) => value?.trim() ?? '')
				.find(Boolean) ?? '';
		const customerParam = (params.get('customerId') ?? '').trim();

		try {
			if (typeParam && typeParam !== 'work' && typeParam !== 'material') {
				problem = {
					title: 'This contract link is invalid',
					description:
						'The type must be work or material. Open the request and create the contract from there.',
					primary: { label: 'Contracted requests', href: '/requests?tab=contracted' },
					secondary: { label: 'Back to contracts', href: '/contracts' }
				};
				stage = 'empty';
				return;
			}

			if (workRequestId && materialRequestId) {
				problem = {
					title: 'This contract link is invalid',
					description:
						'It points at both a work request and a material request. A contract can only link one.',
					primary: { label: 'Contracted requests', href: '/requests?tab=contracted' },
					secondary: { label: 'Back to contracts', href: '/contracts' }
				};
				stage = 'empty';
				return;
			}

			let requestId = requestIdParam || workRequestId || materialRequestId;
			let hintedType: RequestType | null =
				typeParam === 'work' || typeParam === 'material'
					? typeParam
					: workRequestId
						? 'work'
						: materialRequestId
							? 'material'
							: null;
			let scannedQuote: Quote | null = null;

			if (!requestId && quoteIdParam) {
				const found = await findQuoteAcrossRequests(user.id, quoteIdParam);
				if (sequence !== requestSequence) return;
				if (!found) {
					problem = {
						title: 'Quote not found',
						description:
							'This quote is not linked to one of your contracted requests. Open the request and create the contract from its accepted quote.',
						primary: { label: 'Contracted requests', href: '/requests?tab=contracted' },
						secondary: { label: 'Back to contracts', href: '/contracts' }
					};
					stage = 'empty';
					return;
				}
				requestId = found.requestId;
				hintedType = found.requestType;
				scannedQuote = found.quote;
			}

			if (!requestId) {
				problem = {
					title: 'Start from an accepted quote',
					description: 'Open an accepted quote or contracted request to create a contract.',
					primary: { label: 'Contracted requests', href: '/requests?tab=contracted' },
					secondary: { label: 'Back to contracts', href: '/contracts' }
				};
				stage = 'empty';
				return;
			}

			let loadedRequest: ContractRequest | null = null;
			if (hintedType) {
				try {
					loadedRequest =
						hintedType === 'work'
							? ((await apiClient.getWorkRequestById(requestId)) as WorkRequest)
							: ((await apiClient.getMaterialRequestById(requestId)) as MaterialRequest);
				} catch (cause) {
					if (cause instanceof ApiError && cause.status === 404) {
						const actual = await apiClient.getRequestById(requestId).catch(() => null);
						if (actual && actual.type !== hintedType) {
							problem = {
								title: 'Request type mismatch',
								description: `This is a ${actual.type} request, but the link says ${hintedType}. Open the request and create the contract from there.`,
								primary: {
									label: 'Open request',
									href: `/requests/${requestId}?type=${actual.type}`
								},
								secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
							};
							stage = 'empty';
							return;
						}
					}
					throw cause;
				}
			} else {
				const resolved = await apiClient.getRequestById(requestId);
				hintedType = resolved.type;
				loadedRequest = resolved.request as ContractRequest;
			}

			if (sequence !== requestSequence) return;
			if (!loadedRequest || !hintedType) {
				throw new Error('Could not resolve the request for this contract.');
			}

			request = loadedRequest;
			requestType = hintedType;

			if (loadedRequest.customerId !== user.id) {
				problem = {
					title: 'You can’t create this contract',
					description:
						'Only the customer who owns this request can create its contract. Ask them to open the accepted quote.',
					primary: { label: 'Back to contracts', href: '/contracts' }
				};
				stage = 'empty';
				return;
			}

			if (customerParam && customerParam !== loadedRequest.customerId) {
				problem = {
					title: 'This contract link is invalid',
					description: 'The customer in the link does not own this request.',
					primary: { label: 'Open request', href: requestHref },
					secondary: { label: 'Back to contracts', href: '/contracts' }
				};
				stage = 'empty';
				return;
			}

			if (isTerminal(loadedRequest.status)) {
				problem = {
					title: 'This request is closed',
					description: `It is ${formatStatus(loadedRequest.status).toLowerCase()}, so a new contract can’t be created for it.`,
					primary: { label: 'Open request', href: requestHref },
					secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
				};
				stage = 'empty';
				return;
			}

			let quotes: Quote[] = [];
			try {
				const response = await apiClient.getQuotesForRequest(requestId, hintedType);
				quotes = (response.quotes ?? []) as Quote[];
			} catch (cause) {
				if (scannedQuote) {
					quotes = [scannedQuote];
				} else {
					throw cause;
				}
			}

			if (sequence !== requestSequence) return;

			let quote: Quote | null = null;
			if (quoteIdParam) {
				quote =
					quotes.find((item) => item.id === quoteIdParam) ??
					(scannedQuote?.id === quoteIdParam ? scannedQuote : null);
				if (!quote) {
					problem = {
						title: 'Quote not found',
						description:
							'This quote is not part of this request. Open the request and check its accepted quote.',
						primary: { label: 'Open request', href: requestHref },
						secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
					};
					stage = 'empty';
					return;
				}
				if (quote.requestId !== loadedRequest.id || quote.requestType !== hintedType) {
					problem = {
						title: 'Quote and request don’t match',
						description:
							'This quote belongs to a different request. Open the quote’s request and create the contract from there.',
						primary: { label: 'Contracted requests', href: '/requests?tab=contracted' },
						secondary: { label: 'Back to contracts', href: '/contracts' }
					};
					stage = 'empty';
					return;
				}
				if (quote.status !== 'accepted') {
					problem = {
						title: 'That quote isn’t accepted yet',
						description: `It is ${formatStatus(quote.status).toLowerCase()}. Accept the quote first, then create the contract from it.`,
						primary: { label: 'Open request', href: requestHref },
						secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
					};
					stage = 'empty';
					return;
				}
			} else {
				quote =
					quotes.find((item) => item.status === 'accepted') ??
					(scannedQuote?.status === 'accepted' ? scannedQuote : null);
			}

			if (!quote && loadedRequest.status !== 'contracted') {
				problem = {
					title: 'This request isn’t contracted yet',
					description:
						'Accept a quote first. The accepted quote becomes the starting point for the contract.',
					primary: { label: 'Open request', href: requestHref },
					secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
				};
				stage = 'empty';
				return;
			}

			if (quote && providerParam && providerParam !== quote.expertSupplierId) {
				problem = {
					title: 'This request is contracted with another provider',
					description:
						'The accepted quote belongs to a different provider than the one in this link. Open the request to create the contract with the accepted provider.',
					primary: { label: 'Open request', href: requestHref },
					secondary: { label: 'Back to contracts', href: '/contracts' }
				};
				stage = 'empty';
				return;
			}

			const resolvedProviderId = quote?.expertSupplierId ?? providerParam;
			if (!resolvedProviderId) {
				problem = {
					title: 'No accepted quote found',
					description:
						'This request is marked contracted, but no accepted quote is visible. Open the request to check the agreement.',
					primary: { label: 'Open request', href: requestHref },
					secondary: { label: 'Back to contracts', href: '/contracts' }
				};
				stage = 'empty';
				return;
			}

			if (!quote) {
				const eligible =
					hintedType === 'work'
						? [
								...((loadedRequest as WorkRequest).interestedExperts ?? []),
								...((loadedRequest as WorkRequest).invitedExperts ?? [])
							]
						: [
								...((loadedRequest as MaterialRequest).interestedSuppliers ?? []),
								...((loadedRequest as MaterialRequest).invitedSuppliers ?? [])
							];
				if (!eligible.includes(resolvedProviderId)) {
					problem = {
						title: 'That provider isn’t part of this request',
						description:
							'Only an interested or invited provider can be named on this contract. Open the request to check who was selected.',
						primary: { label: 'Open request', href: requestHref },
						secondary: { label: 'Back to contracts', href: '/contracts' }
					};
					stage = 'empty';
					return;
				}
			}

			providerId = resolvedProviderId;
			acceptedQuote = quote;

			const [contractsResult, providerResult] = await Promise.allSettled([
				apiClient.getUserContracts(),
				apiClient.getUserById(resolvedProviderId)
			]);
			if (sequence !== requestSequence) return;

			if (providerResult.status === 'fulfilled') {
				provider = providerResult.value;
			}

			if (contractsResult.status === 'fulfilled') {
				const active = contractsResult.value.find((contract) => {
					const linked =
						hintedType === 'work'
							? contract.workRequestId === loadedRequest?.id
							: contract.materialRequestId === loadedRequest?.id;
					return linked && !['cancelled', 'terminated'].includes(contract.status);
				});
				if (active) {
					problem = {
						title: 'A contract already exists',
						description: `This request already has contract ${active.id.slice(0, 8)} (${formatStatus(active.status).toLowerCase()}). Open that contract instead of creating a second one.`,
						primary: { label: 'Open contract', href: `/contracts/${active.id}` },
						secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
					};
					stage = 'empty';
					return;
				}
			}

			stage = 'ready';
		} catch (cause) {
			if (sequence !== requestSequence) return;
			if (cause instanceof ApiError) {
				if (cause.status === 404) {
					problem = {
						title: 'Request not found',
						description:
							'No request matches this link. It may have been removed, or the link may be wrong.',
						primary: { label: 'Contracted requests', href: '/requests?tab=contracted' },
						secondary: { label: 'Back to contracts', href: '/contracts' }
					};
					stage = 'empty';
					return;
				}
				if (cause.status === 403 || cause.status === 401) {
					problem = {
						title: 'You don’t have access to this request',
						description:
							'Ask the customer who owns the request to share it with you, or open your own contracted request.',
						primary: { label: 'Back to contracts', href: '/contracts' },
						secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
					};
					stage = 'empty';
					return;
				}
			}
			errorMessage = messageFor(cause, 'Could not load this request.');
			stage = 'error';
		}
	}

	async function handleCreate(values: ContractFormValues): Promise<void> {
		const currentRequest = request;
		const currentType = requestType;
		if (!currentRequest || !currentType || !providerId) {
			throw new Error('The request context is no longer available. Reload the page.');
		}

		const payload: ContractData = {
			customerId: currentRequest.customerId,
			expertSupplierId: providerId,
			workDetails: values.workDetails,
			agreementSummary: values.agreementSummary,
			contractDate: values.contractDate,
			totalAmount: values.totalAmount,
			startDate: values.startDate,
			expectedCompletionDate: values.expectedCompletionDate
		};

		if (currentType === 'work') {
			payload.workRequestId = currentRequest.id;
		} else {
			payload.materialRequestId = currentRequest.id;
		}
		if (values.paymentTerms) payload.paymentTerms = values.paymentTerms;
		if (values.advanceAmount !== null) payload.advanceAmount = values.advanceAmount;
		if (values.termsAndConditions) payload.termsAndConditions = values.termsAndConditions;
		if (values.warrantyPeriod) payload.warrantyPeriod = values.warrantyPeriod;
		if (values.cancellationPolicy) payload.cancellationPolicy = values.cancellationPolicy;

		let created: Contract;
		try {
			created = await apiClient.createContract(payload);
		} catch (cause) {
			// Another tab may have created the contract after our pre-check.
			// Link to it instead of leaving a dead-end error.
			if (cause instanceof ApiError && cause.status === 409) {
				const existingId = /Contract ID:\s*([A-Za-z0-9_-]+)/.exec(cause.message)?.[1];
				if (existingId) {
					dirty = false;
					problem = {
						title: 'A contract already exists',
						description:
							'Another contract was created for this request while you were filling the form. Open it instead of creating a second one.',
						primary: { label: 'Open contract', href: `/contracts/${existingId}` },
						secondary: { label: 'Contracted requests', href: '/requests?tab=contracted' }
					};
					stage = 'empty';
					return;
				}
			}
			throw new Error(messageFor(cause, 'Could not create this contract.'));
		}

		// The record exists from here on. Never retry the create; an attachment
		// failure is a partial success with a link to the new contract.
		dirty = false;

		if (values.newFiles.length > 0) {
			const formData = new FormData();
			for (const file of values.newFiles) {
				formData.append('files', file);
			}
			try {
				await apiClient.uploadEntityAttachments('contracts', created.id, formData);
			} catch {
				const count = values.newFiles.length;
				createdContractId = created.id;
				attachmentWarning = `The contract was created, but ${count} ${count === 1 ? 'file' : 'files'} failed to upload. The contract exists without those files.`;
				return;
			}
		}

		createdContractId = created.id;
		saved = true;
		await goto(resolve(`/contracts/${created.id}`));
	}

	function handleCancel(): void {
		if (dirty && !window.confirm('Discard your unsaved contract?')) return;
		saved = true;
		void goto(resolve(requestHref as '/'));
	}

	function retry(): void {
		void loadContext();
	}

	function handleBeforeUnload(event: BeforeUnloadEvent) {
		event.preventDefault();
		event.returnValue = '';
	}

	// The (app) layout only mounts children after the session is restored, so
	// an effect covers direct loads and query changes for this customer-owned
	// form.
	$effect(() => {
		const user = authState.user;
		const token = authState.token;
		if (!user || !token || user.userType !== 'customer') return;

		const key = `${user.id}:${page.url.search}`;
		if (key === loadedKey) return;
		loadedKey = key;
		void loadContext();
	});

	beforeNavigate((navigation) => {
		if (saved || !dirty) return;
		// The window handler below owns full-page unloads.
		if (navigation.type === 'leave') return;
		if (!window.confirm('Discard your unsaved contract?')) navigation.cancel();
	});
</script>

<svelte:window onbeforeunload={dirty ? handleBeforeUnload : undefined} />

{#snippet problemPanel(
	title: string,
	description: string,
	primaryHref: string,
	primaryLabel: string,
	secondaryHref: string,
	secondaryLabel: string
)}
	<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
		<EmptyIcon class="text-muted-foreground bg-transparent p-0">
			<WarningCircleIcon size={28} aria-hidden="true" />
		</EmptyIcon>
		<EmptyContent>
			<EmptyTitle class="display-sm">{title}</EmptyTitle>
			<EmptyDescription class="body-sm">{description}</EmptyDescription>
		</EmptyContent>
		<EmptyActions>
			<Button size="sm">
				{#snippet asChild(props)}
					<a {...props()} href={resolve(primaryHref as '/')}>{primaryLabel}</a>
				{/snippet}
			</Button>
			{#if secondaryHref}
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve(secondaryHref as '/')}>{secondaryLabel}</a>
					{/snippet}
				</Button>
			{/if}
		</EmptyActions>
	</Empty>
{/snippet}

<svelte:head>
	<title>New contract · Gefifi</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-5">
	{#if !authState.isLoading && isCustomer}
		<Button variant="ghost" size="sm" class="-ml-2 w-fit">
			{#snippet asChild(props)}
				<a {...props()} href={resolve('/contracts')}>
					<ArrowLeftIcon aria-hidden="true" />
					Contracts
				</a>
			{/snippet}
		</Button>
	{/if}

	<header class="space-y-2">
		<p class="eyebrow-mono">New contract</p>
		<h1 class="display-md text-ink">Turn an accepted quote into a contract.</h1>
		<p class="body-sm text-muted-foreground">
			Review the scope, value and dates. Creating saves a draft for both parties to sign.
		</p>
	</header>

	{#if authState.isLoading}
		<div class="space-y-5" aria-busy="true">
			<Skeleton class="h-20 w-full rounded-lg" />
			<Skeleton class="h-96 w-full rounded-lg" />
		</div>
	{:else if !authState.user}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<SignInIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Sign in to create a contract</EmptyTitle>
				<EmptyDescription class="body-sm">
					Contracts belong to a customer account and one of its accepted quotes.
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
				<EmptyTitle class="display-sm">Only customers can create contracts</EmptyTitle>
				<EmptyDescription class="body-sm">
					You're signed in as an expert or supplier. The customer creates the contract from the
					accepted quote.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/contracts')}>Back to contracts</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else if stage === 'loading'}
		<div class="space-y-5" aria-busy="true">
			<Skeleton class="h-20 w-full rounded-lg" />
			<Skeleton class="h-10 w-48" />
			<Skeleton class="h-96 w-full rounded-lg" />
		</div>
	{:else if stage === 'empty' && problem}
		{@const issue = problem}
		{@render problemPanel(
			issue.title,
			issue.description,
			issue.primary.href,
			issue.primary.label,
			issue.secondary?.href ?? '',
			issue.secondary?.label ?? ''
		)}
	{:else if stage === 'error'}
		<Alert status="error">
			<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Couldn't load this request</AlertTitle>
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
	{:else if stage === 'ready' && request && requestContext && initialContract}
		{#if createdContractId}
			<Alert status={attachmentWarning ? 'warning' : 'success'}>
				<AlertIndicator>
					{#if attachmentWarning}
						<WarningCircleIcon aria-hidden="true" />
					{:else}
						<CheckCircleIcon aria-hidden="true" />
					{/if}
				</AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">
						{attachmentWarning ? 'Contract created, but files failed' : 'Contract created'}
					</AlertTitle>
					<AlertDescription class="caption">
						{attachmentWarning || 'Open the contract to review it and continue to signing.'}
					</AlertDescription>
				</AlertContent>
				<AlertActions>
					<Button size="sm">
						{#snippet asChild(props)}
							<a {...props()} href={resolve(`/contracts/${createdContractId}`)}>Open contract</a>
						{/snippet}
					</Button>
				</AlertActions>
			</Alert>
		{:else}
			<div
				class="border-hairline bg-surface flex flex-wrap items-start justify-between gap-4 rounded-lg border px-4 py-3"
			>
				<div class="min-w-0">
					<p class="eyebrow-mono">Creating for</p>
					<p class="body-sm-strong text-ink mt-1 truncate">{requestContext.title}</p>
					<p class="caption text-muted-foreground">
						{requestType === 'work' ? 'Work request' : 'Material request'} · {formatStatus(
							request.status
						)}
					</p>
				</div>
				<div class="min-w-0">
					<p class="eyebrow-mono">Provider</p>
					<p class="body-sm text-ink mt-1 truncate">{providerName}</p>
					<p class="caption text-muted-foreground">{providerRole}</p>
				</div>
				<div>
					<p class="eyebrow-mono">Accepted quote</p>
					<p class="data-value text-ink mt-1">
						{acceptedQuote ? formatMoney(acceptedQuote.amount, acceptedQuote.currency) : 'No quote amount'}
					</p>
					<p class="caption text-muted-foreground">
						{acceptedQuote?.title?.trim() || 'Direct contract link'}
					</p>
				</div>
				<Button variant="outline" size="sm" class="btn-secondary shrink-0">
					{#snippet asChild(props)}
						<a {...props()} href={resolve(requestContext.href as '/')}>
							Open request
							<ArrowSquareOutIcon aria-hidden="true" />
						</a>
					{/snippet}
				</Button>
			</div>

			<ContractForm
				contractType={contractKind}
				request={requestContext}
				initial={initialContract}
				bind:dirty
				onSubmit={handleCreate}
				onCancel={handleCancel}
			/>
		{/if}
	{:else}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<QuotesIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Start from an accepted quote</EmptyTitle>
				<EmptyDescription class="body-sm">
					Open an accepted quote or contracted request to create a contract.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests?tab=contracted' as '/requests')}>
							Contracted requests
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
	{/if}
</div>
