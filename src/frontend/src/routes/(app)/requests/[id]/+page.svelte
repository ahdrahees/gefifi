<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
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
	import { Checkbox } from '@moduix/svelte-tailwind/checkbox';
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
		Drawer,
		DrawerBackdrop,
		DrawerBody,
		DrawerCloseIcon,
		DrawerCloseTrigger,
		DrawerContent,
		DrawerDescription,
		DrawerFooter,
		DrawerHeader,
		DrawerPositioner,
		DrawerTitle
	} from '@moduix/svelte-tailwind/drawer';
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
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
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
		Tabs,
		TabsContent,
		TabsIndicator,
		TabsList,
		TabsTrigger
	} from '@moduix/svelte-tailwind/tabs';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import {
		ArrowLeftIcon,
		ArrowRightIcon,
		CalendarBlankIcon,
		ChatsCircleIcon,
		CheckCircleIcon,
		ClockIcon,
		DownloadSimpleIcon,
		FileTextIcon,
		MapPinIcon,
		PaperPlaneTiltIcon,
		PaperclipIcon,
		PencilSimpleIcon,
		QuotesIcon,
		ScalesIcon,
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
	import { coarseLocation } from '$lib/utils/location';
	import type {
		AuthUser,
		Chat,
		Contract,
		ContractStatus,
		MaterialRequest,
		Quote,
		WorkRequest
	} from '$lib/types';

	type RequestType = 'work' | 'material';
	type TabKey = 'overview' | 'quotes' | 'interested' | 'contract' | 'activity';
	type DisplayUser = {
		id: string;
		name: string;
		role: string;
		detail: string;
		initials: string;
		chatId?: string;
	};
	type Fact = { key: string; label: string; value: string; mono?: boolean };
	type AttachmentLink = { key: string; name: string; href: string; meta: string };
	type ActivityEvent = { key: string; at: string; title: string; detail: string };
	type TermRow = { key: string; label: string; value: string };
	type QuoteFormState = {
		title: string;
		description: string;
		amount: string;
		validityDays: string;
		deliveryTime: string;
		paymentTerms: string;
		warranty: string;
		notes: string;
	};
	type QuoteFormErrors = Partial<Record<'title' | 'amount' | 'validityDays', string>>;

	const QUOTABLE_STATUSES: Record<RequestType, readonly string[]> = {
		work: ['open', 'in_discussion', 'awaiting_quotes'],
		material: ['open', 'quoting']
	};

	const MAX_QUOTE_FILES = 10;
	const MAX_QUOTE_FILE_BYTES = 25 * 1024 * 1024;
	const QUOTE_ACCEPT = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.dwg,.dxf';
	const QUOTE_CURRENCY_CODES = ['INR', 'USD', 'EUR'] as const;
	const QUOTE_CURRENCY_SYMBOLS: Record<string, string> = {
		INR: '₹',
		USD: '$',
		EUR: '€'
	};
	const quoteCurrencies = createListCollection({
		items: [
			{ label: 'INR — Indian rupee', value: 'INR' },
			{ label: 'USD — US dollar', value: 'USD' },
			{ label: 'EUR — Euro', value: 'EUR' }
		]
	});
	const QUOTE_TERM_KEYS = ['deliveryTime', 'paymentTerms', 'warranty', 'notes'] as const;

	const id = $derived(page.params.id ?? '');
	const requestType = $derived.by((): RequestType | null => {
		const value = page.url.searchParams.get('type');
		return value === 'work' || value === 'material' ? value : null;
	});
	const activeTab = $derived.by((): TabKey => {
		const value = page.url.searchParams.get('tab');
		if (value === 'interested' && authState.user?.userType !== 'customer') return 'overview';
		return value === 'quotes' ||
			value === 'interested' ||
			value === 'contract' ||
			value === 'activity'
			? value
			: 'overview';
	});

	let request = $state<WorkRequest | MaterialRequest | null>(null);
	let quotes = $state<Quote[]>([]);
	let contract = $state<Contract | null>(null);
	let profiles = $state<Record<string, AuthUser>>({});
	const chatMap = new SvelteMap<string, string>();
	const selectedForCompare = new SvelteSet<string>();

	let isLoading = $state(true);
	let notFound = $state(false);
	let errorMessage = $state('');

	let isLoadingQuotes = $state(false);
	let quotesError = $state('');
	let isLoadingContract = $state(false);
	let contractError = $state('');
	let isLoadingInterested = $state(false);

	let compareOpen = $state(false);
	let acceptDialogOpen = $state(false);
	let acceptQuoteId = $state<string | null>(null);
	let isAccepting = $state(false);
	let acceptError = $state('');
	let expressingInterestId = $state<string | null>(null);
	let statusAction = $state<StatusAction | null>(null);
	let statusDialogOpen = $state(false);
	let statusUpdating = $state(false);
	let statusError = $state('');

	let quoteDrawerOpen = $state(false);
	let quoteForm = $state<QuoteFormState>(blankQuoteForm());
	let quoteFormErrors = $state<QuoteFormErrors>({});
	let quoteFiles = $state<File[]>([]);
	let quoteFileError = $state('');
	let quoteSubmitError = $state('');
	let isSubmittingQuote = $state(false);
	let revisionTarget = $state<Quote | null>(null);
	let quoteCurrencyValue = $state<string[]>(['INR']);

	let requestSequence = 0;

	const workRequest = $derived(requestType === 'work' && request ? (request as WorkRequest) : null);
	const materialRequest = $derived(
		requestType === 'material' && request ? (request as MaterialRequest) : null
	);
	const typeLabel = $derived(
		requestType === 'work' ? 'Work' : requestType === 'material' ? 'Material' : 'Request'
	);
	const title = $derived(request?.title?.trim() || 'Untitled request');
	const status = $derived(request?.status ?? '');
	const statusVariant = $derived(requestStatusVariant(status));
	type StatusAction = {
		value: string;
		label: string;
		description: string;
		destructive?: boolean;
	};
	const statusActions = $derived.by((): StatusAction[] => {
		const userType = authState.user?.userType;
		if (!request || !requestType || !userType) return [];

		const acceptedQuoteProviderId = quotes.find(
			(quote) => quote.status === 'accepted'
		)?.expertSupplierId;
		const signedContractProviderId =
			contract &&
			['signed', 'in_progress', 'completed', 'disputed'].includes(contract.status)
				? contract.expertSupplierId
				: undefined;
		const selectedProviderId = acceptedQuoteProviderId ?? signedContractProviderId;

		const actions: StatusAction[] = [];
		const add = (action: StatusAction) => {
			if (!actions.some((candidate) => candidate.value === action.value)) {
				actions.push(action);
			}
		};

		if (requestType === 'work') {
			if (userType === 'customer') {
				if (['open', 'in_discussion', 'awaiting_quotes'].includes(status)) {
					add({
						value: 'cancelled',
						label: 'Cancel request',
						description: 'This closes the request and stops new quotes. It cannot be undone.',
						destructive: true
					});
				}
				if (status === 'in_progress') {
					add({
						value: 'completed',
						label: 'Accept completion',
						description: 'This marks the work as completed and closes the active request.'
					});
					add({
						value: 'disputed',
						label: 'Report an issue',
						description: 'This pauses completion and marks the request as disputed.'
					});
				}
			}

			if (userType === 'expert' && selectedProviderId === authState.user?.id) {
				if (status === 'contracted') {
					add({
						value: 'in_progress',
						label: 'Start work',
						description: 'This tells the customer that work has started.'
					});
				}
				if (status === 'in_progress') {
					add({
						value: 'completed',
						label: 'Mark work completed',
						description: 'This asks the customer to review and accept the completed work.'
					});
					add({
						value: 'disputed',
						label: 'Report an issue',
						description: 'This pauses completion and marks the request as disputed.'
					});
				}
			}
		}

		if (requestType === 'material') {
			if (userType === 'customer') {
				if (['open', 'quoting', 'contracted'].includes(status)) {
					add({
						value: 'cancelled',
						label: 'Cancel request',
						description: 'This closes the material request and stops further quotes or delivery.'
					});
				}
				if (status === 'contracted') {
					add({
						value: 'completed',
						label: 'Mark received',
						description: 'This marks the materials as received and completes the request.'
					});
				}
			}

			if (userType === 'supplier' && selectedProviderId === authState.user?.id) {
				if (status === 'ordered') {
					add({
						value: 'contracted',
						label: 'Accept order',
						description: 'This confirms that you will fulfil the material order.'
					});
				}
				if (status === 'contracted') {
					add({
						value: 'completed',
						label: 'Mark delivered',
						description: 'This marks the order as delivered and asks the customer to confirm.'
					});
					add({
						value: 'cancelled',
						label: 'Cancel order',
						description: 'This closes the material request and stops delivery.'
					});
				}
			}
		}

		return actions;
	});
	const location = $derived(
		requestType === 'work'
			? workRequest?.location?.trim() || ''
			: materialRequest?.deliveryLocation?.trim() || ''
	);


	const pageTitle = $derived(
		!id || !requestType || notFound
			? 'Request not found · Gefifi'
			: request
				? `${title} · Gefifi`
				: 'Request · Gefifi'
	);

	const invalidLinkMessage = $derived(
		!id
			? 'This link is missing a request id.'
			: 'This link is missing a valid type. Open the request from Requests, or add ?type=work or ?type=material to the URL.'
	);

	const interestedIds = $derived.by((): string[] => {
		const ids =
			requestType === 'work'
				? (workRequest?.interestedExperts ?? [])
				: (materialRequest?.interestedSuppliers ?? []);
		return [...new SvelteSet(ids.filter((value): value is string => Boolean(value)))];
	});

	const interestedUsers = $derived(interestedIds.map((userId) => toDisplayUser(userId)));
	const hasUnresolvedProfiles = $derived(interestedIds.some((userId) => !profiles[userId]));

	const isCustomer = $derived(authState.user?.userType === 'customer');
	const acceptedQuote = $derived(quotes.find((quote) => quote.status === 'accepted') ?? null);
	const comparableQuotes = $derived(quotes.filter((quote) => isComparableQuote(quote)));
	const selectedQuotes = $derived(
		comparableQuotes.filter((quote) => selectedForCompare.has(quote.id))
	);
	const isCompareReady = $derived(selectedQuotes.length >= 2 && selectedQuotes.length <= 3);
	const requestAcceptsQuoteAcceptance = $derived.by(() => {
		if (!request || !requestType) return false;
		return QUOTABLE_STATUSES[requestType].includes(request.status);
	});
	const blockingContract = $derived(
		contract && !['cancelled', 'terminated'].includes(contract.status) ? contract : null
	);
	const createContractQuery = $derived.by(() => {
		if (!acceptedQuote || !request || !requestType || !id) return '';
		const params = new URLSearchParams();
		params.set('quoteId', acceptedQuote.id);
		params.set(requestType === 'work' ? 'workRequestId' : 'materialRequestId', id);
		params.set('expertSupplierId', acceptedQuote.expertSupplierId);
		params.set('customerId', request.customerId);
		return params.toString();
	});
	const compareGridClass = $derived(
		selectedQuotes.length >= 3
			? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3'
			: 'grid gap-3 sm:grid-cols-2'
	);
	const compareHint = $derived.by(() => {
		if (comparableQuotes.length < 2) {
			return 'Comparison needs at least two quotes that are submitted or under review.';
		}
		if (selectedQuotes.length === 0) {
			return `Select 2–3 quotes to compare. ${comparableQuotes.length} are available.`;
		}
		if (selectedQuotes.length === 1) {
			return 'Select at least one more quote to compare.';
		}
		if (selectedQuotes.length === 2) {
			return '2 selected. Compare now, or add a third quote.';
		}
		return '3 selected — the maximum. Deselect one to choose another.';
	});
	const acceptTarget = $derived(
		acceptQuoteId ? (quotes.find((quote) => quote.id === acceptQuoteId) ?? null) : null
	);
	const acceptBlockedReason = $derived(acceptTarget ? acceptBlockReason(acceptTarget) : null);

	const isProvider = $derived(
		authState.user?.userType === 'expert' || authState.user?.userType === 'supplier'
	);
	const providerNoun = $derived(requestType === 'material' ? 'suppliers' : 'experts');
	const matchesProviderRole = $derived(
		requestType === 'work'
			? authState.user?.userType === 'expert'
			: requestType === 'material'
				? authState.user?.userType === 'supplier'
				: false
	);
	const providerIsInvited = $derived.by((): boolean => {
		const userId = authState.user?.id;
		if (!userId || !request || !requestType) return false;

		if (requestType === 'work') {
			const work = request as WorkRequest;
			return [...(work.interestedExperts ?? []), ...(work.invitedExperts ?? [])].includes(userId);
		}

		const material = request as MaterialRequest;
		return [...(material.interestedSuppliers ?? []), ...(material.invitedSuppliers ?? [])].includes(
			userId
		);
	});
	const locationLabel = $derived.by(() => {
		if (!location) return 'Location not set';
		// Providers who have not expressed interest get the area/city, not the
		// full residential address. Customers and invited/interested providers
		// continue to see the complete location.
		if (isProvider && !providerIsInvited) {
			return coarseLocation(location) || 'Location shared after interest';
		}
		return location;
	});
	const requestAcceptsNewQuotes = $derived.by(() => {
		if (!request || !requestType) return false;
		return QUOTABLE_STATUSES[requestType].includes(request.status);
	});
	const providerQuote = $derived.by((): Quote | null => {
		const userId = authState.user?.id;
		if (!userId) return null;

		// The API returns only the signed-in provider's quotes, newest first.
		return (
			quotes.find(
				(quote) =>
					quote.expertSupplierId === userId &&
					!['revised', 'rejected', 'expired'].includes(quote.status)
			) ?? null
		);
	});
	// Mirrors canSubmitQuote() in backend/src/routes/quotes.ts: the role must
	// match the request type, the request must still be sourcing, and the
	// provider must be interested or invited.
	const providerQuoteBlockedReason = $derived.by((): string | null => {
		if (!isProvider) return null;
		if (!matchesProviderRole) return `Only ${providerNoun} can quote on this request.`;
		if (!requestAcceptsNewQuotes) return 'This request is no longer accepting quotes.';
		if (!providerIsInvited) {
			return `Only interested ${providerNoun} can quote on this request.`;
		}
		return null;
	});
	const providerQuoteLoadBlocked = $derived(
		isProvider && !isLoadingQuotes && Boolean(quotesError) && quotes.length === 0
	);
	const providerActionCaption = $derived(
		providerQuoteBlockedReason ??
			(providerQuoteLoadBlocked
				? 'Your quotes could not be loaded. Retry the list before submitting a quote.'
				: null)
	);
	const canOpenQuoteDrawer = $derived(isProvider && !providerActionCaption);
	const providerActionHint = $derived.by(() => {
		if (!isProvider) return '';
		if (providerQuote) {
			return `Version ${providerQuote.version ?? 1} · ${formatStatus(providerQuote.status)} · ${formatMoney(providerQuote.amount, providerQuote.currency)}. Revising supersedes this quote with a new version.`;
		}
		return 'Your quote stays private to you and the customer until the request is contracted.';
	});
	const selectedCurrency = $derived(quoteCurrencyValue[0] ?? 'INR');
	const selectedCurrencySymbol = $derived(
		QUOTE_CURRENCY_SYMBOLS[selectedCurrency] ?? selectedCurrency
	);

	const facts = $derived.by((): Fact[] => {
		const rows: Fact[] = [];

		if (workRequest) {
			rows.push({
				key: 'budget',
				label: 'Budget',
				value: formatMoney(workRequest.expectedCost),
				mono: true
			});
			rows.push({
				key: 'timeline',
				label: 'Timeline',
				value: workRequest.timeline?.trim() || '—'
			});
			rows.push({
				key: 'category',
				label: 'Category',
				value: workRequest.category?.trim() || '—'
			});
			rows.push({
				key: 'location',
				label: 'Location',
				value: locationLabel
			});
		}

		if (materialRequest) {
			rows.push({
				key: 'delivery-location',
				label: 'Delivery location',
				value: locationLabel
			});
			rows.push({
				key: 'delivery-date',
				label: 'Delivery date',
				value: formatDate(materialRequest.deliveryDate)
			});
			rows.push({
				key: 'items',
				label: 'Items',
				value: String(materialRequest.items?.length ?? 0),
				mono: true
			});
		}

		rows.push({
			key: 'expires',
			label: 'Expires',
			value: formatDate(request?.expirationDate)
		});
		rows.push({
			key: 'created',
			label: 'Created',
			value: formatDate(request?.createdAt)
		});
		rows.push({
			key: 'updated',
			label: 'Updated',
			value: formatDateTime(request?.updatedAt),
			mono: true
		});

		return rows;
	});

	const attachments = $derived.by((): AttachmentLink[] => {
		if (materialRequest?.attachments?.length) {
			return materialRequest.attachments.map((file, index) => ({
				key: `${file.filePath}-${index}`,
				name: file.fileName?.trim() || `Attachment ${index + 1}`,
				href: file.filePath,
				meta: [file.fileType?.trim(), file.size > 0 ? formatFileSize(file.size) : '']
					.filter(Boolean)
					.join(' · ')
			}));
		}

		if (workRequest?.images?.length) {
			return workRequest.images.map((url, index) => ({
				key: `${url}-${index}`,
				name: `Photo ${index + 1}`,
				href: url,
				meta: 'Image attachment'
			}));
		}

		return [];
	});

	const activityEvents = $derived.by((): ActivityEvent[] => {
		if (!request) return [];

		const events: ActivityEvent[] = [];

		if (request.createdAt) {
			events.push({
				key: 'request-created',
				at: request.createdAt,
				title: 'Request created',
				detail: `${typeLabel} request published`
			});
		}

		if (request.updatedAt && request.updatedAt !== request.createdAt) {
			events.push({
				key: 'request-updated',
				at: request.updatedAt,
				title: 'Request updated',
				detail: 'Latest change to the request details'
			});
		}

		for (const quote of quotes) {
			if (!quote.submittedAt) continue;
			events.push({
				key: `quote-${quote.id}`,
				at: quote.submittedAt,
				title: `Quote ${formatStatus(quote.status).toLowerCase()}`,
				detail: `${quoteProvider(quote)} · ${formatMoney(quote.amount, quote.currency)}`
			});
		}

		if (contract) {
			const at = contract.updatedAt || contract.createdAt || contract.contractDate;
			if (at) {
				events.push({
					key: `contract-${contract.id}`,
					at,
					title: `Contract ${formatStatus(contract.status).toLowerCase()}`,
					detail: formatMoney(contract.totalAmount)
				});
			}
		}

		return events.filter((event) => Boolean(event.at)).sort((a, b) => timeOf(b.at) - timeOf(a.at));
	});

	// The (app) layout only mounts children once the session is restored, so an
	// effect covers direct loads. Refetch when the id, type, or signed-in user
	// changes, and ignore stale in-flight responses.
	let loadedKey = '';
	let resolvingKey = '';

	async function resolveRequestType(requestId: string): Promise<void> {
		if (!authState.user) return;
		const key = `${authState.user.id}:${requestId}`;
		if (resolvingKey === key) return;
		resolvingKey = key;

		try {
			const resolved = await apiClient.getRequestById(requestId);
			const url = new URL(page.url);
			url.searchParams.set('type', resolved.type);
			await goto(resolve(`/requests/${encodeURIComponent(requestId)}${url.search}${url.hash}`), {
				replaceState: true,
				noScroll: true,
				keepFocus: true
			});
		} catch (error: unknown) {
			resolvingKey = '';
			if (isNotFound(error)) {
				notFound = true;
			} else {
				errorMessage = errorText(
					error,
					'Could not work out whether this is a work or material request.'
				);
			}
			isLoading = false;
		}
	}

	$effect(() => {
		const user = authState.user;
		const token = authState.token;
		const requestId = page.params.id ?? '';
		const type = page.url.searchParams.get('type');

		if (!requestId || !user || !token) return;

		if (type !== 'work' && type !== 'material') {
			void resolveRequestType(requestId);
			return;
		}

		const key = `${user.id}:${type}:${requestId}`;
		if (key === loadedKey) return;

		loadedKey = key;
		void loadRequest(requestId, type);
	});

	function isTabKey(value: string): value is TabKey {
		return (
			value === 'overview' ||
			value === 'quotes' ||
			value === 'interested' ||
			value === 'contract' ||
			value === 'activity'
		);
	}

	function selectTab(value: string): void {
		if (!isTabKey(value)) return;

		const url = new URL(page.url);
		url.searchParams.set('tab', value);
		void goto(resolve(`/requests/${encodeURIComponent(id)}${url.search}${url.hash}`), {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
	}

	function requestStatusVariant(value: string): BadgeVariant {
		const variants: Record<string, BadgeVariant> = {
			open: 'info',
			in_discussion: 'warning',
			awaiting_quotes: 'warning',
			quoting: 'warning',
			ordered: 'success',
			contracted: 'success',
			in_progress: 'success',
			completed: 'success',
			disputed: 'destructive',
			closed: 'outline',
			cancelled: 'outline',
			expired: 'outline'
		};
		return variants[value] ?? 'outline';
	}

	function quoteStatusVariant(value: string): BadgeVariant {
		const variants: Record<string, BadgeVariant> = {
			draft: 'outline',
			submitted: 'info',
			under_review: 'warning',
			accepted: 'success',
			rejected: 'destructive',
			expired: 'outline',
			revised: 'secondary'
		};
		return variants[value] ?? 'outline';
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

	function roleLabel(userType: string | undefined): string {
		if (userType === 'supplier') return 'Supplier';
		if (userType === 'expert') return 'Expert';
		if (userType === 'customer') return 'Customer';
		return 'Provider';
	}

	function displayName(user: AuthUser): string {
		const company = user.profile?.companyName?.trim();
		const fullName = user.profile?.fullName?.trim();
		if (user.userType === 'supplier') {
			return company || fullName || user.email?.split('@')[0] || 'Supplier';
		}
		return fullName || company || user.email?.split('@')[0] || 'Provider';
	}

	function initialsOf(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return 'P';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
	}

	function toDisplayUser(userId: string): DisplayUser {
		const user = profiles[userId];
		const fallbackRole = requestType === 'work' ? 'Expert' : 'Supplier';
		const role = user ? roleLabel(user.userType) : fallbackRole;
		const name = user ? displayName(user) : `Provider ${userId.slice(0, 8)}`;
		const company = user?.profile?.companyName?.trim() || '';
		const expertise = user?.profile?.expertise?.trim() || user?.profile?.category?.trim() || '';
		const detail =
			[company, expertise].find((value) => value && value !== name) ||
			(user ? 'Profile details unavailable' : 'Profile could not be loaded');

		return {
			id: userId,
			name,
			role,
			detail,
			initials: initialsOf(name),
			chatId: chatMap.get(userId)
		};
	}

	function quoteProvider(quote: Quote): string {
		if (quote.expertSupplier) return displayName(quote.expertSupplier);
		if (quote.expertSupplierId) return `Provider ${quote.expertSupplierId.slice(0, 8)}`;
		return 'Provider';
	}

	function quoteValidity(quote: Quote): string {
		if (quote.validityDate) return formatDate(quote.validityDate);
		if (quote.validityDays) return `${quote.validityDays} days`;
		return '—';
	}

	function isComparableQuote(quote: Quote): boolean {
		return quote.status === 'submitted' || quote.status === 'under_review';
	}

	function toggleCompare(quoteId: string, checked: boolean): void {
		if (!checked) {
			selectedForCompare.delete(quoteId);
			return;
		}
		if (selectedForCompare.size >= 3) return;
		selectedForCompare.add(quoteId);
	}

	function isCompareCheckboxDisabled(quote: Quote): boolean {
		return selectedForCompare.size >= 3 && !selectedForCompare.has(quote.id);
	}

	function openCompare(): void {
		if (!isCompareReady) return;
		compareOpen = true;
	}

	function openAcceptDialog(quote: Quote): void {
		if (!isCustomer || isAccepting) return;
		if (acceptBlockReason(quote)) return;
		acceptQuoteId = quote.id;
		acceptError = '';
		acceptDialogOpen = true;
	}

	function acceptBlockReason(quote: Quote): string | null {
		if (!isCustomer) return 'Only the customer can accept a quote.';
		if (!request) return 'The request is still loading.';
		if (quote.status === 'accepted') return 'This quote is already accepted.';
		if (quote.status === 'rejected') return 'This quote was rejected.';
		if (quote.status === 'expired') return 'This quote has expired.';
		if (quote.status === 'revised') return 'This quote was superseded by a revision.';
		if (quote.status === 'draft') return 'This quote has not been submitted yet.';
		if (!isComparableQuote(quote)) {
			return `Quotes marked ${formatStatus(quote.status).toLowerCase()} cannot be accepted.`;
		}
		if (acceptedQuote) return 'Another quote is already accepted for this request.';
		if (!requestAcceptsQuoteAcceptance) {
			return `The request is ${formatStatus(request.status).toLowerCase()}, so quotes can no longer be accepted.`;
		}
		if (blockingContract && blockingContract.expertSupplierId !== quote.expertSupplierId) {
			return 'An active contract exists with a different provider. Resolve it before accepting this quote.';
		}
		return null;
	}

	function parseQuoteTerms(quote: Quote): TermRow[] {
		const raw = quote.additionalTerms?.trim();
		if (!raw) return [];

		const labels: Record<string, string> = {
			deliveryTime: 'Delivery',
			paymentTerms: 'Payment',
			warranty: 'Warranty',
			notes: 'Notes'
		};

		if (raw.startsWith('{')) {
			try {
				const parsed: unknown = JSON.parse(raw);
				if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
					const rows = Object.entries(parsed)
						.filter((entry): entry is [string, string] => typeof entry[1] === 'string')
						.map(([key, value]) => ({
							key,
							label: labels[key] ?? formatStatus(key),
							value: value.trim()
						}))
						.filter((row) => row.value.length > 0);
					if (rows.length > 0) return rows;
				}
			} catch {
				// Legacy plain-text terms can look like JSON; fall through to raw text.
			}
		}

		return [{ key: 'terms', label: 'Terms', value: raw }];
	}

	function acceptErrorMessage(error: unknown): string {
		if (error instanceof ApiError) {
			if (error.status === 401) {
				return 'Your session expired. Sign in again to accept this quote.';
			}
			if (error.status === 403) {
				return 'You do not have permission to accept quotes for this request.';
			}
			if (error.status === 404) {
				return 'This quote or its request no longer exists.';
			}
			if (error.status === 409) {
				return (
					error.data?.message ||
					'This quote changed while you were reviewing it. Refresh and try again.'
				);
			}
			if (error.status >= 500) {
				return 'The server could not accept this quote. Try again in a moment.';
			}
			return error.data?.message || error.message || 'This quote can no longer be accepted.';
		}
		if (error instanceof Error) return error.message;
		return 'Could not accept this quote.';
	}

	function pruneCompareSelection(): void {
		const comparableIds = new SvelteSet(comparableQuotes.map((quote) => quote.id));
		for (const quoteId of selectedForCompare) {
			if (!comparableIds.has(quoteId)) selectedForCompare.delete(quoteId);
		}
	}

	function blankQuoteForm(): QuoteFormState {
		return {
			title: '',
			description: '',
			amount: '',
			validityDays: '30',
			deliveryTime: '',
			paymentTerms: '',
			warranty: '',
			notes: ''
		};
	}

	function quoteCurrencyFor(value: string | undefined): string {
		return QUOTE_CURRENCY_CODES.includes(value as (typeof QUOTE_CURRENCY_CODES)[number])
			? (value as string)
			: 'INR';
	}

	function quoteFormFromQuote(quote: Quote): QuoteFormState {
		const form = blankQuoteForm();
		form.title = quote.title ?? '';
		form.description = quote.description ?? '';
		form.amount = quote.amount !== undefined && quote.amount !== null ? String(quote.amount) : '';
		form.validityDays = String(quote.validityDays ?? 30);

		const raw = quote.additionalTerms?.trim();
		if (!raw) return form;

		if (raw.startsWith('{')) {
			try {
				const parsed: unknown = JSON.parse(raw);
				if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
					const values = parsed as Record<string, unknown>;
					for (const key of QUOTE_TERM_KEYS) {
						const value = values[key];
						if (typeof value === 'string') form[key] = value;
					}
					return form;
				}
			} catch {
				// Legacy plain-text terms can look like JSON; keep them in notes.
			}
		}

		form.notes = raw;
		return form;
	}

	function openQuoteDrawer(): void {
		if (!canOpenQuoteDrawer) return;

		const existing = providerQuote;
		revisionTarget = existing;
		quoteForm = existing ? quoteFormFromQuote(existing) : blankQuoteForm();
		quoteCurrencyValue = [quoteCurrencyFor(existing?.currency)];
		quoteFiles = [];
		quoteFileError = '';
		quoteFormErrors = {};
		quoteSubmitError = '';
		quoteDrawerOpen = true;
	}

	function handleQuoteFileReject(details: FileUploadFileRejectDetails): void {
		const errors = details.files.flatMap((rejection) => rejection.errors);

		if (errors.includes('TOO_MANY_FILES')) {
			quoteFileError = `Attach at most ${MAX_QUOTE_FILES} files.`;
		} else if (errors.includes('FILE_TOO_LARGE')) {
			quoteFileError = 'Each file must be 25 MB or smaller.';
		} else if (errors.includes('FILE_INVALID_TYPE')) {
			quoteFileError = 'Use PDF, Word, Excel, image, DWG or DXF files.';
		} else {
			quoteFileError = 'Some files could not be attached. Check the file type and size.';
		}
	}

	function quoteErrorMessage(error: unknown, isRevision: boolean): string {
		const action = isRevision ? 'revise this quote' : 'submit this quote';

		if (error instanceof ApiError) {
			const backend = error.data?.message?.trim();

			if (error.status === 401) {
				return backend || 'Your session expired. Sign in again to continue.';
			}
			if (error.status === 403) {
				return backend || `You are not allowed to ${action}.`;
			}
			if (error.status === 404) {
				return (
					backend ||
					(isRevision
						? 'This quote no longer exists. Refresh the list and try again.'
						: 'This request no longer exists.')
				);
			}
			if (error.status === 409) {
				return (
					backend || 'This quote changed while you were editing it. Refresh the list and try again.'
				);
			}
			if (error.status >= 500) {
				return backend || `The server could not ${action}. Try again in a moment.`;
			}
			return backend || error.message || `Could not ${action}.`;
		}

		if (error instanceof Error) return error.message;
		return `Could not ${action}.`;
	}

	async function submitProviderQuote(): Promise<void> {
		if (isSubmittingQuote) return;
		if (!id || !requestType || !isProvider) return;
		if (providerQuoteBlockedReason) {
			quoteSubmitError = providerQuoteBlockedReason;
			return;
		}

		const trimmedTitle = quoteForm.title.trim();
		const amountText = quoteForm.amount.trim();
		const validityText = quoteForm.validityDays.trim();
		const errors: QuoteFormErrors = {};

		if (!trimmedTitle) {
			errors.title = 'Add a short title for your quote.';
		}

		let parsedAmount: number | undefined;
		if (amountText) {
			const value = Number(amountText);
			if (!Number.isFinite(value) || value <= 0) {
				errors.amount = 'Enter an amount greater than zero, or leave it blank.';
			} else {
				parsedAmount = value;
			}
		}

		const parsedValidity = Number(validityText);
		if (
			!validityText ||
			!Number.isFinite(parsedValidity) ||
			!Number.isInteger(parsedValidity) ||
			parsedValidity < 1 ||
			parsedValidity > 3650
		) {
			errors.validityDays = 'Enter whole days between 1 and 3,650.';
		}

		quoteFormErrors = errors;
		if (Object.keys(errors).length > 0) {
			quoteSubmitError = '';
			return;
		}

		const target = revisionTarget;
		const isRevision = Boolean(target);
		const description = quoteForm.description.trim();

		isSubmittingQuote = true;
		quoteSubmitError = '';

		try {
			const formData = new FormData();
			formData.append('title', trimmedTitle);
			if (description) formData.append('description', description);
			if (parsedAmount !== undefined) formData.append('amount', String(parsedAmount));
			formData.append('currency', selectedCurrency);
			formData.append('validityDays', String(parsedValidity));

			const terms: Record<string, string> = {};
			for (const key of QUOTE_TERM_KEYS) {
				const value = quoteForm[key].trim();
				if (value) terms[key] = value;
			}
			if (Object.keys(terms).length > 0) {
				formData.append('additionalTerms', JSON.stringify(terms));
			}

			for (const file of quoteFiles) {
				formData.append('files', file);
			}

			let response: { quote?: Quote };

			if (target) {
				response = await apiClient.reviseQuote(target.id, formData);
			} else {
				formData.append('requestId', id);
				formData.append('requestType', requestType);
				response = await apiClient.submitQuote(formData);
			}

			const saved = response?.quote ?? null;
			if (saved) {
				const savedForList: Quote =
					saved.expertSupplier || !authState.user
						? saved
						: { ...saved, expertSupplier: authState.user };
				const next = target
					? quotes.map(
							(quote): Quote =>
								quote.id === target.id
									? { ...quote, status: 'revised', updatedAt: saved.updatedAt }
									: quote
						)
					: quotes;
				quotes = [savedForList, ...next.filter((quote) => quote.id !== saved.id)];
			}

			quoteDrawerOpen = false;
			quoteForm = blankQuoteForm();
			quoteFormErrors = {};
			quoteFiles = [];
			quoteFileError = '';
			revisionTarget = null;
			quoteCurrencyValue = ['INR'];

			toast.success(isRevision ? 'Quote revised' : 'Quote submitted', {
				description:
					saved && saved.amount != null
						? `${formatMoney(saved.amount, saved.currency)} · valid for ${parsedValidity} days`
						: `Valid for ${parsedValidity} days`
			});

			void loadQuotes(id, requestType, requestSequence);
		} catch (error: unknown) {
			quoteSubmitError = quoteErrorMessage(error, isRevision);
		} finally {
			isSubmittingQuote = false;
		}
	}

	function timeOf(value: string | null | undefined): number {
		if (!value) return 0;
		const time = new Date(value).getTime();
		return Number.isNaN(time) ? 0 : time;
	}

	function errorText(error: unknown, fallback: string): string {
		if (error instanceof ApiError) {
			if (error.status === 403) return 'You do not have access to this request.';
			return error.data?.message || error.message || fallback;
		}
		if (error instanceof Error) return error.message;
		return fallback;
	}

	function isNotFound(error: unknown): boolean {
		return error instanceof ApiError && error.status === 404;
	}

	function findContract(
		contracts: Contract[],
		requestId: string,
		type: RequestType
	): Contract | null {
		const matches = contracts.filter((candidate) =>
			type === 'work'
				? candidate.workRequestId === requestId
				: candidate.materialRequestId === requestId
		);

		if (matches.length === 0) return null;

		// Show the live agreement rather than an older cancelled or terminated
		// one when the request has more than one contract record.
		const active = matches.filter(
			(candidate) => !['cancelled', 'terminated'].includes(candidate.status)
		);
		return (active.length > 0 ? active : matches).sort(
			(a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt)
		)[0];
	}

	function buildChatMap(
		chats: Chat[],
		requestId: string,
		type: RequestType,
		currentUserId: string
	): SvelteMap<string, string> {
		const map = new SvelteMap<string, string>();
		if (!currentUserId) return map;

		const counterpartIds = new SvelteSet<string>();
		for (const chat of chats) {
			for (const participant of chat.participants) {
				if (participant !== currentUserId) counterpartIds.add(participant);
			}
		}

		for (const counterpartId of counterpartIds) {
			const candidates = chats.filter(
				(chat) =>
					chat.participants.includes(counterpartId) && chat.participants.includes(currentUserId)
			);
			const requestChat = candidates.find((chat) =>
				type === 'work' ? chat.workRequestId === requestId : chat.materialRequestId === requestId
			);
			const chosen =
				requestChat ?? candidates.sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt))[0];

			if (chosen) map.set(counterpartId, chosen.id);
		}

		return map;
	}

	async function loadRequest(requestId: string, type: RequestType): Promise<void> {
		const sequence = ++requestSequence;

		isLoading = true;
		notFound = false;
		errorMessage = '';
		request = null;
		quotes = [];
		contract = null;
		profiles = {};
		chatMap.clear();
		selectedForCompare.clear();
		compareOpen = false;
		acceptDialogOpen = false;
		acceptQuoteId = null;
		isAccepting = false;
		acceptError = '';
		quoteDrawerOpen = false;
		quoteForm = blankQuoteForm();
		quoteFormErrors = {};
		quoteFiles = [];
		quoteFileError = '';
		quoteSubmitError = '';
		isSubmittingQuote = false;
		revisionTarget = null;
		quoteCurrencyValue = ['INR'];
		quotesError = '';
		contractError = '';
		isLoadingQuotes = false;
		isLoadingContract = false;
		isLoadingInterested = false;

		try {
			const next =
				type === 'work'
					? ((await apiClient.getWorkRequestById(requestId)) as WorkRequest)
					: ((await apiClient.getMaterialRequestById(requestId)) as MaterialRequest);

			if (sequence !== requestSequence) return;

			request = next;
			isLoading = false;

			setAgentContext({
				surface: 'request',
				entityType: 'request',
				entityId: requestId,
				title: next.title?.trim() || 'Request'
			});

			loadRelated(requestId, type, next, sequence);
		} catch (error: unknown) {
			if (sequence !== requestSequence) return;

			if (isNotFound(error)) {
				notFound = true;
			} else {
				errorMessage = errorText(error, 'Could not load this request.');
			}
		} finally {
			if (sequence === requestSequence) isLoading = false;
		}
	}

	function loadRelated(
		requestId: string,
		type: RequestType,
		data: WorkRequest | MaterialRequest,
		sequence: number
	): void {
		const ids =
			type === 'work'
				? ((data as WorkRequest).interestedExperts ?? [])
				: ((data as MaterialRequest).interestedSuppliers ?? []);
		const uniqueIds = [...new SvelteSet(ids.filter((value): value is string => Boolean(value)))];

		void loadQuotes(requestId, type, sequence);
		void loadContract(requestId, type, sequence);

		if (uniqueIds.length === 0) {
			isLoadingInterested = false;
			return;
		}

		void loadInterested(uniqueIds, requestId, type, sequence);
	}

	async function loadQuotes(requestId: string, type: RequestType, sequence: number): Promise<void> {
		isLoadingQuotes = true;
		quotesError = '';

		try {
			const response = await apiClient.getQuotesForRequest(requestId, type);
			if (sequence !== requestSequence) return;
			quotes = (response.quotes ?? []) as Quote[];
			pruneCompareSelection();
		} catch (error: unknown) {
			if (sequence !== requestSequence) return;

			// A provider who is not interested or has the wrong role cannot read
			// the quote list. That is an expected read-only state, not a failed
			// load; the header already explains how to become eligible.
			const expectedProviderDenial =
				isProvider &&
				error instanceof ApiError &&
				error.status === 403 &&
				(!matchesProviderRole || !providerIsInvited);

			if (expectedProviderDenial) {
				quotes = [];
				quotesError = '';
			} else {
				quotesError = errorText(error, 'Could not load quotes for this request.');
			}
		} finally {
			if (sequence === requestSequence) isLoadingQuotes = false;
		}
	}

	async function loadContract(
		requestId: string,
		type: RequestType,
		sequence: number
	): Promise<void> {
		isLoadingContract = true;
		contractError = '';

		try {
			const contracts = await apiClient.getUserContracts();
			if (sequence !== requestSequence) return;
			contract = findContract(contracts, requestId, type);
		} catch (error: unknown) {
			if (sequence !== requestSequence) return;
			contract = null;
			contractError = errorText(error, 'Could not load contract details.');
		} finally {
			if (sequence === requestSequence) isLoadingContract = false;
		}
	}

	async function loadInterested(
		userIds: string[],
		requestId: string,
		type: RequestType,
		sequence: number
	): Promise<void> {
		isLoadingInterested = true;

		const nextProfiles: Record<string, AuthUser> = {};
		await Promise.all(
			userIds.map(async (userId) => {
				try {
					nextProfiles[userId] = await apiClient.getUserById(userId);
				} catch {
					// Keep the fallback name; one unavailable profile must not hide
					// the rest of the interested providers.
				}
			})
		);

		if (sequence !== requestSequence) return;
		profiles = nextProfiles;

		try {
			const chats = await apiClient.getUserChats();
			if (sequence !== requestSequence) return;

			const nextChatMap = buildChatMap(chats, requestId, type, authState.user?.id ?? '');
			chatMap.clear();
			for (const [participantId, chatId] of nextChatMap) {
				chatMap.set(participantId, chatId);
			}
		} catch {
			if (sequence === requestSequence) chatMap.clear();
		} finally {
			if (sequence === requestSequence) isLoadingInterested = false;
		}
	}

	function retryRequest(): void {
		if (!id || !requestType) return;
		void loadRequest(id, requestType);
	}

	function retryQuotes(): void {
		if (!id || !requestType) return;
		void loadQuotes(id, requestType, requestSequence);
	}

	async function expressInterest(): Promise<void> {
		const userId = authState.user?.id;
		if (!request || !requestType || !userId || expressingInterestId === request.id) return;
		if (!matchesProviderRole || !requestAcceptsNewQuotes || providerIsInvited) return;

		const origin = {
			requestId: request.id,
			requestType,
			customerId: request.customerId,
			sequence: requestSequence
		};
		expressingInterestId = origin.requestId;
		try {
			const result = await apiClient.sendInterest({
				targetUserId: origin.customerId,
				...(origin.requestType === 'work'
					? { workRequestId: origin.requestId }
					: { materialRequestId: origin.requestId }),
				predefinedMessageKey:
					origin.requestType === 'work'
						? 'PROVIDER_INTEREST_IN_WORK_REQUEST'
						: 'SUPPLIER_INTEREST_IN_MATERIAL_REQUEST'
			});

			// The user may have opened another request while interest was
			// pending. Do not update the new page or redirect to the old chat.
			if (
				requestSequence !== origin.sequence ||
				id !== origin.requestId ||
				requestType !== origin.requestType ||
				request?.id !== origin.requestId
			) {
				return;
			}

			if (requestType === 'work') {
				request = {
					...(request as WorkRequest),
					interestedExperts: [...((request as WorkRequest).interestedExperts ?? []), userId]
				} as WorkRequest;
			} else {
				request = {
					...(request as MaterialRequest),
					interestedSuppliers: [...((request as MaterialRequest).interestedSuppliers ?? []), userId]
				} as MaterialRequest;
			}

			toast.success('Interest sent', {
				description: 'The customer can now see your profile and reply in chat.'
			});
			if (result?.chatId) {
				await goto(resolve(`/chat/${result.chatId}` as '/chat'));
			}
		} catch (error: unknown) {
			toast.error('Could not express interest', {
				description:
					error instanceof Error && error.message
						? error.message
						: 'Please try again in a moment.'
			});
		} finally {
			if (expressingInterestId === origin.requestId) expressingInterestId = null;
		}
	}

	function openStatusAction(action: StatusAction): void {
		if (statusUpdating) return;
		statusAction = action;
		statusError = '';
		statusDialogOpen = true;
	}

	async function confirmStatusAction(): Promise<void> {
		if (!statusAction || !request || !requestType || statusUpdating) return;

		const origin = {
			id: request.id,
			type: requestType,
			sequence: requestSequence,
			title,
			action: statusAction
		};
		const nextStatus = origin.action.value;
		statusUpdating = true;
		statusError = '';

		try {
			if (origin.type === 'work') {
				await apiClient.updateWorkRequestStatus(origin.id, nextStatus);
			} else {
				await apiClient.updateMaterialRequestStatus(origin.id, nextStatus);
			}

			if (
				requestSequence !== origin.sequence ||
				id !== origin.id ||
				requestType !== origin.type
			) {
				return;
			}

			request = {
				...request,
				status: nextStatus,
				updatedAt: new Date().toISOString()
			} as WorkRequest | MaterialRequest;

			statusDialogOpen = false;
			toast.success('Request updated', {
				description: `${origin.action.label} · ${origin.title}`
			});
			statusAction = null;

			void loadContract(origin.id, origin.type, origin.sequence);
		} catch (error: unknown) {
			statusError = errorText(error, 'Could not update this request.');
		} finally {
			statusUpdating = false;
		}
	}

	async function refreshQuotesAfterAccept(sequence: number): Promise<void> {
		if (!id || !requestType) return;

		try {
			const response = await apiClient.getQuotesForRequest(id, requestType);
			if (sequence !== requestSequence) return;
			quotes = (response.quotes ?? []) as Quote[];
			quotesError = '';

			const nextAccepted = quotes.find((quote) => quote.status === 'accepted');
			if (nextAccepted && request && request.status !== 'contracted') {
				request = {
					...request,
					status: 'contracted',
					updatedAt: nextAccepted.updatedAt || new Date().toISOString()
				} as WorkRequest | MaterialRequest;
			}

			pruneCompareSelection();
		} catch (error: unknown) {
			if (sequence !== requestSequence) return;
			quotesError = errorText(
				error,
				'The quote was accepted, but the quote list could not be refreshed.'
			);
		}
	}

	async function confirmAccept(): Promise<void> {
		if (isAccepting || !acceptTarget) return;

		const reason = acceptBlockReason(acceptTarget);
		if (reason) {
			acceptError = reason;
			return;
		}

		const target = acceptTarget;
		const sequence = requestSequence;
		const now = new Date().toISOString();

		isAccepting = true;
		acceptError = '';

		try {
			await apiClient.updateQuoteStatus(target.id, 'accepted');

			quotes = quotes.map(
				(quote): Quote =>
					quote.id === target.id
						? { ...quote, status: 'accepted', updatedAt: now }
						: quote.status === 'submitted' || quote.status === 'under_review'
							? { ...quote, status: 'rejected', updatedAt: now }
							: quote
			);

			if (request) {
				request = {
					...request,
					status: 'contracted',
					updatedAt: now
				} as WorkRequest | MaterialRequest;
			}

			quotesError = '';
			selectedForCompare.clear();
			acceptDialogOpen = false;
			compareOpen = false;

			toast.success('Quote accepted', {
				description: `${quoteProvider(target)} · ${formatMoney(target.amount, target.currency)}. Other quotes were rejected.`
			});

			if (id && requestType) {
				void refreshQuotesAfterAccept(sequence);
				void loadContract(id, requestType, sequence);
			}
		} catch (error: unknown) {
			acceptError = acceptErrorMessage(error);
			void refreshQuotesAfterAccept(sequence);
		} finally {
			isAccepting = false;
		}
	}

	function retryContract(): void {
		if (!id || !requestType) return;
		void loadContract(id, requestType, requestSequence);
	}

	function retryInterested(): void {
		if (!id || !requestType) return;
		void loadInterested(interestedIds, id, requestType, requestSequence);
	}

	function askGefifi(): void {
		openAgent({
			surface: 'request',
			entityType: 'request',
			entityId: id,
			title: title
		});
	}
