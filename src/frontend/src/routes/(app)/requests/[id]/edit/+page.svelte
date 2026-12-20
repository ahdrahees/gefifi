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
	import { Badge, type BadgeVariant } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		DatePicker,
		DatePickerCalendar,
		DatePickerContent,
		DatePickerField,
		DatePickerLabel,
		DatePickerPositioner,
		parseDate,
		type DateValue
	} from '@moduix/svelte-tailwind/date-picker';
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
		FileUploadDropzone,
		FileUploadHiddenInput,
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
	import { toast } from '@moduix/svelte-tailwind/toast';
	import {
		ArrowLeftIcon,
		CubeIcon,
		ImageSquareIcon,
		PaperclipIcon,
		PencilSimpleIcon,
		PlusIcon,
		SignInIcon,
		TrashIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import { setAgentContext } from '$lib/agent/agentUi.svelte';
	import type { AgentContext } from '$lib/agent/types';
	import apiClient, { ApiError, type WorkRequestResponse } from '$lib/api';
	import { formatFileSize, formatStatus } from '$lib/format';
	import { authState } from '$lib/states/auth.svelte';
	import { safeUrl } from '$lib/safeUrl';
	import type { Attachment, MaterialRequest, WorkRequest } from '$lib/types';

	type RequestType = 'work' | 'material';

	interface MaterialItem {
		id: string;
		itemName: string;
		quantity: string;
		notes: string;
	}

	interface WorkFormState {
		title: string;
		description: string;
		location: string;
		category: string;
		expectedCost: string;
		timeline: string;
		materialsSuggested: string;
		expirationDate: DateValue[];
	}

	interface MaterialFormState {
		title: string;
		description: string;
		deliveryLocation: string;
		deliveryDate: DateValue[];
		expirationDate: DateValue[];
		linkedWorkRequestId: string;
		items: MaterialItem[];
	}

	interface WorkErrors {
		title?: string;
		description?: string;
		location?: string;
		expectedCost?: string;
		expirationDate?: string;
	}

	interface MaterialErrors {
		title?: string;
		description?: string;
		deliveryLocation?: string;
		deliveryDate?: string;
		expirationDate?: string;
		items?: string;
	}

	interface MaterialItemErrors {
		itemName?: string;
		quantity?: string;
	}

	interface MaterialValidation {
		form: MaterialErrors;
		items: Record<string, MaterialItemErrors>;
	}

	interface SubmitFailure {
		status: number;
		message: string;
	}

	const WORK_CATEGORIES = [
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

	const MAX_ITEMS = 50;

	const STATUS_VARIANTS: Record<string, BadgeVariant> = {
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

	let itemSequence = 0;

	function createMaterialItem(
		seed: { itemName?: string; quantity?: string; notes?: string } = {}
	): MaterialItem {
		itemSequence += 1;
		return {
			id: `material-item-${itemSequence}`,
			itemName: seed.itemName ?? '',
			quantity: seed.quantity ?? '',
			notes: seed.notes ?? ''
		};
	}

	function blankWorkForm(): WorkFormState {
		return {
			title: '',
			description: '',
			location: '',
			category: 'General Construction',
			expectedCost: '',
			timeline: '',
			materialsSuggested: '',
			expirationDate: []
		};
	}

	function blankMaterialForm(): MaterialFormState {
		return {
			title: '',
			description: '',
			deliveryLocation: '',
			deliveryDate: [],
			expirationDate: [],
			linkedWorkRequestId: '',
			items: [createMaterialItem()]
		};
	}

	function textValue(value: unknown): string {
		if (typeof value === 'string') return value;
		if (typeof value === 'number' && Number.isFinite(value)) return String(value);
		return '';
	}

	function costValue(value: unknown): string {
		const text = textValue(value).replace(/[,\s]/g, '');
		if (!text) return '';
		const parsed = Number(text);
		return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '';
	}

	/** Parse a `YYYY-MM-DD` value from the API; ignore anything else. */
	function dateValues(value: unknown): DateValue[] {
		if (typeof value !== 'string') return [];
		const dateOnly = value.trim().slice(0, 10);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return [];
		try {
			return [parseDate(dateOnly)];
		} catch {
			return [];
		}
	}

	function draftDate(value: DateValue[]): string {
		const first = value[0];
		return first ? first.toString().slice(0, 10) : '';
	}

	function startOfToday(): number {
		const now = new Date();
		return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	}

	function isPastDate(value: string): boolean {
		if (!value) return false;
		const parsed = new Date(`${value}T00:00:00`);
		return !Number.isNaN(parsed.getTime()) && parsed.getTime() < startOfToday();
	}

	function parseCost(value: string): number | null {
		const normalized = value.replace(/[,\s]/g, '');
		if (!normalized) return null;
		const parsed = Number(normalized);
		return Number.isFinite(parsed) ? parsed : null;
	}

	/** "0 bags" or "-5 kg" is a typo; a leading non-numeric unit is fine. */
	function quantityIsZeroOrNegative(value: string): boolean {
		const match = value.trim().match(/^-?\d+(?:[.,]\d+)?/);
		if (!match) return false;
		return Number(match[0].replace(',', '.')) <= 0;
	}

	function validateWorkForm(form: WorkFormState): WorkErrors {
		const errors: WorkErrors = {};
		if (!form.title.trim()) errors.title = 'Add a short title.';
		if (!form.description.trim())
			errors.description = 'Describe the work so quotes stay comparable.';
		if (!form.location.trim()) errors.location = 'Add the site location.';

		const cost = form.expectedCost.trim();
		if (cost) {
			const parsed = parseCost(cost);
			if (parsed === null || parsed <= 0)
				errors.expectedCost = 'Enter a positive amount, or leave it blank.';
		}

		if (isPastDate(draftDate(form.expirationDate)))
			errors.expirationDate = 'Expiration must be today or later.';

		return errors;
	}

	function validateMaterialForm(form: MaterialFormState): MaterialValidation {
		const errors: MaterialErrors = {};
		if (!form.title.trim()) errors.title = 'Add a short title.';
		if (!form.description.trim())
			errors.description = 'Describe the materials and any quality requirements.';
		if (!form.deliveryLocation.trim()) errors.deliveryLocation = 'Add a delivery location.';

		if (isPastDate(draftDate(form.deliveryDate)))
			errors.deliveryDate = 'Delivery must be today or later.';
		if (isPastDate(draftDate(form.expirationDate)))
			errors.expirationDate = 'Expiration must be today or later.';

		const items: Record<string, MaterialItemErrors> = {};
		let hasCompleteItem = false;
		for (const item of form.items) {
			const row: MaterialItemErrors = {};
			if (!item.itemName.trim()) row.itemName = 'Add the item name.';

			const quantity = item.quantity.trim();
			if (!quantity) row.quantity = 'Add a quantity.';
			else if (quantityIsZeroOrNegative(quantity))
				row.quantity = 'Quantity must be greater than zero.';

			if (!row.itemName && !row.quantity) hasCompleteItem = true;
			if (row.itemName || row.quantity) items[item.id] = row;
		}
		if (!hasCompleteItem) errors.items = 'Add at least one item with a name and quantity.';

		return { form: errors, items };
	}

	function messageFor(cause: unknown, fallback: string): string {
		if (cause instanceof ApiError) {
			return cause.data?.message || cause.message || fallback;
		}
		if (cause instanceof Error && cause.message) return cause.message;
		return fallback;
	}

	const requestId = $derived(page.params.id ?? '');

	let request = $state<WorkRequest | MaterialRequest | null>(null);
	let requestType = $state<RequestType | null>(null);
	let isLoading = $state(true);
	let notFound = $state(false);
	let forbidden = $state(false);
	let signedOut = $state(false);
	let errorMessage = $state('');
	let submitting = $state(false);
	let submitError = $state<SubmitFailure | null>(null);
	let attempted = $state(false);

	let workForm = $state<WorkFormState>(blankWorkForm());
	let materialForm = $state<MaterialFormState>(blankMaterialForm());

	let linkableRequests = $state<WorkRequestResponse[]>([]);
	let linksLoaded = false;

	let loadedKey = '';
	let requestSequence = 0;

	onDestroy(() => {
		requestSequence += 1;
	});

	const workRequest = $derived(requestType === 'work' && request ? (request as WorkRequest) : null);
	const materialRequest = $derived(
		requestType === 'material' && request ? (request as MaterialRequest) : null
	);
	const existingImages = $derived(workRequest?.images ?? []);
	const existingAttachments = $derived(materialRequest?.attachments ?? []);

	const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';
	const ATTACHMENT_ACCEPT =
		'image/jpeg,image/png,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.dwg,.dxf';
	const MAX_PHOTOS = 5;
	const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
	const MAX_FILES = 10;
	const MAX_FILE_BYTES = 25 * 1024 * 1024;

	let newPhotos = $state<File[]>([]);
	let removedImages = $state<string[]>([]);
	let photoError = $state('');
	let newAttachments = $state<File[]>([]);
	let removedAttachments = $state<string[]>([]);
	let attachmentError = $state('');

	const keptImages = $derived(existingImages.filter((image) => !removedImages.includes(image)));
	const keptAttachments = $derived(
		existingAttachments.filter((file) => !removedAttachments.includes(file.filePath))
	);

	function handlePhotoReject(details: FileUploadFileRejectDetails): void {
		const errors = details.files.flatMap((rejection) => rejection.errors);
		if (errors.includes('TOO_MANY_FILES')) photoError = `Add at most ${MAX_PHOTOS} photos.`;
		else if (errors.includes('FILE_TOO_LARGE')) photoError = 'Each photo must be 10 MB or smaller.';
		else photoError = 'Some photos could not be added. Use JPEG, PNG, WebP, or GIF.';
	}

	function handleAttachmentReject(details: FileUploadFileRejectDetails): void {
		const errors = details.files.flatMap((rejection) => rejection.errors);
		if (errors.includes('TOO_MANY_FILES')) attachmentError = `Add at most ${MAX_FILES} files.`;
		else if (errors.includes('FILE_TOO_LARGE'))
			attachmentError = 'Each file must be 25 MB or smaller.';
		else attachmentError = 'Some files could not be added. Check the type and size.';
	}

	function toggleImage(image: string): void {
		removedImages = removedImages.includes(image)
			? removedImages.filter((value) => value !== image)
			: [...removedImages, image];
	}

	function toggleAttachment(filePath: string): void {
		removedAttachments = removedAttachments.includes(filePath)
			? removedAttachments.filter((value) => value !== filePath)
			: [...removedAttachments, filePath];
	}

	const isCustomer = $derived(authState.user?.userType === 'customer');
	const isOwner = $derived(
		!!request && !!authState.user && request.customerId === authState.user.id
	);
	const canEdit = $derived(!!request && isCustomer && isOwner && request.status === 'open');
	const typeLabel = $derived(requestType === 'work' ? 'Work' : 'Material');

	const detailHref = $derived.by(() => {
		const id = request?.id ?? requestId;
		if (!id || !requestType) return '/requests';
		return `/requests/${encodeURIComponent(id)}?type=${requestType}`;
	});

	const workErrors = $derived<WorkErrors>(
		attempted && requestType === 'work' ? validateWorkForm(workForm) : {}
	);
	const materialValidation = $derived(validateMaterialForm(materialForm));
	const materialErrors = $derived<MaterialErrors>(
		attempted && requestType === 'material' ? materialValidation.form : {}
	);
	const materialItemErrors = $derived<Record<string, MaterialItemErrors>>(
		attempted && requestType === 'material' ? materialValidation.items : {}
	);
	const hasWorkErrors = $derived(Object.keys(workErrors).length > 0);
	const hasMaterialErrors = $derived(
		Object.keys(materialErrors).length > 0 || Object.keys(materialItemErrors).length > 0
	);

	const workCategoryItems = $derived.by(() => {
		const items: Array<{ label: string; value: string }> = WORK_CATEGORIES.map((category) => ({
			label: category,
			value: category
		}));
		const current = workForm.category.trim();
		if (current && !items.some((item) => item.value === current)) {
			items.unshift({ label: current, value: current });
		}
		return items;
	});
	const workCategoryCollection = $derived(createListCollection({ items: workCategoryItems }));

	const linkedRequestCollection = $derived.by(() => {
		const items: Array<{ label: string; value: string }> = [
			{ label: 'No linked work request', value: 'none' }
		];
		for (const candidate of linkableRequests) {
			items.push({
				label: String(candidate.title ?? '').trim() || `Request ${candidate.id.slice(0, 8)}`,
				value: candidate.id
			});
		}
		const current = materialForm.linkedWorkRequestId.trim();
		if (current && !items.some((item) => item.value === current)) {
			items.splice(1, 0, { label: `Linked request ${current.slice(0, 8)}`, value: current });
		}
		return createListCollection({ items });
	});

	function signInHref(): string {
		const redirectTo = `${page.url.pathname}${page.url.search}`;
		return `/auth/login?redirectTo=${encodeURIComponent(redirectTo)}`;
	}

	function statusVariant(status: string): BadgeVariant {
		return STATUS_VARIANTS[status] ?? 'outline';
	}

	function hydrateForms(type: RequestType, data: WorkRequest | MaterialRequest): void {
		attempted = false;
		submitError = null;
		newPhotos = [];
		removedImages = [];
		photoError = '';
		newAttachments = [];
		removedAttachments = [];
		attachmentError = '';

		if (type === 'work') {
			const work = data as WorkRequest;
			workForm = {
				title: textValue(work.title),
				description: textValue(work.description),
				location: textValue(work.location),
				category: textValue(work.category) || 'General Construction',
				expectedCost: costValue(work.expectedCost),
				timeline: textValue(work.timeline),
				materialsSuggested: textValue(work.materialsSuggested),
				expirationDate: dateValues(work.expirationDate)
			};
			return;
		}

		const material = data as MaterialRequest;
		const items = Array.isArray(material.items) ? material.items : [];
		materialForm = {
			title: textValue(material.title),
			description: textValue(material.description),
			deliveryLocation: textValue(material.deliveryLocation),
			deliveryDate: dateValues(material.deliveryDate),
			expirationDate: dateValues(material.expirationDate),
			linkedWorkRequestId: textValue(material.linkedWorkRequestId),
			items:
				items.length > 0
					? items.map((item) =>
							createMaterialItem({
								itemName: textValue(item.itemName),
								quantity: textValue(item.quantity),
								notes: textValue(item.notes)
							})
						)
					: [createMaterialItem()]
		};
	}

	function requestEditAgentContext(
		requestId: string,
		type: RequestType,
		requestTitle?: string
	): AgentContext {
		return {
			surface: 'request',
			entityType: 'request',
			entityId: requestId,
			requestType: type,
			title: requestTitle?.trim() || 'Request'
		};
	}

	async function loadRequest(id: string): Promise<void> {
		const sequence = ++requestSequence;

		isLoading = true;
		notFound = false;
		forbidden = false;
		signedOut = false;
		errorMessage = '';
		submitError = null;
		attempted = false;
		request = null;
		requestType = null;

		try {
			const resolved = await apiClient.getRequestById(id);
			if (sequence !== requestSequence) return;

			const type: RequestType = resolved.type;
			const data = resolved.request as WorkRequest | MaterialRequest;

			requestType = type;
			request = data;
			hydrateForms(type, data);
			setAgentContext(requestEditAgentContext(id, type, data.title));
		} catch (cause) {
			if (sequence !== requestSequence) return;
			setAgentContext({ surface: 'request' });

			if (cause instanceof ApiError) {
				if (cause.status === 401) signedOut = true;
				else if (cause.status === 403) forbidden = true;
				else if (cause.status === 404) notFound = true;
				else errorMessage = messageFor(cause, 'Could not load this request.');
			} else {
				errorMessage = messageFor(cause, 'Could not load this request.');
			}
		} finally {
			if (sequence === requestSequence) isLoading = false;
		}
	}

	function retry(): void {
		if (!requestId) return;
		void loadRequest(requestId);
	}

	// The (app) shell mounts children once the session is restored. An effect
	// covers direct loads, refreshes, and id/user changes.
	$effect(() => {
		const id = requestId;
		const user = authState.user;
		const authLoading = authState.isLoading;

		if (authLoading || !id || !user) return;

		const key = `${user.id}:${id}`;
		if (key === loadedKey) return;
		loadedKey = key;
		void loadRequest(id);
	});

	async function loadLinkableWorkRequests(): Promise<void> {
		if (linksLoaded) return;
		const customerId = authState.user?.id;
		if (!customerId || authState.user?.userType !== 'customer') return;

		linksLoaded = true;
		try {
			const requests = await apiClient.getWorkRequestsByCustomerId(customerId);
			linkableRequests = requests.filter(
				(candidate) => candidate.status === 'open' || candidate.status === 'contracted'
			);
		} catch {
			// Linking is optional; the rest of the form still works.
			linksLoaded = false;
		}
	}

	function addMaterialItem(): void {
		if (materialForm.items.length >= MAX_ITEMS) return;
		materialForm.items = [...materialForm.items, createMaterialItem()];
	}

	function removeMaterialItem(id: string): void {
		if (materialForm.items.length <= 1) return;
		materialForm.items = materialForm.items.filter((item) => item.id !== id);
	}

	function handleSubmit(event: SubmitEvent): void {
		event.preventDefault();
		if (submitting || !canEdit) return;

		attempted = true;

		if (requestType === 'work') {
			if (Object.keys(validateWorkForm(workForm)).length > 0) return;
			void saveWorkRequest();
			return;
		}

		const validation = validateMaterialForm(materialForm);
		if (Object.keys(validation.form).length > 0 || Object.keys(validation.items).length > 0) {
			return;
		}
		void saveMaterialRequest();
	}

	function submitFailure(cause: unknown, fallback: string): void {
		if (cause instanceof ApiError) {
			if (cause.status === 401) {
				submitError = {
					status: 401,
					message: 'Your session expired. Sign in again to save these changes.'
				};
				return;
			}
			if (cause.status === 403) {
				submitError = {
					status: 403,
					message: 'You no longer have permission to edit this request.'
				};
				return;
			}
			if (cause.status === 404) {
				submitError = { status: 404, message: 'This request no longer exists.' };
				return;
			}
			submitError = { status: cause.status, message: messageFor(cause, fallback) };
			return;
		}

		submitError = { status: 0, message: messageFor(cause, fallback) };
	}

	async function uploadWorkPhotos(files: File[]): Promise<string[]> {
		const paths: string[] = [];
		for (const file of files) {
			const formData = new FormData();
			formData.append('file', file);
			const uploaded = await apiClient.uploadFile(formData);
			if (uploaded.filePath) paths.push(uploaded.filePath);
		}
		return paths;
	}

	async function saveWorkRequest(): Promise<void> {
		const current = request;
		if (!current || requestType !== 'work') return;

		submitting = true;
		submitError = null;

		try {
			const uploadedPhotos = newPhotos.length > 0 ? await uploadWorkPhotos(newPhotos) : [];
			const expectedCost = parseCost(workForm.expectedCost);
			const payload: Parameters<typeof apiClient.updateWorkRequest>[1] = {
				title: workForm.title.trim(),
				description: workForm.description.trim(),
				location: workForm.location.trim(),
				category: workForm.category.trim() || 'Other',
				timeline: workForm.timeline.trim(),
				materialsSuggested: workForm.materialsSuggested.trim(),
				expirationDate: draftDate(workForm.expirationDate),
				images: [...keptImages, ...uploadedPhotos]
			};
			if (expectedCost !== null) payload.expectedCost = expectedCost;

			await apiClient.updateWorkRequest(current.id, payload);

			toast.success('Work request updated', {
				description: 'Your changes are visible to experts on the request page.'
			});
			await goto(resolve(detailHref as '/requests'), { replaceState: true });
		} catch (cause) {
			submitFailure(cause, 'Could not save this work request.');
		} finally {
			submitting = false;
		}
	}

	async function saveMaterialRequest(): Promise<void> {
		const current = request;
		if (!current || requestType !== 'material') return;

		submitting = true;
		submitError = null;

		try {
			let uploadedAttachments: Attachment[] = [];
			if (newAttachments.length > 0) {
				const formData = new FormData();
				for (const file of newAttachments) formData.append('files', file);
				const uploaded = await apiClient.uploadEntityAttachments(
					'material-requests',
					current.id,
					formData
				);
				uploadedAttachments = uploaded.attachments ?? [];
			}

			const payload: Parameters<typeof apiClient.updateMaterialRequest>[1] = {
				title: materialForm.title.trim(),
				description: materialForm.description.trim(),
				deliveryLocation: materialForm.deliveryLocation.trim(),
				deliveryDate: draftDate(materialForm.deliveryDate),
				expirationDate: draftDate(materialForm.expirationDate),
				linkedWorkRequestId: materialForm.linkedWorkRequestId,
				attachments: [...keptAttachments, ...uploadedAttachments],
				items: materialForm.items.map((item) => {
					const entry: NonNullable<
						Parameters<typeof apiClient.updateMaterialRequest>[1]['items']
					>[number] = {
						itemName: item.itemName.trim(),
						quantity: item.quantity.trim()
					};
					if (item.notes.trim()) entry.notes = item.notes.trim();
					return entry;
				})
			};

			await apiClient.updateMaterialRequest(current.id, payload);

			toast.success('Material request updated', {
				description: 'Your changes are visible to suppliers on the request page.'
			});
			await goto(resolve(detailHref as '/requests'), { replaceState: true });
		} catch (cause) {
			submitFailure(cause, 'Could not save this material request.');
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>Edit request · Gefifi</title>
</svelte:head>

{#snippet datePanel()}
	<DatePickerPositioner>
		<DatePickerContent>
			<DatePickerCalendar />
		</DatePickerContent>
	</DatePickerPositioner>
{/snippet}

{#snippet loadingState()}
	<div class="space-y-5" aria-busy="true">
		<div class="space-y-3">
			<div class="flex gap-2">
				<Skeleton class="h-6 w-14" />
				<Skeleton class="h-6 w-20" />
			</div>
			<Skeleton class="h-8 w-2/3 max-w-md" />
			<Skeleton class="h-4 w-full max-w-xl" />
		</div>
		<Skeleton class="h-96 w-full rounded-lg" />
	</div>
{/snippet}

{#snippet signInEmpty(
	titleText: string,
	description: string,
	icon: 'sign-in' | 'request' = 'sign-in'
)}
	<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
		<EmptyIcon class="text-muted-foreground bg-transparent p-0">
			{#if icon === 'sign-in'}
				<SignInIcon size={28} aria-hidden="true" />
			{:else}
				<WarningCircleIcon size={28} aria-hidden="true" />
			{/if}
		</EmptyIcon>
		<EmptyContent>
			<EmptyTitle class="display-sm">{titleText}</EmptyTitle>
			<EmptyDescription class="body-sm">{description}</EmptyDescription>
		</EmptyContent>
		<EmptyActions>
			{#if icon === 'sign-in'}
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve(signInHref() as '/auth/login')}>Sign in</a>
					{/snippet}
				</Button>
			{:else}
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>Back to requests</a>
					{/snippet}
				</Button>
			{/if}
		</EmptyActions>
	</Empty>
{/snippet}

{#snippet permissionEmpty(titleText: string, description: string)}
	<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
		<EmptyIcon class="text-muted-foreground bg-transparent p-0">
			<PencilSimpleIcon size={28} aria-hidden="true" />
		</EmptyIcon>
		<EmptyContent>
			<EmptyTitle class="display-sm">{titleText}</EmptyTitle>
			<EmptyDescription class="body-sm">{description}</EmptyDescription>
		</EmptyContent>
		<EmptyActions>
			<Button size="sm">
				{#snippet asChild(props)}
					<a {...props()} href={resolve(detailHref as '/requests')}>Open request</a>
				{/snippet}
			</Button>
			<Button size="sm" variant="outline" class="btn-secondary">
				{#snippet asChild(props)}
					<a {...props()} href={resolve('/requests')}>All requests</a>
				{/snippet}
			</Button>
		</EmptyActions>
	</Empty>
{/snippet}

{#snippet validationSummary()}
	<div class="border-hairline border-b p-4">
		<Alert status="error">
			<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Check the highlighted fields</AlertTitle>
				<AlertDescription class="caption">Nothing has been saved yet.</AlertDescription>
			</AlertContent>
		</Alert>
	</div>
{/snippet}

{#snippet submitAlert(failure: SubmitFailure)}
	<div class="border-hairline border-b p-4">
		<Alert status="error">
			<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Couldn't save these changes</AlertTitle>
				<AlertDescription class="caption">{failure.message}</AlertDescription>
			</AlertContent>
			<AlertActions>
				{#if failure.status === 401}
					<Button size="sm" variant="outline" class="btn-secondary">
						{#snippet asChild(props)}
							<a {...props()} href={resolve(signInHref() as '/auth/login')}>Sign in</a>
						{/snippet}
					</Button>
				{:else}
					<Button size="sm" variant="outline" class="btn-secondary">
						{#snippet asChild(props)}
							<a {...props()} href={resolve(detailHref as '/requests')}>Open request</a>
						{/snippet}
					</Button>
				{/if}
			</AlertActions>
		</Alert>
	</div>
{/snippet}

{#snippet attachmentsPanel()}
	<div class="border-hairline border-t p-4">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="min-w-0">
				<p class="body-sm-strong text-ink inline-flex items-center gap-2">
					<PaperclipIcon size={16} class="text-muted-foreground" aria-hidden="true" />
					Attachments
				</p>
				<p class="caption text-muted-foreground mt-1">
					Remove files you no longer need, or attach new documents. Changes apply when you save.
				</p>
			</div>
		</div>

		{#if existingAttachments.length > 0}
			<ul class="divide-hairline border-hairline mt-3 divide-y overflow-hidden rounded-lg border">
				{#each existingAttachments as file, index (`${file.filePath}-${index}`)}
					{@const removed = removedAttachments.includes(file.filePath)}
					<li class="flex items-center gap-3 px-3 py-2">
						<PaperclipIcon size={16} class="text-muted-foreground shrink-0" aria-hidden="true" />
						<div class="min-w-0 flex-1">
							<p class="body-sm text-ink truncate" class:line-through={removed}>
								{file.fileName || `Attachment ${index + 1}`}
							</p>
							<p class="caption text-muted-foreground">
								{[file.fileType?.trim(), file.size > 0 ? formatFileSize(file.size) : '']
									.filter(Boolean)
									.join(' · ') || 'Attachment'}
							</p>
						</div>
						<Button
							type="button"
							size="xs"
							variant="ghost"
							class={removed ? 'btn-secondary' : 'text-danger-ink'}
							onclick={() => toggleAttachment(file.filePath)}
							disabled={submitting}
						>
							{removed ? 'Restore' : 'Remove'}
						</Button>
					</li>
				{/each}
			</ul>
		{/if}

		<FileUpload
			accept={ATTACHMENT_ACCEPT}
			maxFiles={MAX_FILES}
			maxFileSize={MAX_FILE_BYTES}
			bind:acceptedFiles={newAttachments}
			onFileReject={handleAttachmentReject}
			onFileAccept={() => {
				attachmentError = '';
			}}
			disabled={submitting}
			class="mt-3 w-full"
		>
			<FileUploadHiddenInput />
			<FileUploadLabel class="body-sm-strong">Add files</FileUploadLabel>
			<FileUploadDropzone class="min-h-24 gap-1 p-4">
				<PlusIcon class="text-muted-foreground" size={20} aria-hidden="true" />
				<span class="body-sm text-ink">Drop files here or click to attach</span>
				<span class="caption text-muted-foreground"
					>PDF, Word, Excel, image, DWG or DXF · 25 MB each</span
				>
			</FileUploadDropzone>
			{#if newAttachments.length > 0}
				<FileUploadItemGroup>
					<FileUploadItems />
				</FileUploadItemGroup>
			{/if}
		</FileUpload>
		{#if attachmentError}
			<p class="caption text-danger-ink mt-2" role="alert">{attachmentError}</p>
		{/if}
	</div>
{/snippet}

<div class="mx-auto flex w-full max-w-3xl flex-col gap-5">
	<Button variant="ghost" size="sm" class="-ml-2 w-fit">
		{#snippet asChild(props)}
			<a {...props()} href={resolve(detailHref as '/requests')}>
				<ArrowLeftIcon aria-hidden="true" />
				{request ? 'Request' : 'Requests'}
			</a>
		{/snippet}
	</Button>

	{#if authState.isLoading}
		{@render loadingState()}
	{:else if !authState.user}
		{@render signInEmpty(
			'Sign in to edit this request',
			'Only the customer who posted a request can edit its details.'
		)}
	{:else if !requestId}
		{@render signInEmpty(
			'Request not found',
			'This link is missing a request id. Open the request from Requests instead.',
			'request'
		)}
	{:else if signedOut}
		{@render signInEmpty(
			'Sign in to edit this request',
			'Your session expired while loading the request. Sign in again to continue.'
		)}
	{:else if isLoading}
		{@render loadingState()}
	{:else if notFound}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Request not found</EmptyTitle>
				<EmptyDescription class="body-sm">
					No request matches this link. It may have been removed, or the link may be wrong.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>Back to requests</a>
					{/snippet}
				</Button>
				<Button size="sm" variant="outline" class="btn-secondary" onclick={retry}>Retry</Button>
			</EmptyActions>
		</Empty>
	{:else if forbidden}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<WarningCircleIcon size={28} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">You can’t open this request</EmptyTitle>
				<EmptyDescription class="body-sm">
					You do not have access to this request. Sign in with the customer account that posted it,
					or go back to Requests.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>Back to requests</a>
					{/snippet}
				</Button>
				<Button size="sm" variant="outline" class="btn-secondary" onclick={retry}>Retry</Button>
			</EmptyActions>
		</Empty>
	{:else if errorMessage}
		<Alert status="error">
			<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
			<AlertContent>
				<AlertTitle class="body-sm-strong">Could not load this request</AlertTitle>
				<AlertDescription class="caption">{errorMessage}</AlertDescription>
			</AlertContent>
			<AlertActions>
				<Button size="sm" onclick={retry}>Retry</Button>
				<Button size="sm" variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>Requests</a>
					{/snippet}
				</Button>
			</AlertActions>
		</Alert>
	{:else if request && requestType}
		<header class="space-y-2">
			<div class="flex flex-wrap items-center gap-2">
				<Badge variant={requestType === 'work' ? 'outline' : 'secondary'}>
					{#if requestType === 'work'}
						<WrenchIcon aria-hidden="true" />
					{:else}
						<CubeIcon aria-hidden="true" />
					{/if}
					{typeLabel}
				</Badge>
				<Badge variant={statusVariant(request.status)}>{formatStatus(request.status)}</Badge>
			</div>
			<h1 class="display-md text-ink">Edit {typeLabel.toLowerCase()} request.</h1>
			<p class="body-sm text-muted-foreground">
				Update the details while the request is open. Changes are visible to experts and suppliers
				as soon as you save.
			</p>
			<p class="data-value text-muted-foreground">{request.id}</p>
		</header>

		{#if !isCustomer}
			{@render permissionEmpty(
				'Only customers can edit requests',
				'You’re signed in as an expert or supplier. Use the request page to review the details and quote instead.'
			)}
		{:else if !isOwner}
			{@render permissionEmpty(
				'Only the request owner can edit this request',
				'This request was posted by another customer. You can review it from the request page.'
			)}
		{:else if request.status !== 'open'}
			<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-12">
				<EmptyIcon class="text-muted-foreground bg-transparent p-0">
					<PencilSimpleIcon size={28} aria-hidden="true" />
				</EmptyIcon>
				<EmptyContent>
					<EmptyTitle class="display-sm">Editing is closed for this request</EmptyTitle>
					<EmptyDescription class="body-sm">
						This request is {formatStatus(request.status).toLowerCase()}. Details can only be edited
						while it is open.
					</EmptyDescription>
				</EmptyContent>
				<EmptyActions>
					<Button size="sm">
						{#snippet asChild(props)}
							<a {...props()} href={resolve(detailHref as '/requests')}>Open request</a>
						{/snippet}
					</Button>
					<Button size="sm" variant="outline" class="btn-secondary">
						{#snippet asChild(props)}
							<a {...props()} href={resolve('/requests')}>All requests</a>
						{/snippet}
					</Button>
				</EmptyActions>
			</Empty>
		{:else if requestType === 'work'}
			<form class="border-hairline bg-surface rounded-lg border" onsubmit={handleSubmit} novalidate>
				{#if attempted && hasWorkErrors}
					{@render validationSummary()}
				{/if}
				{#if submitError}
					{@render submitAlert(submitError)}
				{/if}

				<div class="grid gap-4 p-4 sm:grid-cols-2">
					<Field class="sm:col-span-2" invalid={!!workErrors.title}>
						<FieldLabel>
							Request title
							<FieldRequiredIndicator />
						</FieldLabel>
						<Input
							id="edit-work-title"
							bind:value={workForm.title}
							placeholder="e.g. Bathroom waterproofing — 2BHK"
							aria-invalid={!!workErrors.title}
						/>
						{#if workErrors.title}
							<FieldErrorText>{workErrors.title}</FieldErrorText>
						{:else}
							<FieldHelperText>Keep it specific; experts scan titles first.</FieldHelperText>
						{/if}
					</Field>

					<Field class="sm:col-span-2" invalid={!!workErrors.description}>
						<FieldLabel>
							Scope and description
							<FieldRequiredIndicator />
						</FieldLabel>
						<Textarea
							id="edit-work-description"
							bind:value={workForm.description}
							rows={5}
							placeholder="Describe the work, the site access, and any constraints."
							aria-invalid={!!workErrors.description}
						/>
						{#if workErrors.description}
							<FieldErrorText>{workErrors.description}</FieldErrorText>
						{:else}
							<FieldHelperText>
								Measurements and the desired outcome help quotes compare.
							</FieldHelperText>
						{/if}
					</Field>

					<Field>
						<FieldLabel>Category</FieldLabel>
						<Select
							class="w-full"
							collection={workCategoryCollection}
							value={[workForm.category]}
							onValueChange={(details) => {
								const next = details.value[0];
								if (next) workForm.category = next;
							}}
						>
							<SelectField
								placeholder="Select a category"
								triggerProps={{ 'aria-label': 'Work category' }}
							/>
							<SelectDropdown>
								{#each workCategoryCollection.items as item (item.value)}
									<SelectOption {item}>{item.label}</SelectOption>
								{/each}
							</SelectDropdown>
						</Select>
					</Field>

					<Field invalid={!!workErrors.location}>
						<FieldLabel>
							Site location
							<FieldRequiredIndicator />
						</FieldLabel>
						<Input
							id="edit-work-location"
							bind:value={workForm.location}
							placeholder="Area, city"
							aria-invalid={!!workErrors.location}
						/>
						{#if workErrors.location}
							<FieldErrorText>{workErrors.location}</FieldErrorText>
						{/if}
					</Field>

					<Field invalid={!!workErrors.expectedCost}>
						<FieldLabel>
							Budget
							<span class="text-muted-foreground font-normal">(optional)</span>
						</FieldLabel>
						<InputGroup>
							<InputGroupAddon align="inline">
								<InputGroupText>₹</InputGroupText>
							</InputGroupAddon>
							<InputGroupInput
								bind:value={workForm.expectedCost}
								inputmode="numeric"
								placeholder="1,45,000"
								aria-label="Expected budget in rupees"
								aria-invalid={!!workErrors.expectedCost}
							/>
							<InputGroupAddon align="inline">
								<InputGroupText>INR</InputGroupText>
							</InputGroupAddon>
						</InputGroup>
						{#if workErrors.expectedCost}
							<FieldErrorText>{workErrors.expectedCost}</FieldErrorText>
						{:else}
							<FieldHelperText>Blank keeps the current budget.</FieldHelperText>
						{/if}
					</Field>

					<Field>
						<FieldLabel>
							Timeline
							<span class="text-muted-foreground font-normal">(optional)</span>
						</FieldLabel>
						<Input
							id="edit-work-timeline"
							bind:value={workForm.timeline}
							placeholder="e.g. 2 weeks, within 1 month"
						/>
					</Field>

					<Field invalid={!!workErrors.expirationDate}>
						<DatePicker
							class="w-full"
							positioning={{ placement: 'bottom-end', gutter: 6 }}
							bind:value={workForm.expirationDate}
							name="edit-work-expiration-date"
						>
							<DatePickerLabel>
								Expiration date
								<span class="text-muted-foreground font-normal">(optional)</span>
							</DatePickerLabel>
							<DatePickerField
								placeholder="No expiry"
								clearLabel="Clear expiration date"
								triggerLabel="Open calendar"
							/>
							{@render datePanel()}
						</DatePicker>
						{#if workErrors.expirationDate}
							<FieldErrorText>{workErrors.expirationDate}</FieldErrorText>
						{:else}
							<FieldHelperText
								>The request stops receiving interest after this date.</FieldHelperText
							>
						{/if}
					</Field>

					<Field class="sm:col-span-2">
						<FieldLabel>
							Preferred materials
							<span class="text-muted-foreground font-normal">(optional)</span>
						</FieldLabel>
						<Textarea
							id="edit-work-materials"
							bind:value={workForm.materialsSuggested}
							rows={3}
							placeholder="e.g. Specific brands, tile sizes, eco-friendly options"
						/>
					</Field>
				</div>

				<div class="border-hairline border-t p-4">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="min-w-0">
							<p class="body-sm-strong text-ink inline-flex items-center gap-2">
								<ImageSquareIcon size={16} class="text-muted-foreground" aria-hidden="true" />
								Site photos
							</p>
							<p class="caption text-muted-foreground mt-1">
								Remove photos or add new ones. Changes apply when you save.
							</p>
						</div>
					</div>

					{#if existingImages.length > 0}
						<ul class="mt-3 grid gap-2 sm:grid-cols-2">
							{#each existingImages as image, index (`${image}-${index}`)}
								{@const removed = removedImages.includes(image)}
								<li>
									<div
										class="border-hairline bg-surface-subtle flex items-center gap-2 rounded-lg border px-3 py-2"
									>
										<ImageSquareIcon
											size={16}
											class="text-muted-foreground shrink-0"
											aria-hidden="true"
										/>
										<a
											href={safeUrl(image) ?? undefined}
											target="_blank"
											rel="external noopener noreferrer"
											class="body-sm text-ink min-w-0 flex-1 truncate hover:underline"
											class:line-through={removed}
										>
											Photo {index + 1}
										</a>
										<Button
											type="button"
											size="xs"
											variant="ghost"
											class={removed ? 'btn-secondary' : 'text-danger-ink'}
											onclick={() => toggleImage(image)}
											disabled={submitting}
										>
											{removed ? 'Restore' : 'Remove'}
										</Button>
									</div>
								</li>
							{/each}
						</ul>
					{/if}

					<FileUpload
						accept={PHOTO_ACCEPT}
						maxFiles={MAX_PHOTOS}
						maxFileSize={MAX_PHOTO_BYTES}
						bind:acceptedFiles={newPhotos}
						onFileReject={handlePhotoReject}
						onFileAccept={() => {
							photoError = '';
						}}
						disabled={submitting}
						class="mt-3 w-full"
					>
						<FileUploadHiddenInput />
						<FileUploadLabel class="body-sm-strong">Add photos</FileUploadLabel>
						<FileUploadDropzone class="min-h-24 gap-1 p-4">
							<PlusIcon class="text-muted-foreground" size={20} aria-hidden="true" />
							<span class="body-sm text-ink">Drop photos here or click to attach</span>
							<span class="caption text-muted-foreground">JPEG, PNG, WebP or GIF · 10 MB each</span>
						</FileUploadDropzone>
						{#if newPhotos.length > 0}
							<FileUploadItemGroup>
								<FileUploadItems />
							</FileUploadItemGroup>
						{/if}
					</FileUpload>
					{#if photoError}
						<p class="caption text-danger-ink mt-2" role="alert">{photoError}</p>
					{/if}
				</div>

				<div class="border-hairline flex flex-wrap items-center justify-between gap-3 border-t p-4">
					<p class="caption text-muted-foreground">Nothing changes until you save.</p>
					<div class="flex items-center gap-2">
						<Button variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a {...props()} href={resolve(detailHref as '/requests')}>Cancel</a>
							{/snippet}
						</Button>
						<Button type="submit" loading={submitting} loadingText="Saving…" disabled={submitting}>
							Save changes
						</Button>
					</div>
				</div>
			</form>
		{:else}
			<form class="border-hairline bg-surface rounded-lg border" onsubmit={handleSubmit} novalidate>
				{#if attempted && hasMaterialErrors}
					{@render validationSummary()}
				{/if}
				{#if submitError}
					{@render submitAlert(submitError)}
				{/if}

				<div class="grid gap-4 p-4 sm:grid-cols-2">
					<Field class="sm:col-span-2" invalid={!!materialErrors.title}>
						<FieldLabel>
							Request title
							<FieldRequiredIndicator />
						</FieldLabel>
						<Input
							id="edit-material-title"
							bind:value={materialForm.title}
							placeholder="e.g. Cement and steel for the first slab"
							aria-invalid={!!materialErrors.title}
						/>
						{#if materialErrors.title}
							<FieldErrorText>{materialErrors.title}</FieldErrorText>
						{:else}
							<FieldHelperText>Keep it specific; suppliers scan titles first.</FieldHelperText>
						{/if}
					</Field>

					<Field class="sm:col-span-2" invalid={!!materialErrors.description}>
						<FieldLabel>
							Scope and description
							<FieldRequiredIndicator />
						</FieldLabel>
						<Textarea
							id="edit-material-description"
							bind:value={materialForm.description}
							rows={4}
							placeholder="Describe what you need, quality requirements, and delivery expectations."
							aria-invalid={!!materialErrors.description}
						/>
						{#if materialErrors.description}
							<FieldErrorText>{materialErrors.description}</FieldErrorText>
						{:else}
							<FieldHelperText>Brand, grade, and site constraints belong here.</FieldHelperText>
						{/if}
					</Field>

					<Field invalid={!!materialErrors.deliveryLocation}>
						<FieldLabel>
							Delivery location
							<FieldRequiredIndicator />
						</FieldLabel>
						<Input
							id="edit-material-delivery-location"
							bind:value={materialForm.deliveryLocation}
							placeholder="Full address for delivery"
							aria-invalid={!!materialErrors.deliveryLocation}
						/>
						{#if materialErrors.deliveryLocation}
							<FieldErrorText>{materialErrors.deliveryLocation}</FieldErrorText>
						{/if}
					</Field>

					<Field>
						<FieldLabel>
							Linked work request
							<span class="text-muted-foreground font-normal">(optional)</span>
						</FieldLabel>
						<Select
							class="w-full"
							collection={linkedRequestCollection}
							value={[materialForm.linkedWorkRequestId || 'none']}
							onValueChange={(details) => {
								const next = details.value[0] ?? 'none';
								materialForm.linkedWorkRequestId = next === 'none' ? '' : next;
							}}
							onOpenChange={(details) => {
								if (details.open) void loadLinkableWorkRequests();
							}}
						>
							<SelectField
								placeholder="No linked work request"
								triggerProps={{ 'aria-label': 'Linked work request' }}
							/>
							<SelectDropdown>
								{#each linkedRequestCollection.items as item (item.value)}
									<SelectOption {item}>{item.label}</SelectOption>
								{/each}
							</SelectDropdown>
						</Select>
						<FieldHelperText>Optional. Links this material list to a work request.</FieldHelperText>
					</Field>

					<Field invalid={!!materialErrors.deliveryDate}>
						<DatePicker
							class="w-full"
							positioning={{ placement: 'bottom-end', gutter: 6 }}
							bind:value={materialForm.deliveryDate}
							name="edit-material-delivery-date"
						>
							<DatePickerLabel>
								Preferred delivery
								<span class="text-muted-foreground font-normal">(optional)</span>
							</DatePickerLabel>
							<DatePickerField
								placeholder="No preference"
								clearLabel="Clear delivery date"
								triggerLabel="Open calendar"
							/>
							{@render datePanel()}
						</DatePicker>
						{#if materialErrors.deliveryDate}
							<FieldErrorText>{materialErrors.deliveryDate}</FieldErrorText>
						{/if}
					</Field>

					<Field invalid={!!materialErrors.expirationDate}>
						<DatePicker
							class="w-full"
							positioning={{ placement: 'bottom-end', gutter: 6 }}
							bind:value={materialForm.expirationDate}
							name="edit-material-expiration-date"
						>
							<DatePickerLabel>
								Expiration date
								<span class="text-muted-foreground font-normal">(optional)</span>
							</DatePickerLabel>
							<DatePickerField
								placeholder="No expiry"
								clearLabel="Clear expiration date"
								triggerLabel="Open calendar"
							/>
							{@render datePanel()}
						</DatePicker>
						{#if materialErrors.expirationDate}
							<FieldErrorText>{materialErrors.expirationDate}</FieldErrorText>
						{:else}
							<FieldHelperText
								>The request stops receiving interest after this date.</FieldHelperText
							>
						{/if}
					</Field>
				</div>

				<div class="border-hairline border-t p-4">
					<div class="flex flex-wrap items-start justify-between gap-2">
						<div>
							<h2 class="display-sm text-ink">Material items</h2>
							<p class="caption text-muted-foreground mt-1">
								Each item needs a name and quantity. Suppliers quote per line.
							</p>
						</div>
						<Button
							type="button"
							variant="outline"
							class="btn-secondary"
							size="sm"
							onclick={addMaterialItem}
							disabled={submitting || materialForm.items.length >= MAX_ITEMS}
						>
							<PlusIcon aria-hidden="true" />
							Add item
						</Button>
					</div>

					<div
						class="mt-3 hidden gap-2 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_2.5rem]"
					>
						<p class="eyebrow-mono">Item</p>
						<p class="eyebrow-mono">Quantity</p>
						<p class="eyebrow-mono">Notes (optional)</p>
						<span class="sr-only">Remove</span>
					</div>

					<div class="mt-2 flex flex-col gap-3">
						{#each materialForm.items as item, index (item.id)}
							<div
								class="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_2.5rem] sm:items-start"
							>
								<Field invalid={!!materialItemErrors[item.id]?.itemName}>
									<Input
										bind:value={item.itemName}
										placeholder="e.g. OPC 53 cement"
										aria-label={`Item ${index + 1} name`}
										aria-invalid={!!materialItemErrors[item.id]?.itemName}
									/>
									{#if materialItemErrors[item.id]?.itemName}
										<FieldErrorText>{materialItemErrors[item.id]?.itemName}</FieldErrorText>
									{/if}
								</Field>

								<Field invalid={!!materialItemErrors[item.id]?.quantity}>
									<Input
										bind:value={item.quantity}
										placeholder="e.g. 50 bags"
										aria-label={`Item ${index + 1} quantity`}
										aria-invalid={!!materialItemErrors[item.id]?.quantity}
									/>
									{#if materialItemErrors[item.id]?.quantity}
										<FieldErrorText>{materialItemErrors[item.id]?.quantity}</FieldErrorText>
									{/if}
								</Field>

								<Field>
									<Input
										bind:value={item.notes}
										placeholder="Grade, brand, unit"
										aria-label={`Item ${index + 1} notes`}
									/>
								</Field>

								<Button
									type="button"
									variant="ghost"
									size="icon-md"
									class="text-muted-foreground hover:text-danger-ink justify-self-start sm:justify-self-end"
									onclick={() => removeMaterialItem(item.id)}
									disabled={submitting || materialForm.items.length <= 1}
									aria-label={`Remove item ${index + 1}`}
								>
									<TrashIcon aria-hidden="true" />
								</Button>
							</div>
						{/each}
					</div>

					{#if materialErrors.items}
						<p class="caption text-danger-ink mt-2" role="alert">{materialErrors.items}</p>
					{:else if materialForm.items.length >= MAX_ITEMS}
						<p class="caption text-muted-foreground mt-2">
							{MAX_ITEMS} items is the limit for one request.
						</p>
					{/if}
				</div>

				{@render attachmentsPanel()}

				<div class="border-hairline flex flex-wrap items-center justify-between gap-3 border-t p-4">
					<p class="caption text-muted-foreground">Nothing changes until you save.</p>
					<div class="flex items-center gap-2">
						<Button variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a {...props()} href={resolve(detailHref as '/requests')}>Cancel</a>
							{/snippet}
						</Button>
						<Button type="submit" loading={submitting} loadingText="Saving…" disabled={submitting}>
							Save changes
						</Button>
					</div>
				</div>
			</form>
		{/if}
	{/if}
</div>
