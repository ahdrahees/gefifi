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
		SegmentGroup,
		SegmentGroupIndicator,
		SegmentGroupItem,
		SegmentGroupItemHiddenInput,
		SegmentGroupItemText
	} from '@moduix/svelte-tailwind/segment-group';
	import {
		Select,
		SelectDropdown,
		SelectField,
		SelectOption,
		createListCollection
	} from '@moduix/svelte-tailwind/select';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import {
		ArrowLeftIcon,
		CheckCircleIcon,
		CubeIcon,
		ImageSquareIcon,
		PlusIcon,
		SparkleIcon,
		TrashIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import apiClient, { ApiError } from '$lib/api';
	import type { MaterialRequestData, WorkRequestResponse } from '$lib/api';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import { takeRequestDraft, type RequestDraftAction } from '$lib/requests/draftHandoff';
	import { authState } from '$lib/states/auth.svelte';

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
		category: string;
		location: string;
		expectedCost: string;
		timeline: string;
		materialsSuggested: string;
		expirationDate: DateValue[];
		images: File[];
	}

	interface MaterialFormState {
		title: string;
		description: string;
		deliveryLocation: string;
		deliveryDate: DateValue[];
		expirationDate: DateValue[];
		linkedWorkRequestId: string;
		items: MaterialItem[];
		attachments: File[];
	}

	interface WorkErrors {
		title?: string;
		description?: string;
		location?: string;
		expectedCost?: string;
		expirationDate?: string;
		images?: string;
	}

	interface MaterialErrors {
		title?: string;
		description?: string;
		deliveryLocation?: string;
		deliveryDate?: string;
		expirationDate?: string;
		items?: string;
		attachments?: string;
	}

	interface MaterialItemErrors {
		itemName?: string;
		quantity?: string;
	}

	interface MaterialValidation {
		form: MaterialErrors;
		items: Record<string, MaterialItemErrors>;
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

	const MAX_WORK_IMAGES = 3;
	const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
	const IMAGE_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';

	const MAX_MATERIAL_FILES = 10;
	const MAX_MATERIAL_FILE_BYTES = 25 * 1024 * 1024;
	const MATERIAL_ACCEPT = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.dwg,.dxf';

	const MAX_ITEMS = 50;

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
			category: 'General Construction',
			location: '',
			expectedCost: '',
			timeline: '',
			materialsSuggested: '',
			expirationDate: [],
			images: []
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
			items: [createMaterialItem()],
			attachments: []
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

	function blockLettersInDate(event: KeyboardEvent) {
		// The date picker falls back to the focused day when its text cannot be
		// parsed, which silently turned invalid input into today's date.
		if (
			event.key.length === 1 &&
			/[a-z]/i.test(event.key) &&
			!event.metaKey &&
			!event.ctrlKey
		) {
			event.preventDefault();
		}
	}

	function blockLettersInPaste(event: ClipboardEvent) {
		if (/[a-z]/i.test(event.clipboardData?.getData('text') ?? '')) event.preventDefault();
	}

	/** Parse a `YYYY-MM-DD` draft date; ignore anything else. */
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

	function currentTodayDate() {
		const now = new Date();
		const month = String(now.getMonth() + 1).padStart(2, '0');
		const day = String(now.getDate()).padStart(2, '0');
		return parseDate(`${now.getFullYear()}-${month}-${day}`);
	}

	let todayDate = $state(currentTodayDate());

	// The page can stay open past midnight; refresh the selectable minimum when
	// a calendar opens so it never disagrees with submission validation.
	function refreshDateMinimum() {
		todayDate = currentTodayDate();
	}

	function startOfToday(): number {
		const now = new Date();
		// Build a fresh midnight date instead of mutating one in place.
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
		else if (form.title.trim().length > 140)
			errors.title = 'Keep the title to 140 characters or fewer.';
		if (!form.description.trim())
			errors.description = 'Describe the work so quotes are comparable.';
		if (!form.location.trim()) errors.location = 'Add the site location.';

		const cost = form.expectedCost.trim();
		if (cost) {
			const parsed = parseCost(cost);
			if (parsed === null || parsed <= 0)
				errors.expectedCost = 'Enter a positive amount, or leave it blank.';
		}

		if (isPastDate(draftDate(form.expirationDate)))
			errors.expirationDate = 'Expiration must be today or later.';

		if (form.images.length > MAX_WORK_IMAGES)
			errors.images = `Add at most ${MAX_WORK_IMAGES} photos.`;

		return errors;
	}

	function validateMaterialForm(form: MaterialFormState): MaterialValidation {
		const errors: MaterialErrors = {};
		if (!form.title.trim()) errors.title = 'Add a short title.';
		else if (form.title.trim().length > 140)
			errors.title = 'Keep the title to 140 characters or fewer.';
		if (!form.description.trim())
			errors.description = 'Describe the materials and any quality requirements.';
		if (!form.deliveryLocation.trim()) errors.deliveryLocation = 'Add a delivery location.';

		if (isPastDate(draftDate(form.deliveryDate)))
			errors.deliveryDate = 'Delivery must be today or later.';
		if (isPastDate(draftDate(form.expirationDate)))
			errors.expirationDate = 'Expiration must be today or later.';

		const items: Record<string, MaterialItemErrors> = {};
		for (const item of form.items) {
			const row: MaterialItemErrors = {};
			if (!item.itemName.trim()) row.itemName = 'Add the item name.';

			const quantity = item.quantity.trim();
			if (!quantity) row.quantity = 'Add a quantity.';
			else if (quantityIsZeroOrNegative(quantity))
				row.quantity = 'Quantity must be greater than zero.';

			if (row.itemName || row.quantity) items[item.id] = row;
		}
		// Only show the empty-list error when the user has not entered any item
		// content at all. A filled row with quantity 0 already has its own,
		// accurate error and should not also be called missing.
		const hasAnyItemContent = form.items.some(
			(item) => item.itemName.trim() || item.quantity.trim()
		);
		if (!hasAnyItemContent) errors.items = 'Add at least one item with a name and quantity.';

		if (form.attachments.length > MAX_MATERIAL_FILES)
			errors.attachments = `Add at most ${MAX_MATERIAL_FILES} files.`;

		return { form: errors, items };
	}

	function messageFor(cause: unknown, fallback: string): string {
		return cause instanceof Error && cause.message ? cause.message : fallback;
	}

	let workForm = $state<WorkFormState>(blankWorkForm());
	let materialForm = $state<MaterialFormState>(blankMaterialForm());

	let attempted = $state<Record<RequestType, boolean>>({ work: false, material: false });
	let draftApplied = $state<Record<RequestType, boolean>>({ work: false, material: false });
	let imageRejectError = $state('');
	let attachmentRejectError = $state('');

	let handoffApprovalId = $state('');
	let handoffAction = $state<RequestDraftAction | null>(null);
	let handoffClaimToken = '';

	let submitting = $state(false);
	let submitStage = $state('');
	let submitError = $state<{ type: RequestType; message: string } | null>(null);
	let createdIds = $state<Record<RequestType, string>>({ work: '', material: '' });
	let failedAttachmentCount = $state(0);

	let linkableRequests = $state<WorkRequestResponse[]>([]);

	const typeParam = $derived(page.url.searchParams.get('type'));
	const activeType = $derived<RequestType>(typeParam === 'material' ? 'material' : 'work');
	let handledApprovalId = '';
	const isCustomer = $derived(authState.user?.userType === 'customer');

	const workErrors = $derived<WorkErrors>(attempted.work ? validateWorkForm(workForm) : {});
	const materialValidation = $derived(validateMaterialForm(materialForm));
	const materialErrors = $derived<MaterialErrors>(
		attempted.material ? materialValidation.form : {}
	);
	const materialItemErrors = $derived<Record<string, MaterialItemErrors>>(
		attempted.material ? materialValidation.items : {}
	);

	const hasWorkErrors = $derived(Object.keys(workErrors).length > 0);
	const hasMaterialErrors = $derived(
		Object.keys(materialErrors).length > 0 || Object.keys(materialItemErrors).length > 0
	);
	const showWorkSummary = $derived(attempted.work && hasWorkErrors);
	const showMaterialSummary = $derived(attempted.material && hasMaterialErrors);
	const createdId = $derived(createdIds[activeType]);
	const activeCreated = $derived(createdId.length > 0);
	const showAttachmentFailure = $derived(activeType === 'material' && failedAttachmentCount > 0);
	const canSubmit = $derived(!submitting && createdId.length === 0);

	const hasWorkContent = $derived(
		Boolean(
			workForm.title.trim() ||
				workForm.description.trim() ||
				workForm.category.trim() !== 'General Construction' ||
				workForm.location.trim() ||
				workForm.expectedCost.trim() ||
				workForm.timeline.trim() ||
				workForm.materialsSuggested.trim() ||
				workForm.images.length > 0 ||
				workForm.expirationDate.length > 0
		)
	);
	const hasMaterialContent = $derived(
		Boolean(
			materialForm.title.trim() ||
				materialForm.description.trim() ||
				materialForm.deliveryLocation.trim() ||
				materialForm.linkedWorkRequestId.trim() ||
				materialForm.deliveryDate.length > 0 ||
				materialForm.expirationDate.length > 0 ||
				materialForm.attachments.length > 0 ||
				materialForm.items.some(
					(item) => item.itemName.trim() || item.quantity.trim() || item.notes.trim()
				)
		)
	);
	let bypassUnsavedGuard = false;
	const hasUnsavedChanges = $derived(
		(hasWorkContent && !createdIds.work) ||
			(hasMaterialContent && !createdIds.material)
	);

	function handleBeforeUnload(event: BeforeUnloadEvent) {
		event.preventDefault();
		event.returnValue = '';
	}

	beforeNavigate((navigation) => {
		if (bypassUnsavedGuard || !hasUnsavedChanges) return;
		// The window handler covers full-page unloads.
		if (navigation.type === 'leave') return;
		const to = navigation.to?.url;
		if (!to) return;
		// Switching request type on the same page keeps both forms' entries.
		if (
			to.pathname === page.url.pathname &&
			to.searchParams.get('type') !== page.url.searchParams.get('type')
		) {
			return;
		}
		if (!window.confirm('Discard your unsaved request?')) navigation.cancel();
	});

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
		for (const request of linkableRequests) {
			items.push({
				label: String(request.title ?? '').trim() || `Request ${request.id.slice(0, 8)}`,
				value: request.id
			});
		}
		const current = materialForm.linkedWorkRequestId.trim();
		if (current && !items.some((item) => item.value === current)) {
			items.splice(1, 0, { label: `Linked request ${current.slice(0, 8)}`, value: current });
		}
		return createListCollection({ items });
	});

	let linksRequested = false;

	/** Lazy-load link targets the first time the picker opens. */
	async function loadLinkableWorkRequests() {
		if (linksRequested) return;
		const customerId = authState.user?.id;
		if (!customerId || authState.user?.userType !== 'customer') return;

		linksRequested = true;
		try {
			const requests = await apiClient.getWorkRequestsByCustomerId(customerId);
			linkableRequests = requests.filter(
				(request) => request.status === 'open' || request.status === 'contracted'
			);
		} catch {
			// Linking is optional; the rest of the form still works.
		}
	}

	// The approval-card "Edit draft" action navigates to this same route with a
	// new approvalId. A one-time onMount read misses that client-side
	// navigation, so react to the query string instead. The guard prevents
	// re-reading a one-time handoff when the type correction below updates the
	// URL.
	$effect(() => {
		const approvalId = page.url.searchParams.get('approvalId')?.trim() ?? '';
		if (!approvalId || approvalId === handledApprovalId) return;

		handledApprovalId = approvalId;
		const draft = takeRequestDraft(approvalId);
		if (!draft) return;

		const draftType: RequestType = draft.action === 'work_request' ? 'work' : 'material';
		if (activeType !== draftType) {
			const params = new URLSearchParams(page.url.searchParams);
			params.set('type', draftType);
			void goto(resolve(`/requests/new?${params.toString()}`), {
				replaceState: true,
				noScroll: true,
				keepFocus: true
			});
		}

		handoffApprovalId = approvalId;
		handoffAction = draft.action;

		if (draft.action === 'work_request') {
			applyWorkDraft(draft.payload);
			draftApplied.work = true;
		} else {
			applyMaterialDraft(draft.payload);
			draftApplied.material = true;
		}
	});

	function applyWorkDraft(payload: Record<string, unknown>) {
		workForm = {
			...workForm,
			title: textValue(payload.title),
			description: textValue(payload.description),
			category: textValue(payload.category) || workForm.category,
			location: textValue(payload.location),
			expectedCost: costValue(payload.expectedCost),
			timeline: textValue(payload.timeline),
			materialsSuggested: textValue(payload.materialsSuggested),
			expirationDate: dateValues(payload.expirationDate)
		};
	}

	function applyMaterialDraft(payload: Record<string, unknown>) {
		const rawItems = Array.isArray(payload.items) ? payload.items : [];
		const items: MaterialItem[] = [];
		for (const raw of rawItems) {
			if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
			const record = raw as Record<string, unknown>;
			const itemName = textValue(record.itemName);
			const quantity = textValue(record.quantity);
			const notes = textValue(record.notes);
			if (!itemName && !quantity && !notes) continue;
			items.push(createMaterialItem({ itemName, quantity, notes }));
		}

		materialForm = {
			...materialForm,
			title: textValue(payload.title),
			description: textValue(payload.description),
			deliveryLocation: textValue(payload.deliveryLocation),
			deliveryDate: dateValues(payload.deliveryDate),
			expirationDate: dateValues(payload.expirationDate),
			linkedWorkRequestId: textValue(payload.linkedWorkRequestId),
			items: items.length > 0 ? items : materialForm.items
		};
	}

	function selectType(next: string | null) {
		if (next !== 'work' && next !== 'material') return;
		if (next === activeType) return;

		const params = new URLSearchParams(page.url.searchParams);
		params.set('type', next);
		params.delete('approvalId');
		handoffApprovalId = '';
		handoffAction = null;
		submitError = null;

		void goto(resolve(`/requests/new?${params.toString()}`), {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
	}

	function draftWithGefifi() {
		if (submitting) return;

		const kind = activeType === 'work' ? 'work request' : 'material request';
		const form = activeType === 'work' ? workForm : materialForm;
		const title = form.title.trim();
		const description = form.description.trim();
		const details = [title && `Title: ${title}`, description && `Details: ${description}`]
			.filter(Boolean)
			.join('. ');

		openAgent(
			{ surface: 'request', requestType: activeType, title: 'New request' },
			details ? `Draft a ${kind}. ${details}.` : `Draft a ${kind}. Ask me for the details you need.`
		);
	}

	function handleImageReject(details: FileUploadFileRejectDetails) {
		const names = details.files
			.map(({ file }) => file.name)
			.filter(Boolean)
			.join(', ');
		imageRejectError = `Couldn't add ${names || 'that file'}. Use up to ${MAX_WORK_IMAGES} JPG, PNG, GIF or WebP files under 10 MB each.`;
	}

	function handleAttachmentReject(details: FileUploadFileRejectDetails) {
		const names = details.files
			.map(({ file }) => file.name)
			.filter(Boolean)
			.join(', ');
		attachmentRejectError = `Couldn't add ${names || 'those files'}. Use up to ${MAX_MATERIAL_FILES} images, PDFs, Office files or drawings under 25 MB each.`;
	}

	function addMaterialItem() {
		if (materialForm.items.length >= MAX_ITEMS) return;
		materialForm.items = [...materialForm.items, createMaterialItem()];
	}

	function removeMaterialItem(id: string) {
		if (materialForm.items.length <= 1) return;
		materialForm.items = materialForm.items.filter((item) => item.id !== id);
	}

	function handleSubmit(event?: SubmitEvent) {
		event?.preventDefault();
		if (submitting || createdIds[activeType]) return;

		if (activeType === 'work') {
			attempted.work = true;
			if (Object.keys(validateWorkForm(workForm)).length > 0) return;
			void submitWorkRequest();
			return;
		}

		attempted.material = true;
		const validation = validateMaterialForm(materialForm);
		if (Object.keys(validation.form).length > 0 || Object.keys(validation.items).length > 0) {
			return;
		}
		void submitMaterialRequest();
	}

	/**
	 * The approval card can create the backend approval record when it is
	 * confirmed. The Edit-draft route reaches the form without that claim, so
	 * the form owns the same claim before it creates anything. A completed
	 * claim returns its href and the form must not create a second record.
	 */
	async function claimHandoff(): Promise<string | null> {
		if (!handoffApprovalId || !handoffAction) return null;
		if (!handoffClaimToken) handoffClaimToken = crypto.randomUUID();

		const claim = await apiClient.claimAgentApproval(
			handoffApprovalId,
			handoffClaimToken,
			handoffAction
		);

		if (claim.status === 'completed') {
			if (claim.href) return claim.href;
			throw new Error('This draft was already confirmed. Open Requests to view it.');
		}
		return null;
	}

	async function completeHandoff(href: string, label: string): Promise<void> {
		if (!handoffApprovalId || !handoffClaimToken) return;

		try {
			await apiClient.completeAgentApproval(handoffApprovalId, handoffClaimToken, href, label);
			handoffClaimToken = '';
		} catch {
			// The request exists; the card can be reconciled on its next open.
			toast.warning('Request created, but the agent card could not be updated.');
		}
	}

	async function releaseHandoffClaim(): Promise<void> {
		if (!handoffApprovalId || !handoffClaimToken) return;

		try {
			await apiClient.releaseAgentApproval(handoffApprovalId, handoffClaimToken);
		} catch {
			// A stale claim expires after two minutes.
		} finally {
			handoffClaimToken = '';
		}
	}

	function claimMayHaveCommitted(cause: unknown): boolean {
		return cause instanceof ApiError ? cause.status >= 500 : cause instanceof TypeError;
	}

	async function submitWorkRequest() {
		submitting = true;
		submitError = null;
		submitStage = workForm.images.length > 0 ? 'Uploading photos' : 'Creating request';

		try {
			const completedHref = await claimHandoff();
			if (completedHref) {
				// The approval was completed elsewhere; the draft is not unsaved work.
				bypassUnsavedGuard = true;
				try {
					await goto(resolve(completedHref as '/'));
				} finally {
					bypassUnsavedGuard = false;
				}
				return;
			}

			// Snapshot the list so removing a file mid-upload cannot skip one.
			const filesToUpload = [...workForm.images];
			const imagePaths: string[] = [];
			for (const file of filesToUpload) {
				const formData = new FormData();
				formData.append('file', file);
				const uploaded = await apiClient.uploadFile(formData);
				imagePaths.push(uploaded.filePath);
			}

			submitStage = 'Creating request';
			const expectedCost = parseCost(workForm.expectedCost);
			const payload: Parameters<typeof apiClient.createWorkRequest>[0] & {
				approvalId?: string;
			} = {
				title: workForm.title.trim(),
				description: workForm.description.trim(),
				category: workForm.category.trim() || 'Other',
				location: workForm.location.trim(),
				images: imagePaths
			};

			if (expectedCost !== null) payload.expectedCost = expectedCost;
			if (workForm.timeline.trim()) payload.timeline = workForm.timeline.trim();
			if (workForm.materialsSuggested.trim()) {
				payload.materialsSuggested = workForm.materialsSuggested.trim();
			}
			const expirationDate = draftDate(workForm.expirationDate);
			if (expirationDate) payload.expirationDate = expirationDate;
			if (handoffAction === 'work_request' && handoffApprovalId) {
				payload.approvalId = handoffApprovalId;
			}

			const created = await apiClient.createWorkRequest(payload);
			createdIds.work = created.id;
			const href = `/requests/${encodeURIComponent(created.id)}?type=work`;
			await completeHandoff(href, 'Request created');
			await goto(resolve(href as '/'));
		} catch (cause) {
			if (!createdIds.work) {
				submitError = {
					type: 'work',
					message: messageFor(cause, 'Could not create this work request.')
				};
				if (!claimMayHaveCommitted(cause)) {
					await releaseHandoffClaim();
				}
			}
		} finally {
			submitting = false;
			submitStage = '';
		}
	}

	async function submitMaterialRequest() {
		submitting = true;
		submitError = null;
		submitStage = 'Creating request';
		failedAttachmentCount = 0;

		try {
			const completedHref = await claimHandoff();
			if (completedHref) {
				// The approval was completed elsewhere; the draft is not unsaved work.
				bypassUnsavedGuard = true;
				try {
					await goto(resolve(completedHref as '/'));
				} finally {
					bypassUnsavedGuard = false;
				}
				return;
			}

			const payload: MaterialRequestData & { approvalId?: string } = {
				title: materialForm.title.trim(),
				description: materialForm.description.trim(),
				deliveryLocation: materialForm.deliveryLocation.trim(),
				items: materialForm.items.map((item) => {
					const entry: MaterialRequestData['items'][number] = {
						itemName: item.itemName.trim(),
						quantity: item.quantity.trim()
					};
					if (item.notes.trim()) entry.notes = item.notes.trim();
					return entry;
				})
			};

			const deliveryDate = draftDate(materialForm.deliveryDate);
			if (deliveryDate) payload.deliveryDate = deliveryDate;
			const expirationDate = draftDate(materialForm.expirationDate);
			if (expirationDate) payload.expirationDate = expirationDate;
			if (materialForm.linkedWorkRequestId) {
				payload.linkedWorkRequestId = materialForm.linkedWorkRequestId;
			}
			if (handoffAction === 'material_request' && handoffApprovalId) {
				payload.approvalId = handoffApprovalId;
			}

			const created = await apiClient.createMaterialRequest(payload);
			createdIds.material = created.id;
			const href = `/requests/${encodeURIComponent(created.id)}?type=material`;
			await completeHandoff(href, 'Request created');

			if (materialForm.attachments.length > 0) {
				submitStage = 'Uploading attachments';
				const formData = new FormData();
				for (const file of materialForm.attachments) {
					formData.append('files', file);
				}
				try {
					await apiClient.uploadEntityAttachments('material-requests', created.id, formData);
				} catch {
					// The request exists; never retry the create. Surface the
					// partial failure with a link to finish from the detail page.
					failedAttachmentCount = materialForm.attachments.length;
					return;
				}
			}

			await goto(resolve(href as '/'));
		} catch (cause) {
			if (!createdIds.material) {
				submitError = {
					type: 'material',
					message: messageFor(cause, 'Could not create this material request.')
				};
				if (!claimMayHaveCommitted(cause)) {
					await releaseHandoffClaim();
				}
			}
		} finally {
			submitting = false;
			submitStage = '';
		}
	}
</script>

<svelte:head>
	<title>New request · Gefifi</title>
</svelte:head>

<svelte:window onbeforeunload={hasUnsavedChanges ? handleBeforeUnload : undefined} />

{#snippet datePanel()}
	<DatePickerPositioner>
		<DatePickerContent>
			<DatePickerCalendar />
		</DatePickerContent>
	</DatePickerPositioner>
{/snippet}

<div class="mx-auto flex w-full max-w-3xl flex-col gap-5">
	<header class="flex flex-col gap-2">
		<Button variant="ghost" size="sm" class="-ml-2 w-fit">
			{#snippet asChild(props)}
				<a {...props()} href={resolve('/requests')}>
					<ArrowLeftIcon aria-hidden="true" />
					Requests
				</a>
			{/snippet}
		</Button>

		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="min-w-0">
				<h1 class="display-md text-ink">New request.</h1>
				<p class="body-sm text-muted-foreground mt-1">
					Describe it once. Gefifi can draft it, or fill the form yourself.
				</p>
			</div>
			{#if isCustomer}
				<Button
					variant="outline"
					class="btn-secondary"
					onclick={draftWithGefifi}
					disabled={submitting}
				>
					<SparkleIcon aria-hidden="true" />
					Draft with Gefifi
				</Button>
			{/if}
		</div>
	</header>

	{#if authState.isLoading}
		<div class="text-muted-foreground flex items-center gap-3 py-12">
			<Spinner size="sm" />
			<span class="eyebrow-mono">Loading workspace</span>
		</div>
	{:else if !isCustomer}
		<Empty class="border-hairline bg-surface rounded-lg border px-6 py-10">
			<EmptyIcon><WrenchIcon size={24} aria-hidden="true" /></EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">Only customers can create requests</EmptyTitle>
				<EmptyDescription class="body-sm">
					You're signed in as an expert or supplier. Browse open requests to find work instead.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button variant="outline" class="btn-secondary">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/requests')}>
							<ArrowLeftIcon aria-hidden="true" />
							Back to requests
						</a>
					{/snippet}
				</Button>
			</EmptyActions>
		</Empty>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<SegmentGroup
				size="sm"
				value={activeType}
				aria-label="Request type"
				disabled={submitting}
				onValueChange={(details) => selectType(details.value)}
			>
				<SegmentGroupIndicator />
				<SegmentGroupItem value="work">
					<SegmentGroupItemHiddenInput />
					<WrenchIcon aria-hidden="true" />
					<SegmentGroupItemText>Work request</SegmentGroupItemText>
				</SegmentGroupItem>
				<SegmentGroupItem value="material">
					<SegmentGroupItemHiddenInput />
					<CubeIcon aria-hidden="true" />
					<SegmentGroupItemText>Material request</SegmentGroupItemText>
				</SegmentGroupItem>
			</SegmentGroup>
			<p class="caption text-muted-foreground">Switching type keeps the other form's entries.</p>
		</div>

		{#if draftApplied[activeType]}
			<Alert status="info">
				<AlertIndicator><SparkleIcon aria-hidden="true" /></AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">Draft from Gefifi — review before creating.</AlertTitle
					>
					<AlertDescription class="caption">
						Fields are prefilled from your agent draft. Nothing has been created yet. Chat
						attachments are not carried over; re-add any files below.
					</AlertDescription>
				</AlertContent>
				<AlertActions>
					<Button
						size="xs"
						variant="ghost"
						onclick={() => {
							draftApplied[activeType] = false;
						}}
					>
						Dismiss
					</Button>
				</AlertActions>
			</Alert>
		{/if}

		{#if activeCreated}
			<Alert status={showAttachmentFailure ? 'warning' : 'success'}>
				<AlertIndicator>
					{#if showAttachmentFailure}
						<WarningCircleIcon aria-hidden="true" />
					{:else}
						<CheckCircleIcon aria-hidden="true" />
					{/if}
				</AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">
						{#if showAttachmentFailure}
							Request created, but {failedAttachmentCount}
							{failedAttachmentCount === 1 ? 'file' : 'files'} failed
						{:else}
							Request created
						{/if}
					</AlertTitle>
					<AlertDescription class="caption">
						{#if showAttachmentFailure}
							The request exists without those attachments. Open it to retry the upload.
						{:else}
							Open the request to continue.
						{/if}
					</AlertDescription>
				</AlertContent>
				<AlertActions>
					<Button size="sm" variant="outline" class="btn-secondary">
						{#snippet asChild(props)}
							<a
								{...props()}
								href={resolve(`/requests/${encodeURIComponent(createdId)}?type=${activeType}`)}
							>
								Open request
							</a>
						{/snippet}
					</Button>
				</AlertActions>
			</Alert>
		{/if}

		{#if submitError && submitError.type === activeType}
			<Alert status="error">
				<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">Couldn't create this request</AlertTitle>
					<AlertDescription class="caption">{submitError.message}</AlertDescription>
				</AlertContent>
			</Alert>
		{/if}

		{#if activeType === 'work'}
			<form class="border-hairline bg-surface rounded-lg border" onsubmit={handleSubmit} novalidate>
				{#if showWorkSummary}
					<div class="border-hairline border-b p-4">
						<Alert status="error">
							<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
							<AlertContent>
								<AlertTitle class="body-sm-strong">Check the highlighted fields</AlertTitle>
								<AlertDescription class="caption">Nothing has been created yet.</AlertDescription>
							</AlertContent>
						</Alert>
					</div>
				{/if}

				<div class="grid gap-4 p-4 sm:grid-cols-2">
					<Field class="sm:col-span-2" invalid={!!workErrors.title}>
						<FieldLabel>
							Request title
							<FieldRequiredIndicator />
						</FieldLabel>
						<Input
							id="work-title"
							bind:value={workForm.title}
							maxlength={140}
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
							id="work-description"
							bind:value={workForm.description}
							rows={5}
							placeholder="Describe the work, the site access, and any constraints."
							aria-invalid={!!workErrors.description}
						/>
						{#if workErrors.description}
							<FieldErrorText>{workErrors.description}</FieldErrorText>
						{:else}
							<FieldHelperText
								>Measurements and the desired outcome help quotes compare.</FieldHelperText
							>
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
							id="work-location"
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
							<FieldHelperText>Optional. You can refine it after quotes arrive.</FieldHelperText>
						{/if}
					</Field>

					<Field>
						<FieldLabel>
							Timeline
							<span class="text-muted-foreground font-normal">(optional)</span>
						</FieldLabel>
						<Input bind:value={workForm.timeline} placeholder="e.g. 2 weeks, within 1 month" />
					</Field>

					<Field invalid={!!workErrors.expirationDate}>
						<DatePicker
							class="w-full"
							positioning={{ placement: 'bottom-end', gutter: 6 }}
							bind:value={workForm.expirationDate}
							min={todayDate}
							onOpenChange={(details) => {
								if (details.open) refreshDateMinimum();
							}}
							name="work-expiration-date"
						>
							<DatePickerLabel>
								Expiration date
								<span class="text-muted-foreground font-normal">(optional)</span>
							</DatePickerLabel>
							<DatePickerField
							inputProps={{ onkeydown: blockLettersInDate, onpaste: blockLettersInPaste }}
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
							bind:value={workForm.materialsSuggested}
							rows={3}
							placeholder="e.g. Specific brands, tile sizes, eco-friendly options"
						/>
					</Field>
				</div>

				<div class="border-hairline border-t p-4">
					<FileUpload
						accept={IMAGE_ACCEPT}
						maxFiles={MAX_WORK_IMAGES}
						maxFileSize={MAX_IMAGE_BYTES}
						bind:acceptedFiles={workForm.images}
						onFileReject={handleImageReject}
						onFileAccept={() => {
							imageRejectError = '';
						}}
						disabled={submitting}
						class="w-full"
					>
						<FileUploadHiddenInput />
						<FileUploadLabel class="body-sm-strong">
							Photos
							<span class="text-muted-foreground font-normal">(optional)</span>
						</FileUploadLabel>
						<FileUploadDropzone class="min-h-24 gap-1 p-4">
							<ImageSquareIcon class="text-muted-foreground" size={20} aria-hidden="true" />
							<div>
								<p class="body-sm-strong text-ink">Add site photos</p>
								<p class="caption text-muted-foreground">
									JPG, PNG, GIF or WebP · up to {MAX_WORK_IMAGES} · 10 MB each
								</p>
							</div>
						</FileUploadDropzone>
						<FileUploadItemGroup>
							<FileUploadItems />
						</FileUploadItemGroup>
					</FileUpload>
					{#if imageRejectError || workErrors.images}
						<p class="caption text-danger-ink mt-2" role="alert">
							{imageRejectError || workErrors.images}
						</p>
					{/if}
				</div>

				<div class="border-hairline flex flex-wrap items-center justify-between gap-3 border-t p-4">
					<p class="caption text-muted-foreground">
						Nothing is published until you create the request.
					</p>
					<div class="flex items-center gap-2">
						<Button variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/requests')}>Cancel</a>
							{/snippet}
						</Button>
						<Button
							type="submit"
							loading={submitting}
							loadingText={submitStage || 'Creating…'}
							disabled={!canSubmit}
						>
							Create work request
						</Button>
					</div>
				</div>
			</form>
		{:else}
			<form class="border-hairline bg-surface rounded-lg border" onsubmit={handleSubmit} novalidate>
				{#if showMaterialSummary}
					<div class="border-hairline border-b p-4">
						<Alert status="error">
							<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
							<AlertContent>
								<AlertTitle class="body-sm-strong">Check the highlighted fields</AlertTitle>
								<AlertDescription class="caption">Nothing has been created yet.</AlertDescription>
							</AlertContent>
						</Alert>
					</div>
				{/if}

				<div class="grid gap-4 p-4 sm:grid-cols-2">
					<Field class="sm:col-span-2" invalid={!!materialErrors.title}>
						<FieldLabel>
							Request title
							<FieldRequiredIndicator />
						</FieldLabel>
						<Input
							id="material-title"
							bind:value={materialForm.title}
							maxlength={140}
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
							min={todayDate}
							onOpenChange={(details) => {
								if (details.open) refreshDateMinimum();
							}}
							name="material-delivery-date"
						>
							<DatePickerLabel>
								Preferred delivery
								<span class="text-muted-foreground font-normal">(optional)</span>
							</DatePickerLabel>
							<DatePickerField
							inputProps={{ onkeydown: blockLettersInDate, onpaste: blockLettersInPaste }}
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
							min={todayDate}
							onOpenChange={(details) => {
								if (details.open) refreshDateMinimum();
							}}
							name="material-expiration-date"
						>
							<DatePickerLabel>
								Expiration date
								<span class="text-muted-foreground font-normal">(optional)</span>
							</DatePickerLabel>
							<DatePickerField
							inputProps={{ onkeydown: blockLettersInDate, onpaste: blockLettersInPaste }}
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
								Add each item with a quantity. Suppliers quote per line.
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
							Add more than {MAX_ITEMS} items from the request detail page after creating it.
						</p>
					{/if}
				</div>

				<div class="border-hairline border-t p-4">
					<FileUpload
						accept={MATERIAL_ACCEPT}
						maxFiles={MAX_MATERIAL_FILES}
						maxFileSize={MAX_MATERIAL_FILE_BYTES}
						bind:acceptedFiles={materialForm.attachments}
						onFileReject={handleAttachmentReject}
						onFileAccept={() => {
							attachmentRejectError = '';
						}}
						disabled={submitting}
						class="w-full"
					>
						<FileUploadHiddenInput />
						<FileUploadLabel class="body-sm-strong">
							Attachments
							<span class="text-muted-foreground font-normal">(optional)</span>
						</FileUploadLabel>
						<FileUploadDropzone class="min-h-24 gap-1 p-4">
							<div>
								<p class="body-sm-strong text-ink">Add a bill of materials or drawings</p>
								<p class="caption text-muted-foreground">
									Images, PDF, Word, Excel, DWG or DXF · up to {MAX_MATERIAL_FILES} · 25 MB each
								</p>
							</div>
						</FileUploadDropzone>
						<FileUploadItemGroup>
							<FileUploadItems />
						</FileUploadItemGroup>
					</FileUpload>
					{#if attachmentRejectError || materialErrors.attachments}
						<p class="caption text-danger-ink mt-2" role="alert">
							{attachmentRejectError || materialErrors.attachments}
						</p>
					{/if}
				</div>

				<div class="border-hairline flex flex-wrap items-center justify-between gap-3 border-t p-4">
					<p class="caption text-muted-foreground">
						Nothing is published until you create the request.
					</p>
					<div class="flex items-center gap-2">
						<Button variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/requests')}>Cancel</a>
							{/snippet}
						</Button>
						<Button
							type="submit"
							loading={submitting}
							loadingText={submitStage || 'Creating…'}
							disabled={!canSubmit}
						>
							Create material request
						</Button>
					</div>
				</div>
			</form>
		{/if}
	{/if}
</div>