</script>

<svelte:head>
	<title>{pageTitle}</title>
</svelte:head>

{#snippet backToRequests()}
	<Button variant="link" size="xs" class="body-sm px-0">
		{#snippet asChild(props)}
			<a {...props()} href={resolve('/requests')}>
				<ArrowLeftIcon aria-hidden="true" />
				Requests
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
		</AlertActions>
	</Alert>
{/snippet}

{#snippet tableSkeleton()}
	<div class="space-y-2" aria-busy="true">
		<Skeleton class="h-9 w-full rounded-lg" />
		{#each [...Array(3).keys()] as row (row)}
			<Skeleton class="h-11 w-full rounded-lg" />
		{/each}
	</div>
{/snippet}

{#snippet peopleSkeleton()}
	<div
		class="border-hairline bg-surface divide-hairline divide-y overflow-hidden rounded-lg border"
		aria-busy="true"
	>
		{#each [...Array(3).keys()] as row (row)}
			<div class="flex items-center gap-3 px-4 py-3">
				<Skeleton class="size-8 rounded-full" />
				<div class="flex-1 space-y-1">
					<Skeleton class="h-4 w-40 max-w-full" />
					<Skeleton class="h-3 w-24 max-w-full" />
				</div>
			</div>
		{/each}
	</div>
{/snippet}

<div class="space-y-6">
	{@render backToRequests()}

	{#if !id || !requestType}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<p class="eyebrow-mono">Not found</p>
				<EmptyTitle class="display-sm">Request not found</EmptyTitle>
				<EmptyDescription class="body-sm">{invalidLinkMessage}</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>Back to requests</a>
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
				<EmptyTitle class="display-sm">Request not found</EmptyTitle>
				<EmptyDescription class="body-sm">
					No {typeLabel.toLowerCase()} request matches this link. It may have been removed, or the link
					may be wrong.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>Back to requests</a>
					{/snippet}
				</Button>
				<Button size="sm" variant="outline" class="btn-secondary" onclick={retryRequest}>
					Retry
				</Button>
			</EmptyActions>
		</Empty>
	{:else if isLoading}
		<div class="space-y-6" aria-busy="true">
			<div class="space-y-3">
				<div class="flex gap-2">
					<Skeleton class="h-6 w-14" />
					<Skeleton class="h-6 w-20" />
				</div>
				<Skeleton class="h-8 w-2/3 max-w-2xl" />
				<div class="flex flex-wrap gap-4">
					<Skeleton class="h-4 w-40 max-w-full" />
					<Skeleton class="h-4 w-32" />
					<Skeleton class="h-4 w-28" />
				</div>
			</div>
			<div class="border-hairline flex gap-4 border-b pb-2">
				{#each ['Overview', 'Quotes', 'Interested', 'Contract', 'Activity'] as tab (tab)}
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
	{:else if errorMessage}
		{@render retryAlert('Could not load this request', errorMessage, retryRequest)}
	{:else if request}
		<header class="space-y-4">
			<div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
				<div class="min-w-0 space-y-2">
					<div class="flex flex-wrap items-center gap-2">
						<Badge variant={requestType === 'work' ? 'outline' : 'secondary'}>
							{typeLabel}
						</Badge>
						<Badge variant={statusVariant}>{formatStatus(status)}</Badge>
					</div>

					<h1 class="display-md text-ink min-w-0 break-words" {title}>{title}</h1>

					<div class="body-sm text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
						<span class="inline-flex min-w-0 items-center gap-1.5">
							<MapPinIcon size={14} aria-hidden="true" />
							<span class="truncate">{locationLabel}</span>
						</span>
						<span class="inline-flex items-center gap-1.5">
							<CalendarBlankIcon size={14} aria-hidden="true" />
							Created {formatDate(request.createdAt)}
						</span>
						<span
							class="inline-flex items-center gap-1.5"
							title={formatDateTime(request.updatedAt)}
						>
							<ClockIcon size={14} aria-hidden="true" />
							Updated {formatRelativeTime(request.updatedAt)}
						</span>
					</div>
				</div>

				<div class="flex shrink-0 flex-wrap gap-2">
					{#each statusActions as action (action.value)}
						<Button
							variant="outline"
							class={action.destructive ? 'btn-secondary text-danger-ink' : 'btn-secondary'}
							onclick={() => openStatusAction(action)}
						>
							{#if action.destructive}
								<WarningCircleIcon aria-hidden="true" />
							{:else}
								<CheckCircleIcon aria-hidden="true" />
							{/if}
							{action.label}
						</Button>
					{/each}
					{#if isProvider && matchesProviderRole && requestAcceptsNewQuotes && !providerIsInvited}
						<Button
							variant="outline"
							class="btn-secondary"
							onclick={expressInterest}
							loading={Boolean(request && expressingInterestId === request.id)}
							loadingText="Sending…"
						>
							<PaperPlaneTiltIcon aria-hidden="true" />
							Express interest
						</Button>
					{/if}
					{#if isCustomer && status === 'open'}
						<Button variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a
									{...props()}
									href={resolve(`/requests/${encodeURIComponent(id)}/edit` as '/requests')}
								>
									<PencilSimpleIcon aria-hidden="true" />
									Edit request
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
		>
			<TabsList class="w-full gap-0 overflow-x-auto">
				<TabsIndicator />
				<TabsTrigger value="overview" class="px-2">Overview</TabsTrigger>
				<TabsTrigger value="quotes" class="px-2">
					Quotes
					{#if !isLoadingQuotes && !quotesError}
						<Badge size="sm" variant="secondary" class="hidden sm:inline-flex">{quotes.length}</Badge>
					{/if}
				</TabsTrigger>
				{#if isCustomer}
					<TabsTrigger value="interested" class="px-2">
						Interested
						{#if interestedIds.length > 0}
							<Badge size="sm" variant="secondary" class="hidden sm:inline-flex"
								>{interestedIds.length}</Badge
							>
						{/if}
					</TabsTrigger>
				{/if}
				<TabsTrigger value="contract" class="px-2">Contract</TabsTrigger>
				<TabsTrigger value="activity" class="px-2">Activity</TabsTrigger>
			</TabsList>

			<TabsContent value="overview" class="pt-4">
				<div class="grid gap-6 lg:grid-cols-3">
					<div class="space-y-6 lg:col-span-2">
						<section aria-labelledby="request-description">
							<h2 id="request-description" class="eyebrow-mono">Description</h2>
							<p class="body-md text-ink mt-2 break-words whitespace-pre-line">
								{request.description?.trim() || 'No description provided.'}
							</p>
						</section>

						{#if materialRequest}
							<section aria-labelledby="request-items">
								<h2 id="request-items" class="eyebrow-mono">Items</h2>
								{#if materialRequest.items?.length}
									<TableScrollArea class="mt-2">
										<Table size="sm">
											<TableHeader>
												<TableRow>
													<TableColumnHeader>Item</TableColumnHeader>
													<TableColumnHeader numeric>Quantity</TableColumnHeader>
													<TableColumnHeader>Notes</TableColumnHeader>
												</TableRow>
											</TableHeader>
											<TableBody>
												{#each materialRequest.items as item, index (`${item.itemName}-${index}`)}
													<TableRow>
														<TableCell>
															<span class="body-sm-strong text-ink">
																{item.itemName?.trim() || '—'}
															</span>
														</TableCell>
														<TableCell numeric>
															<span class="data-value">{item.quantity?.trim() || '—'}</span>
														</TableCell>
														<TableCell>
															<span class="body-sm text-muted-foreground">
																{item.notes?.trim() || '—'}
															</span>
														</TableCell>
													</TableRow>
												{/each}
											</TableBody>
										</Table>
									</TableScrollArea>
								{:else}
									<p class="body-sm text-muted-foreground mt-2">No items listed.</p>
								{/if}
							</section>
						{/if}

						{#if workRequest}
							<section aria-labelledby="request-materials">
								<h2 id="request-materials" class="eyebrow-mono">Materials suggested</h2>
								<p class="body-sm text-ink mt-2 break-words whitespace-pre-line">
									{workRequest.materialsSuggested?.trim() || 'No materials suggested.'}
								</p>
							</section>
						{/if}

						<section aria-labelledby="request-attachments">
							<h2 id="request-attachments" class="eyebrow-mono">Attachments</h2>
							{#if attachments.length > 0}
								<ul
									class="divide-hairline border-hairline bg-surface mt-2 divide-y overflow-hidden rounded-lg border"
								>
									{#each attachments as file (file.key)}
										<li>
											<a
												href={safeUrl(file.href) ?? undefined}
												target="_blank"
												rel="external noopener noreferrer"
												class="hover:bg-surface-subtle flex items-center gap-3 px-3 py-2"
											>
												<PaperclipIcon
													size={16}
													class="text-muted-foreground shrink-0"
													aria-hidden="true"
												/>
												<span class="min-w-0 flex-1">
													<span class="body-sm-strong text-ink block truncate">
														{file.name}
													</span>
													<span class="caption text-muted-foreground block truncate">
														{file.meta || 'Attachment'}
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
							{:else}
								<p class="body-sm text-muted-foreground mt-2">No attachments.</p>
							{/if}
						</section>
					</div>

					<aside class="space-y-4">
						<Card size="sm">
							<CardBody class="p-0">
								<h2 class="eyebrow-mono px-4 pt-4 pb-2">Request facts</h2>
								<dl class="divide-hairline border-hairline divide-y border-t">
									{#each facts as fact (fact.key)}
										<div class="flex items-start justify-between gap-4 px-4 py-2.5">
											<dt class="caption text-muted-foreground shrink-0 pt-0.5">
												{fact.label}
											</dt>
											<dd class="min-w-0 text-end break-words">
												<span class={fact.mono ? 'data-value text-ink' : 'body-sm text-ink'}>
													{fact.value}
												</span>
											</dd>
										</div>
									{/each}
								</dl>
							</CardBody>
						</Card>
					</aside>
				</div>
			</TabsContent>

			<TabsContent value="quotes" class="pt-4">
				{#if isProvider && (!isLoadingQuotes || quotes.length > 0)}
					<div class="mb-4 flex flex-wrap items-start justify-between gap-3">
						<div class="min-w-0">
							<p class="body-sm-strong text-ink">
								{providerQuote ? 'Your quote' : 'Quote this request'}
							</p>
							<p class="caption text-muted-foreground max-w-prose">{providerActionHint}</p>
						</div>
						<div class="flex shrink-0 flex-wrap items-center gap-2">
							{#if providerActionCaption}
								<p class="caption text-muted-foreground max-w-72 sm:text-end">
									{providerActionCaption}
								</p>
							{:else}
								<Button size="sm" onclick={openQuoteDrawer}>
									{#if providerQuote}
										<PencilSimpleIcon aria-hidden="true" />
										Revise quote
									{:else}
										<PaperPlaneTiltIcon aria-hidden="true" />
										Submit quote
									{/if}
								</Button>
							{/if}
						</div>
					</div>
				{/if}

				{#if isLoadingQuotes && quotes.length === 0}
					{@render tableSkeleton()}
				{:else if quotesError && quotes.length === 0}
					{@render retryAlert('Could not load quotes', quotesError, retryQuotes)}
				{:else if quotes.length === 0}
					<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
						<EmptyIcon class="text-muted-foreground bg-transparent p-0">
							<QuotesIcon size={24} aria-hidden="true" />
						</EmptyIcon>
						<EmptyContent>
							<EmptyTitle class="display-sm">No quotes yet</EmptyTitle>
							<EmptyDescription class="body-sm">
								{#if isProvider}
									You have not submitted a quote for this request yet.
								{:else}
									Quotes from experts and suppliers will appear here as they respond to this
									request.
								{/if}
							</EmptyDescription>
						</EmptyContent>
					</Empty>
				{:else}
					{#if quotesError}
						<div class="mb-4">
							{@render retryAlert('Could not refresh quotes', quotesError, retryQuotes)}
						</div>
					{/if}

					{#if acceptedQuote}
						<Alert status="success" class="mb-4">
							<AlertIndicator>
								<CheckCircleIcon aria-hidden="true" />
							</AlertIndicator>
							<AlertContent>
								<AlertTitle>Quote accepted</AlertTitle>
								<AlertDescription>
									{#if isCustomer}
										{quoteProvider(acceptedQuote)} was selected{#if acceptedQuote.amount !== undefined && acceptedQuote.amount !== null}{' '}
											for {formatMoney(acceptedQuote.amount, acceptedQuote.currency)}{/if}. All other
										quotes for this request were rejected, and the request is contracted.
									{:else}
										This request is contracted. {quoteProvider(acceptedQuote)} was selected{#if acceptedQuote.amount !== undefined && acceptedQuote.amount !== null}{' '}
											for {formatMoney(acceptedQuote.amount, acceptedQuote.currency)}{/if}.
									{/if}
								</AlertDescription>
							</AlertContent>
							{#if isCustomer}
								<AlertActions>
									{#if blockingContract}
										{@const contractId = blockingContract.id}
										<Button size="sm" variant="outline" class="btn-secondary">
											{#snippet asChild(props)}
												<a {...props()} href={resolve(`/contracts/${contractId}`)}>
													Open contract
													<ArrowRightIcon aria-hidden="true" />
												</a>
											{/snippet}
										</Button>
									{:else if createContractQuery}
										<Button size="sm">
											{#snippet asChild(props)}
												<a
													{...props()}
													href={resolve(
														`/contracts/create?${createContractQuery}` as '/contracts/create'
													)}
												>
													Create contract
													<ArrowRightIcon aria-hidden="true" />
												</a>
											{/snippet}
										</Button>
									{/if}
								</AlertActions>
							{/if}
						</Alert>
					{/if}

					{#if isCustomer && !acceptedQuote}
						<div class="mb-4 flex flex-wrap items-start justify-between gap-3">
							<div class="min-w-0">
								<p class="body-sm-strong text-ink">Compare quotes</p>
								<p class="caption text-muted-foreground max-w-prose">{compareHint}</p>
							</div>
							<div class="flex shrink-0 items-center gap-2">
								{#if selectedQuotes.length > 0}
									<Badge size="sm" variant="secondary">
										{selectedQuotes.length} selected
									</Badge>
								{/if}
								<Button size="sm" onclick={openCompare} disabled={!isCompareReady}>
									<ScalesIcon aria-hidden="true" />
									Compare
								</Button>
							</div>
						</div>
					{/if}

					<div class="grid gap-3 sm:hidden">
						{#each quotes as quote (quote.id)}
							{@const reason = isCustomer && !acceptedQuote ? acceptBlockReason(quote) : null}
							{@const comparable = isComparableQuote(quote)}
							<Card size="sm">
								<CardBody class="flex flex-col gap-3">
									<div class="flex items-start justify-between gap-3">
										<div class="min-w-0">
											<p class="body-sm-strong text-ink break-words">{quoteProvider(quote)}</p>
											<p class="caption text-muted-foreground break-words">
												{quote.title?.trim() || 'Quote'}
											</p>
										</div>
										<Badge size="sm" variant={quoteStatusVariant(quote.status)}>
											{formatStatus(quote.status)}
										</Badge>
									</div>
									<dl class="grid grid-cols-2 gap-x-3 gap-y-2">
										<div class="min-w-0">
											<dt class="eyebrow-mono">Amount</dt>
											<dd class="data-value text-ink">
												{formatMoney(quote.amount, quote.currency)}
											</dd>
										</div>
										<div class="min-w-0">
											<dt class="eyebrow-mono">Validity</dt>
											<dd class="data-value text-ink">{quoteValidity(quote)}</dd>
										</div>
										<div class="min-w-0">
											<dt class="eyebrow-mono">Version</dt>
											<dd class="data-value text-ink">v{quote.version ?? 1}</dd>
										</div>
										<div class="min-w-0">
											<dt class="eyebrow-mono">Submitted</dt>
											<dd class="data-value text-ink">{formatDate(quote.submittedAt)}</dd>
										</div>
									</dl>
									{#if isCustomer && !acceptedQuote}
										<div class="flex items-center gap-2">
											<Checkbox
												size="sm"
												checked={selectedForCompare.has(quote.id)}
												disabled={!comparable || isCompareCheckboxDisabled(quote)}
												onCheckedChange={(details) =>
													toggleCompare(quote.id, details.checked === true)}
												aria-label={`Select ${quoteProvider(quote)} quote for comparison`}
											/>
											<span class="caption text-muted-foreground">Compare</span>
										</div>
										{#if reason}
											<p class="caption text-muted-foreground">{reason}</p>
										{:else}
											<Button
												size="sm"
												class="self-start"
												onclick={() => openAcceptDialog(quote)}
											>
												<CheckCircleIcon aria-hidden="true" />
												Accept quote
											</Button>
										{/if}
									{/if}
								</CardBody>
							</Card>
						{/each}
					</div>

					<div class="hidden sm:block">
						<TableScrollArea>
							<Table size="sm">
							<TableHeader>
								<TableRow>
									{#if isCustomer && !acceptedQuote}
										<TableColumnHeader class="w-10">
											<span class="sr-only">Compare</span>
										</TableColumnHeader>
									{/if}
									<TableColumnHeader>Provider</TableColumnHeader>
									<TableColumnHeader numeric>Amount</TableColumnHeader>
									<TableColumnHeader>Validity</TableColumnHeader>
									<TableColumnHeader>Version</TableColumnHeader>
									<TableColumnHeader>Status</TableColumnHeader>
									<TableColumnHeader>Submitted</TableColumnHeader>
									{#if isCustomer && !acceptedQuote}
										<TableColumnHeader>Decision</TableColumnHeader>
									{/if}
								</TableRow>
							</TableHeader>
							<TableBody>
								{#each quotes as quote (quote.id)}
									{@const reason = isCustomer && !acceptedQuote ? acceptBlockReason(quote) : null}
									{@const comparable = isComparableQuote(quote)}
									<TableRow>
										{#if isCustomer && !acceptedQuote}
											<TableCell>
												<Checkbox
													size="sm"
													checked={selectedForCompare.has(quote.id)}
													disabled={!comparable || isCompareCheckboxDisabled(quote)}
													onCheckedChange={(details) =>
														toggleCompare(quote.id, details.checked === true)}
													aria-label={`Select ${quoteProvider(quote)} quote for comparison`}
													title={!comparable
														? 'Only submitted or under-review quotes can be compared.'
														: isCompareCheckboxDisabled(quote)
															? 'You can compare up to 3 quotes.'
															: undefined}
												/>
											</TableCell>
										{/if}
										<TableCell>
											<span class="body-sm-strong text-ink block">
												{quoteProvider(quote)}
											</span>
											<span class="caption text-muted-foreground block truncate">
												{quote.title?.trim() || 'Quote'}
											</span>
										</TableCell>
										<TableCell numeric>
											<span class="data-value">{formatMoney(quote.amount, quote.currency)}</span>
										</TableCell>
										<TableCell>
											<span class="data-value whitespace-nowrap">{quoteValidity(quote)}</span>
										</TableCell>
										<TableCell>
											<span class="data-value">v{quote.version ?? 1}</span>
										</TableCell>
										<TableCell>
											<Badge size="sm" variant={quoteStatusVariant(quote.status)}>
												{formatStatus(quote.status)}
											</Badge>
										</TableCell>
										<TableCell>
											<span class="data-value text-muted-foreground whitespace-nowrap">
												{formatDate(quote.submittedAt)}
											</span>
										</TableCell>
										{#if isCustomer && !acceptedQuote}
											<TableCell>
												{#if reason}
													<Button
														size="xs"
														variant="outline"
														class="btn-secondary"
														disabled
														title={reason}
													>
														Accept
													</Button>
													<span class="caption text-muted-foreground mt-1 block min-w-40">
														{reason}
													</span>
												{:else}
													<Button size="xs" onclick={() => openAcceptDialog(quote)}>
														<CheckCircleIcon aria-hidden="true" />
														Accept
													</Button>
												{/if}
											</TableCell>
										{/if}
									</TableRow>
								{/each}
							</TableBody>
							</Table>
						</TableScrollArea>
					</div>
					<p class="caption text-muted-foreground mt-2">
						{#if isCustomer}
							{#if acceptedQuote}
								This request is contracted. Other quotes are shown for reference.
							{:else}
								Select 2–3 quotes to compare, or accept one quote to contract the request.
							{/if}
						{:else}
							Only the customer can accept a quote. You can submit or revise your own quote while
							the request is open.
						{/if}
					</p>

					{#if isCustomer && !acceptedQuote}
						<Drawer bind:open={compareOpen} swipeDirection="end">
							<DrawerBackdrop />
							<DrawerPositioner>
								<DrawerContent
									size="xl"
									class="data-[swipe-direction=right]:w-[min(64rem,calc(100vw-2rem))]"
								>
									<DrawerHeader>
										<DrawerTitle class="display-sm">Compare quotes</DrawerTitle>
										<DrawerCloseIcon />
										<DrawerDescription class="body-sm">
											{title} · {selectedQuotes.length} of {comparableQuotes.length} comparable quotes.
											{#if requestType === 'material'}
												Material line items are not itemized here; compare the quoted totals, terms,
												and files.
											{/if}
										</DrawerDescription>
									</DrawerHeader>
									<DrawerBody class="space-y-4">
										{#if selectedQuotes.length < 2}
											<Empty
												class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10"
											>
												<EmptyIcon class="text-muted-foreground bg-transparent p-0">
													<ScalesIcon size={24} aria-hidden="true" />
												</EmptyIcon>
												<EmptyContent>
													<EmptyTitle class="display-sm">Selection changed</EmptyTitle>
													<EmptyDescription class="body-sm">
														Close this drawer and select at least two quotes that are still under
														review.
													</EmptyDescription>
												</EmptyContent>
											</Empty>
										{:else}
											{#if requestType === 'material'}
												<Alert status="info">
													<AlertIndicator>
														<FileTextIcon aria-hidden="true" />
													</AlertIndicator>
													<AlertContent>
														<AlertTitle>Material quotes are indicative</AlertTitle>
														<AlertDescription>
															Line items are not part of the quote record on this page. Open each
															provider's files for the itemised breakdown.
														</AlertDescription>
													</AlertContent>
												</Alert>
											{/if}

											<div class={compareGridClass}>
												{#each selectedQuotes as quote (quote.id)}
													{@const reason = acceptBlockReason(quote)}
													{@const terms = parseQuoteTerms(quote)}
													<div
														class="border-hairline bg-surface flex min-w-0 flex-col overflow-hidden rounded-lg border"
													>
														<div
															class="border-hairline bg-surface-subtle flex items-start justify-between gap-2 border-b px-3 py-2.5"
														>
															<div class="min-w-0">
																<p class="body-sm-strong text-ink break-words">
																	{quoteProvider(quote)}
																</p>
																<p class="caption text-muted-foreground break-words">
																	{quote.title?.trim() || 'Quote'}
																</p>
															</div>
															<Badge size="sm" variant={quoteStatusVariant(quote.status)}>
																{formatStatus(quote.status)}
															</Badge>
														</div>

														<dl class="divide-hairline divide-y">
															<div class="px-3 py-2">
																<dt class="eyebrow-mono">Amount</dt>
																<dd class="data-value-lg text-ink break-words">
																	{formatMoney(quote.amount, quote.currency)}
																</dd>
																{#if quote.amount == null}
																	<p class="caption text-muted-foreground">Amount not provided</p>
																{/if}
															</div>
															<div class="px-3 py-2">
																<dt class="eyebrow-mono">Validity</dt>
																<dd class="data-value text-ink">
																	{quoteValidity(quote)}
																</dd>
																{#if quote.validityDate && quote.validityDays}
																	<p class="caption text-muted-foreground">
																		{quote.validityDays} days from submission
																	</p>
																{:else if !quote.validityDate && !quote.validityDays}
																	<p class="caption text-muted-foreground">No validity set</p>
																{/if}
															</div>
															<div class="flex items-center justify-between gap-2 px-3 py-2">
																<dt class="eyebrow-mono">Version</dt>
																<dd class="data-value text-ink">
																	v{quote.version ?? 1}
																</dd>
															</div>
															<div class="flex items-center justify-between gap-2 px-3 py-2">
																<dt class="eyebrow-mono">Status</dt>
																<dd>
																	<Badge size="sm" variant={quoteStatusVariant(quote.status)}>
																		{formatStatus(quote.status)}
																	</Badge>
																</dd>
															</div>
															<div class="px-3 py-2">
																<dt class="eyebrow-mono">Description</dt>
																<dd class="body-sm text-ink mt-0.5 break-words whitespace-pre-line">
																	{quote.description?.trim() || 'No description provided.'}
																</dd>
															</div>
															<div class="px-3 py-2">
																<dt class="eyebrow-mono">Terms</dt>
																<dd class="mt-0.5">
																	{#if terms.length > 0}
																		<dl class="space-y-1.5">
																			{#each terms as term (term.key)}
																				<div>
																					<dt class="caption text-muted-foreground">
																						{term.label}
																					</dt>
																					<dd
																						class="body-sm text-ink break-words whitespace-pre-line"
																					>
																						{term.value}
																					</dd>
																				</div>
																			{/each}
																		</dl>
																	{:else}
																		<p class="body-sm text-muted-foreground">
																			No additional terms.
																		</p>
																	{/if}
																</dd>
															</div>
															<div class="px-3 py-2">
																<dt class="eyebrow-mono">Files</dt>
																<dd class="mt-0.5">
																	{#if quote.files?.length}
																		<ul class="space-y-1.5">
																			{#each quote.files as file, index (`${file.filePath}-${index}`)}
																				<li>
																					<a
																						href={safeUrl(file.filePath) ?? undefined}
																						target="_blank"
																						rel="external noopener noreferrer"
																						class="hover:bg-surface-subtle -mx-1 flex min-w-0 items-start gap-2 rounded-sm px-1 py-1"
																					>
																						<FileTextIcon
																							size={14}
																							class="text-muted-foreground mt-0.5 shrink-0"
																							aria-hidden="true"
																						/>
																						<span class="min-w-0 flex-1">
																							<span class="body-sm text-ink block break-words">
																								{file.fileName?.trim() || `File ${index + 1}`}
																							</span>
																							<span
																								class="caption text-muted-foreground block break-words"
																							>
																								{file.fileType?.trim() || 'Attachment'}
																								{file.size > 0
																									? ` · ${formatFileSize(file.size)}`
																									: ''}
																							</span>
																						</span>
																					</a>
																				</li>
																			{/each}
																		</ul>
																	{:else}
																		<p class="body-sm text-muted-foreground">No files attached.</p>
																	{/if}
																</dd>
															</div>
														</dl>

														<div class="border-hairline mt-auto border-t px-3 py-2.5">
															{#if reason}
																<Button
																	size="sm"
																	variant="outline"
																	class="btn-secondary w-full"
																	disabled
																>
																	Accept quote
																</Button>
																<p class="caption text-muted-foreground mt-1 break-words">
																	{reason}
																</p>
															{:else}
																<Button
																	size="sm"
																	class="w-full"
																	onclick={() => openAcceptDialog(quote)}
																>
																	<CheckCircleIcon aria-hidden="true" />
																	Accept quote
																</Button>
															{/if}
														</div>
													</div>
												{/each}
											</div>
										{/if}
									</DrawerBody>
									<DrawerFooter class="justify-end">
										<DrawerCloseTrigger>
											{#snippet asChild(props)}
												<Button {...props()} variant="outline" class="btn-secondary">Close</Button>
											{/snippet}
										</DrawerCloseTrigger>
									</DrawerFooter>
								</DrawerContent>
							</DrawerPositioner>
						</Drawer>


						<Dialog bind:open={acceptDialogOpen}>
							<DialogBackdrop />
							<DialogPositioner>
								<DialogContent size="md" scrollBehavior="inside">
									<DialogHeader>
										<DialogTitle class="display-sm">Accept this quote?</DialogTitle>
										<DialogCloseIcon />
										<DialogDescription class="body-sm">
											This chooses the provider for the request. Review the effect before
											confirming.
										</DialogDescription>
									</DialogHeader>
									<DialogBody class="space-y-4">
										<Alert status="warning">
											<AlertIndicator>
												<WarningCircleIcon aria-hidden="true" />
											</AlertIndicator>
											<AlertContent>
												<AlertTitle>This rejects all other quotes</AlertTitle>
												<AlertDescription>
													Accepting this quote rejects every other quote for {title}
													and marks the request as contracted.
												</AlertDescription>
											</AlertContent>
										</Alert>

										{#if acceptTarget}
											<dl class="grid gap-3 sm:grid-cols-2">
												<div class="sm:col-span-2">
													<dt class="eyebrow-mono">Request</dt>
													<dd class="body-sm-strong text-ink break-words">
														{title}
													</dd>
												</div>
												<div>
													<dt class="eyebrow-mono">Provider</dt>
													<dd class="body-sm-strong text-ink break-words">
														{quoteProvider(acceptTarget)}
													</dd>
												</div>
												<div>
													<dt class="eyebrow-mono">Amount</dt>
													<dd class="data-value-lg text-ink">
														{formatMoney(acceptTarget.amount, acceptTarget.currency)}
													</dd>
												</div>
												{#if acceptTarget.title?.trim()}
													<div class="sm:col-span-2">
														<dt class="eyebrow-mono">Quote</dt>
														<dd class="body-sm text-ink break-words">
															{acceptTarget.title.trim()}
														</dd>
													</div>
												{/if}
											</dl>
										{/if}

										{#if !acceptTarget}
											<Alert status="error">
												<AlertIndicator>
													<WarningCircleIcon aria-hidden="true" />
												</AlertIndicator>
												<AlertContent>
													<AlertTitle>This quote is no longer listed</AlertTitle>
													<AlertDescription>
														It may have been removed. Refresh the quote list and try again.
													</AlertDescription>
												</AlertContent>
											</Alert>
										{:else if acceptBlockedReason}
											<Alert status="warning">
												<AlertIndicator>
													<WarningCircleIcon aria-hidden="true" />
												</AlertIndicator>
												<AlertContent>
													<AlertTitle>This quote can no longer be accepted</AlertTitle>
													<AlertDescription>{acceptBlockedReason}</AlertDescription>
												</AlertContent>
											</Alert>
										{/if}

										{#if acceptError}
											<Alert status="error">
												<AlertIndicator>
													<WarningCircleIcon aria-hidden="true" />
												</AlertIndicator>
												<AlertContent>
													<AlertTitle>Could not accept this quote</AlertTitle>
													<AlertDescription>{acceptError}</AlertDescription>
												</AlertContent>
											</Alert>
										{/if}
									</DialogBody>
									<DialogFooter>
										<DialogCloseTrigger>
											{#snippet asChild(props)}
												<Button
													{...props()}
													variant="outline"
													class="btn-secondary"
													disabled={isAccepting}
												>
													Cancel
												</Button>
											{/snippet}
										</DialogCloseTrigger>
										<Button
											onclick={confirmAccept}
											disabled={isAccepting || !acceptTarget || Boolean(acceptBlockedReason)}
										>
											{#if isAccepting}
												Accepting…
											{:else}
												<CheckCircleIcon aria-hidden="true" />
												Accept quote
											{/if}
										</Button>
									</DialogFooter>
								</DialogContent>
							</DialogPositioner>
						</Dialog>
					{/if}
				{/if}

				{#if isProvider}
					<Drawer bind:open={quoteDrawerOpen} swipeDirection="end">
						<DrawerBackdrop />
						<DrawerPositioner>
							<DrawerContent size="xl">
								<DrawerHeader>
									<DrawerTitle class="display-sm">
										{revisionTarget ? 'Revise quote' : 'Submit quote'}
									</DrawerTitle>
									<DrawerCloseIcon />
									<DrawerDescription class="body-sm">
										{title} · {typeLabel.toLowerCase()} request. The customer sees this quote after you
										submit it.
									</DrawerDescription>
								</DrawerHeader>
								<DrawerBody class="space-y-4">
									{#if quoteSubmitError}
										<Alert status="error">
											<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
											<AlertContent>
												<AlertTitle>
													Could not {revisionTarget ? 'revise' : 'submit'} this quote
												</AlertTitle>
												<AlertDescription>{quoteSubmitError}</AlertDescription>
											</AlertContent>
										</Alert>
									{/if}

									{#if revisionTarget}
										<p class="caption text-muted-foreground">
											Revising version {revisionTarget.version ?? 1}. Your previous quote will be
											marked revised.
										</p>
									{/if}

									<Field invalid={Boolean(quoteFormErrors.title)}>
										<FieldLabel>
											Quote title
											<FieldRequiredIndicator />
										</FieldLabel>
										<Input
											bind:value={quoteForm.title}
											placeholder="e.g. Waterproofing for 2BHK bathrooms"
											aria-invalid={Boolean(quoteFormErrors.title)}
										/>
										{#if quoteFormErrors.title}
											<FieldErrorText>{quoteFormErrors.title}</FieldErrorText>
										{:else}
											<FieldHelperText>Lead with the scope; the amount comes later.</FieldHelperText
											>
										{/if}
									</Field>

									<Field>
										<FieldLabel>Description</FieldLabel>
										<Textarea
											bind:value={quoteForm.description}
											rows={4}
											placeholder="What is included, what is excluded, and what the customer should expect."
										/>
										<FieldHelperText>
											Optional. Include quantities, brands, or site assumptions.
										</FieldHelperText>
									</Field>

									<div class="grid gap-4 sm:grid-cols-2">
										<Field invalid={Boolean(quoteFormErrors.amount)}>
											<FieldLabel>Amount</FieldLabel>
											<InputGroup>
												<InputGroupAddon align="inline">
													<InputGroupText>{selectedCurrencySymbol}</InputGroupText>
												</InputGroupAddon>
												<InputGroupInput
													bind:value={quoteForm.amount}
													type="number"
													min="0"
													step="0.01"
													inputmode="decimal"
													placeholder="e.g. 145000"
													aria-invalid={Boolean(quoteFormErrors.amount)}
												/>
												<InputGroupAddon align="inline">
													<InputGroupText>{selectedCurrency}</InputGroupText>
												</InputGroupAddon>
											</InputGroup>
											{#if quoteFormErrors.amount}
												<FieldErrorText>{quoteFormErrors.amount}</FieldErrorText>
											{:else}
												<FieldHelperText>
													Optional. Leave blank if the attached files carry pricing.
												</FieldHelperText>
											{/if}
										</Field>

										<Field>
											<FieldLabel>Currency</FieldLabel>
											<Select
												class="w-full"
												collection={quoteCurrencies}
												bind:value={quoteCurrencyValue}
												aria-label="Quote currency"
											>
												<SelectField placeholder="Select currency" />
												<SelectDropdown>
													{#each quoteCurrencies.items as item (item.value)}
														<SelectOption {item}>{item.label}</SelectOption>
													{/each}
												</SelectDropdown>
											</Select>
											<FieldHelperText>INR is the default for this marketplace.</FieldHelperText>
										</Field>

										<Field invalid={Boolean(quoteFormErrors.validityDays)}>
											<FieldLabel>
												Validity (days)
												<FieldRequiredIndicator />
											</FieldLabel>
											<Input
												bind:value={quoteForm.validityDays}
												type="number"
												min="1"
												step="1"
												inputmode="numeric"
												aria-invalid={Boolean(quoteFormErrors.validityDays)}
											/>
											{#if quoteFormErrors.validityDays}
												<FieldErrorText>{quoteFormErrors.validityDays}</FieldErrorText>
											{:else}
												<FieldHelperText>
													The quote expires this many days after submission.
												</FieldHelperText>
											{/if}
										</Field>

										<div class="flex items-end pb-1">
											<p class="caption text-muted-foreground">
												Amounts are optional; the request stays open until the customer accepts a
												quote.
											</p>
										</div>
									</div>

									<div class="border-hairline bg-surface-subtle space-y-4 rounded-lg border p-4">
										<div>
											<h3 class="body-sm-strong text-ink">Additional terms</h3>
											<p class="caption text-muted-foreground">
												Optional. Stored with the quote and shown in the customer's comparison.
											</p>
										</div>

										<div class="grid gap-4 sm:grid-cols-2">
											<Field>
												<FieldLabel>Delivery time</FieldLabel>
												<Input bind:value={quoteForm.deliveryTime} placeholder="e.g. 2 weeks" />
											</Field>

											<Field>
												<FieldLabel>Payment terms</FieldLabel>
												<Input bind:value={quoteForm.paymentTerms} placeholder="e.g. 50% advance" />
											</Field>

											<Field class="sm:col-span-2">
												<FieldLabel>Warranty</FieldLabel>
												<Input
													bind:value={quoteForm.warranty}
													placeholder="e.g. 1 year on workmanship"
												/>
											</Field>

											<Field class="sm:col-span-2">
												<FieldLabel>Notes</FieldLabel>
												<Textarea
													bind:value={quoteForm.notes}
													rows={3}
													placeholder="Anything else the customer should know."
												/>
											</Field>
										</div>
									</div>

									<FileUpload
										accept={QUOTE_ACCEPT}
										maxFiles={MAX_QUOTE_FILES}
										maxFileSize={MAX_QUOTE_FILE_BYTES}
										bind:acceptedFiles={quoteFiles}
										onFileReject={handleQuoteFileReject}
										onFileAccept={() => {
											quoteFileError = '';
										}}
										disabled={isSubmittingQuote}
										class="w-full"
									>
										<FileUploadHiddenInput />
										<FileUploadLabel class="body-sm-strong">
											Attachments
											<span class="text-muted-foreground font-normal">(optional)</span>
										</FileUploadLabel>
										<FileUploadDropzone class="min-h-24 gap-1 p-4">
											<PaperclipIcon class="text-muted-foreground" size={20} aria-hidden="true" />
											<div>
												<p class="body-sm-strong text-ink">Add quote documents</p>
												<p class="caption text-muted-foreground">
													Up to {MAX_QUOTE_FILES} files · 25 MB each · PDF, Word, Excel, images, DWG
													or DXF
												</p>
											</div>
										</FileUploadDropzone>
										<FileUploadItemGroup>
											<FileUploadItems />
										</FileUploadItemGroup>
									</FileUpload>
									{#if quoteFileError}
										<p class="caption text-danger-ink" role="alert">{quoteFileError}</p>
									{:else if revisionTarget}
										<p class="caption text-muted-foreground">
											Leave empty to keep the files already attached. Adding files replaces the
											current set.
										</p>
									{/if}
								</DrawerBody>
								<DrawerFooter class="justify-end">
									<DrawerCloseTrigger>
										{#snippet asChild(props)}
											<Button
												{...props()}
												variant="outline"
												class="btn-secondary"
												disabled={isSubmittingQuote}
											>
												Cancel
											</Button>
										{/snippet}
									</DrawerCloseTrigger>
									<Button
										onclick={submitProviderQuote}
										loading={isSubmittingQuote}
										loadingText={revisionTarget ? 'Revising…' : 'Submitting…'}
										disabled={isSubmittingQuote}
									>
										{#if revisionTarget}
											<PencilSimpleIcon aria-hidden="true" />
											Revise quote
										{:else}
											<PaperPlaneTiltIcon aria-hidden="true" />
											Submit quote
										{/if}
									</Button>
								</DrawerFooter>
							</DrawerContent>
						</DrawerPositioner>
					</Drawer>
				{/if}
			</TabsContent>

			{#if isCustomer}
				<TabsContent value="interested" class="pt-4">
					{#if isCustomer && requestAcceptsQuoteAcceptance}
						<div
							class="border-hairline bg-surface mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3"
						>
							<div class="min-w-0">
								<p class="body-sm-strong text-ink">Invite providers directly</p>
								<p class="caption text-muted-foreground">
									Invited {requestType === 'material' ? 'suppliers' : 'experts'} can quote even before
									they express interest.
								</p>
							</div>
							<Button size="sm" variant="outline" class="btn-secondary shrink-0">
								{#snippet asChild(props)}
									<a
										{...props()}
										href={resolve(
											`/find-professionals?type=${
												requestType === 'material' ? 'supplier' : 'expert'
											}&request-id=${encodeURIComponent(id)}` as '/find-professionals'
										)}
									>
										<PaperPlaneTiltIcon aria-hidden="true" />
										Invite providers
									</a>
								{/snippet}
							</Button>
						</div>
					{/if}
					{#if isLoadingInterested}
						{@render peopleSkeleton()}
					{:else if interestedUsers.length === 0}
						<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
							<EmptyIcon class="text-muted-foreground bg-transparent p-0">
								<QuotesIcon size={24} aria-hidden="true" />
							</EmptyIcon>
							<EmptyContent>
								<EmptyTitle class="display-sm">No interest yet</EmptyTitle>
								<EmptyDescription class="body-sm">
									Experts and suppliers who express interest in this request will be listed here.
								</EmptyDescription>
							</EmptyContent>
						</Empty>
					{:else}
						<ul
							class="divide-hairline border-hairline bg-surface divide-y overflow-hidden rounded-lg border"
						>
							{#each interestedUsers as person (person.id)}
								{@const chatId = person.chatId}
								<li class="flex flex-wrap items-center gap-3 px-4 py-3">
									<Avatar size="sm">
										<AvatarFallback>{person.initials}</AvatarFallback>
									</Avatar>
									<div class="min-w-0 flex-1">
										<div class="flex flex-wrap items-center gap-2">
											<span class="body-sm-strong text-ink truncate">{person.name}</span>
											<Badge size="sm" variant="outline">{person.role}</Badge>
										</div>
										<p class="caption text-muted-foreground truncate">{person.detail}</p>
									</div>
									{#if chatId}
										<Button size="xs" variant="outline" class="btn-secondary shrink-0">
											{#snippet asChild(props)}
												<a
													{...props()}
													href={resolve(`/chat/${chatId}`)}
													aria-label={`Open chat with ${person.name}`}
												>
													<ChatsCircleIcon aria-hidden="true" />
													Open chat
												</a>
											{/snippet}
										</Button>
									{/if}
								</li>
							{/each}
						</ul>
						{#if hasUnresolvedProfiles && !isLoadingInterested}
							<p class="caption text-muted-foreground mt-2">
								Some provider profiles could not be loaded.
								<Button variant="link" size="xs" class="body-sm px-0" onclick={retryInterested}>
									Retry
								</Button>
							</p>
						{/if}
					{/if}
				</TabsContent>
			{/if}

			<TabsContent value="contract" class="pt-4">
				{#if isLoadingContract}
					<Skeleton class="h-48 w-full rounded-lg" />
				{:else if contractError}
					{@render retryAlert('Could not load contract details', contractError, retryContract)}
				{:else if contract}
					{@const contractId = contract.id}
					<Card size="sm">
						<CardBody class="space-y-4">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h2 class="display-sm">Contract</h2>
										<Badge variant={contractStatusVariant(contract.status)}>
											{formatStatus(contract.status)}
										</Badge>
									</div>
									<p class="data-value text-muted-foreground mt-1">{contract.id}</p>
								</div>
								<Button size="sm" variant="outline" class="btn-secondary">
									{#snippet asChild(props)}
										<a {...props()} href={resolve(`/contracts/${contractId}`)}>
											Open contract
											<ArrowRightIcon aria-hidden="true" />
										</a>
									{/snippet}
								</Button>
							</div>

							<dl class="grid gap-x-6 gap-y-3 sm:grid-cols-2">
								<div>
									<dt class="eyebrow-mono">Amount</dt>
									<dd class="data-value-lg text-ink">{formatMoney(contract.totalAmount)}</dd>
								</div>
								<div>
									<dt class="eyebrow-mono">Contract date</dt>
									<dd class="data-value text-ink">{formatDate(contract.contractDate)}</dd>
								</div>
								<div>
									<dt class="eyebrow-mono">Start date</dt>
									<dd class="data-value text-ink">{formatDate(contract.startDate)}</dd>
								</div>
								<div>
									<dt class="eyebrow-mono">Expected completion</dt>
									<dd class="data-value text-ink">
										{formatDate(contract.expectedCompletionDate)}
									</dd>
								</div>
							</dl>

							{#if contract.agreementSummary?.trim()}
								<p class="body-sm text-muted-foreground line-clamp-3 break-words">
									{contract.agreementSummary.trim()}
								</p>
							{/if}
						</CardBody>
					</Card>
				{:else}
					<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
						<EmptyIcon class="text-muted-foreground bg-transparent p-0">
							<PaperclipIcon size={24} aria-hidden="true" />
						</EmptyIcon>
						<EmptyContent>
							<EmptyTitle class="display-sm">No contract yet</EmptyTitle>
							<EmptyDescription class="body-sm">
								A contract appears here once a quote is accepted and the agreement is created.
							</EmptyDescription>
						</EmptyContent>
					</Empty>
				{/if}
			</TabsContent>

			<TabsContent value="activity" class="pt-4">
				{#if isLoadingQuotes || isLoadingContract}
					<div class="space-y-3" aria-busy="true">
						{#each [...Array(3).keys()] as row (row)}
							<div class="space-y-1">
								<Skeleton class="h-4 w-48 max-w-full" />
								<Skeleton class="h-3 w-64 max-w-full" />
							</div>
						{/each}
					</div>
				{:else if activityEvents.length === 0}
					<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
						<EmptyIcon class="text-muted-foreground bg-transparent p-0">
							<ClockIcon size={24} aria-hidden="true" />
						</EmptyIcon>
						<EmptyContent>
							<EmptyTitle class="display-sm">No activity yet</EmptyTitle>
							<EmptyDescription class="body-sm">
								Quote and contract events will appear here as this request progresses.
							</EmptyDescription>
						</EmptyContent>
					</Empty>
				{:else}
					{#if quotesError || contractError}
						<p class="caption text-muted-foreground mb-3">
							Some related events could not be loaded.
						</p>
					{/if}
					<ol class="border-hairline relative ml-1 border-l pl-4">
						{#each activityEvents as event (event.key)}
							<li class="relative pb-4 last:pb-0">
								<span
									class="border-surface bg-brand absolute top-1.5 -left-[1.3125rem] size-2 rounded-full border"
									aria-hidden="true"
								></span>
								<p class="body-sm-strong text-ink break-words">{event.title}</p>
								<p class="caption text-muted-foreground break-words">{event.detail}</p>
								<time class="data-value text-muted-foreground mt-0.5 block" datetime={event.at}>
									{formatDateTime(event.at)}
								</time>
							</li>
						{/each}
					</ol>
				{/if}
			</TabsContent>
		</Tabs>

		<Dialog bind:open={statusDialogOpen}>
			<DialogBackdrop />
			<DialogPositioner>
				<DialogContent size="sm">
					<DialogHeader>
						<DialogTitle class="display-sm"
							>{statusAction?.label ?? 'Update request'}</DialogTitle
						>
						<DialogCloseIcon />
						<DialogDescription class="body-sm">
							{statusAction?.description ?? 'Review this change before confirming.'}
						</DialogDescription>
					</DialogHeader>
					<DialogBody class="space-y-3">
						<Alert status={statusAction?.destructive ? 'warning' : 'info'}>
							<AlertIndicator>
								{#if statusAction?.destructive}
									<WarningCircleIcon aria-hidden="true" />
								{:else}
									<CheckCircleIcon aria-hidden="true" />
								{/if}
							</AlertIndicator>
							<AlertContent>
								<AlertTitle>{title}</AlertTitle>
								<AlertDescription>
									{statusAction?.destructive
										? 'This changes the request for everyone involved.'
										: `The request will move to ${formatStatus(statusAction?.value ?? '')}.`}
								</AlertDescription>
							</AlertContent>
						</Alert>
						{#if statusError}
							<Alert status="error">
								<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
								<AlertContent>
									<AlertTitle>Could not update this request</AlertTitle>
									<AlertDescription>{statusError}</AlertDescription>
								</AlertContent>
							</Alert>
						{/if}
					</DialogBody>
					<DialogFooter>
						<DialogCloseTrigger>
							{#snippet asChild(props)}
								<Button
									{...props()}
									variant="outline"
									class="btn-secondary"
									disabled={statusUpdating}
								>
									Cancel
								</Button>
							{/snippet}
						</DialogCloseTrigger>
						<Button
							variant={statusAction?.destructive ? 'outline' : 'default'}
							class={statusAction?.destructive ? 'text-danger-ink' : ''}
							onclick={confirmStatusAction}
							loading={statusUpdating}
							loadingText="Updating"
							disabled={!statusAction || statusUpdating}
						>
							{statusAction?.label ?? 'Confirm'}
						</Button>
					</DialogFooter>
				</DialogContent>
			</DialogPositioner>
		</Dialog>
	{:else}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Request unavailable</EmptyTitle>
				<EmptyDescription class="body-sm">
					The request could not be displayed. Retry or return to the request list.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm" onclick={retryRequest}>Retry</Button>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>Back to requests</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{/if}
</div>
