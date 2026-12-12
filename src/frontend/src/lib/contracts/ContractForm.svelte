<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		Alert,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Badge } from '@moduix/svelte-tailwind/badge';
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
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import {
		ArrowSquareOutIcon,
		FileIcon,
		PaperclipIcon,
		TrashIcon,
		WarningCircleIcon
	} from 'phosphor-svelte';
	import { formatFileSize } from '$lib/format';
	import type { Contract } from '$lib/types';
	import type {
		ContractFormMode,
		ContractFormValues,
		ContractKind,
		ContractRequestContext
	} from './types';

	interface Props {
		contractType: ContractKind;
		request?: ContractRequestContext | null;
		initial?: Partial<Contract> | null;
		mode?: ContractFormMode;
		submitLabel?: string;
		cancelLabel?: string;
		/** Bindable so the page can guard navigation and reloads. */
		dirty?: boolean;
		onSubmit: (values: ContractFormValues) => void | Promise<void>;
		onCancel: () => void;
	}

	let {
		contractType,
		request = null,
		initial = null,
		mode = 'create',
		submitLabel = '',
		cancelLabel = 'Cancel',
		dirty = $bindable(false),
		onSubmit,
		onCancel
	}: Props = $props();

	const MAX_FILES = 15;
	const MAX_FILE_BYTES = 25 * 1024 * 1024;
	const ACCEPTED_TYPES =
		'image/jpeg,image/jpg,image/png,image/gif,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.dwg,.dxf';

	const isWork = $derived(contractType === 'expert_contract');
	const typeLabel = $derived(isWork ? 'Expert contract' : 'Material contract');
	const detailsLabel = $derived(isWork ? 'Scope of work' : 'Materials and delivery');
	const detailsPlaceholder = $derived(
		isWork
			? 'Describe the work, deliverables, site access and any constraints.'
			: 'List the materials, quantities, quality requirements and delivery terms.'
	);

	const typeCollection = createListCollection({
		items: [
			{ label: 'Expert contract', value: 'expert_contract' },
			{ label: 'Material contract', value: 'material_contract' }
		]
	});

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

	function dateValues(value: string | null | undefined): DateValue[] {
		if (!value) return [];
		const dateOnly = value.trim().slice(0, 10);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return [];
		try {
			return [parseDate(dateOnly)];
		} catch {
			return [];
		}
	}

	function dateString(values: DateValue[]): string {
		const first = values[0];
		return first ? first.toString().slice(0, 10) : '';
	}

	function todayString(): string {
		const now = new Date();
		const month = String(now.getMonth() + 1).padStart(2, '0');
		const day = String(now.getDate()).padStart(2, '0');
		return `${now.getFullYear()}-${month}-${day}`;
	}

	function amountText(value: number | null | undefined): string {
		return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
	}

	function parseAmount(value: string): number | null {
		const normalized = value.replace(/[,\s₹]/g, '');
		if (!normalized) return null;
		const parsed = Number(normalized);
		return Number.isFinite(parsed) ? parsed : null;
	}

	// The form captures its starting values once. Pages only mount it after
	// their context finishes loading, so later prop churn cannot wipe edits.
	const starting = untrack(() => initial) ?? {};

	let workDetails = $state(starting.workDetails ?? '');
	let agreementSummary = $state(starting.agreementSummary ?? '');
	let contractDate = $state(dateValues(starting.contractDate ?? todayString()));
	let totalAmountText = $state(amountText(starting.totalAmount));
	let paymentTerms = $state(starting.paymentTerms ?? '');
	let advanceAmountText = $state(amountText(starting.advanceAmount));
	let startDate = $state(dateValues(starting.startDate));
	let expectedCompletionDate = $state(dateValues(starting.expectedCompletionDate));
	let warrantyPeriod = $state(starting.warrantyPeriod ?? '');
	let cancellationPolicy = $state(starting.cancellationPolicy ?? '');
	let termsAndConditions = $state(starting.termsAndConditions ?? '');

	const todayDate = parseDate(todayString());
	const originalContractDate = dateValues(starting.contractDate ?? todayString())[0] ?? todayDate;
	const originalStartDate = dateValues(starting.startDate)[0] ?? todayDate;
	// Keep historical dates visible in edit mode. New selections must still be
	// validated in validateAll().
	const contractDateMin =
		dateString([originalContractDate]) < todayString() ? originalContractDate : todayDate;
	const startDateMin =
		dateString([originalStartDate]) < todayString() ? originalStartDate : todayDate;
	const completionMin = $derived(startDate[0] ?? todayDate);

	let newFiles = $state<File[]>([]);
	let removedAttachmentNames = $state<string[]>([]);
	let fileRejectError = $state('');

	const keptAttachments = $derived(
		(starting.attachments ?? []).filter(
			(attachment) => !removedAttachmentNames.includes(attachment.fileName)
		)
	);
	const availableSlots = $derived(Math.max(0, MAX_FILES - keptAttachments.length));

	let attempted = $state(false);
	let submitting = $state(false);
	let submitError = $state('');

	interface FormErrors {
		workDetails?: string;
		agreementSummary?: string;
		contractDate?: string;
		totalAmount?: string;
		advanceAmount?: string;
		startDate?: string;
		expectedCompletionDate?: string;
		files?: string;
	}

	function validateAll(): FormErrors {
		const errors: FormErrors = {};

		if (!workDetails.trim()) {
			errors.workDetails = isWork
				? 'Describe the work before creating the contract.'
				: 'List the materials before creating the contract.';
		}
		if (!agreementSummary.trim()) {
			errors.agreementSummary = 'Summarize the agreed terms so both parties read the same thing.';
		}
		const contractDateValue = dateString(contractDate);
		if (!contractDateValue) {
			errors.contractDate = 'Choose the contract date.';
		} else if (
			contractDateValue < todayString() &&
			contractDateValue !== dateString([originalContractDate])
		) {
			errors.contractDate = 'Choose today or a later date.';
		}

		const total = parseAmount(totalAmountText);
		if (total === null) {
			errors.totalAmount = 'Enter the agreed contract value.';
		} else if (total <= 0) {
			errors.totalAmount = 'The contract value must be greater than zero.';
		}

		const advanceText = advanceAmountText.trim();
		const advance = advanceText ? parseAmount(advanceText) : null;
		if (advanceText && advance === null) {
			errors.advanceAmount = 'Enter a valid amount, or leave it blank.';
		} else if (advance !== null && advance < 0) {
			errors.advanceAmount = 'The advance cannot be negative.';
		} else if (advance !== null && total !== null && advance > total) {
			errors.advanceAmount = 'The advance cannot be greater than the total value.';
		}

		const start = dateString(startDate);
		const completion = dateString(expectedCompletionDate);
		if (!start) {
			errors.startDate = 'Choose the start date.';
		} else if (start < todayString() && start !== dateString([originalStartDate])) {
			errors.startDate = 'Choose today or a later date.';
		}
		if (!completion) {
			errors.expectedCompletionDate = 'Choose the expected completion date.';
		} else if (start && completion < start) {
			errors.expectedCompletionDate = 'Completion must be on or after the start date.';
		}

		if (newFiles.length > availableSlots) {
			errors.files =
				availableSlots === 0
					? 'The attachment limit is reached. Remove an existing file first.'
					: `Attach at most ${availableSlots} more ${availableSlots === 1 ? 'file' : 'files'}.`;
		}

		return errors;
	}

	const formErrors = $derived<FormErrors>(attempted ? validateAll() : {});
	const hasErrors = $derived(Object.keys(formErrors).length > 0);

	function snapshot(): string {
		return JSON.stringify({
			workDetails,
			agreementSummary,
			contractDate: dateString(contractDate),
			totalAmountText,
			paymentTerms,
			advanceAmountText,
			startDate: dateString(startDate),
			expectedCompletionDate: dateString(expectedCompletionDate),
			warrantyPeriod,
			cancellationPolicy,
			termsAndConditions,
			files: newFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`).sort(),
			removed: [...removedAttachmentNames].sort()
		});
	}

	const initialSignature = snapshot();
	const currentSignature = $derived(snapshot());
	const isDirty = $derived(currentSignature !== initialSignature);

	$effect(() => {
		dirty = isDirty;
	});

	const effectiveSubmitLabel = $derived(
		submitLabel || (mode === 'edit' ? 'Save changes' : 'Create draft contract')
	);
	const submittingLabel = $derived(mode === 'edit' ? 'Saving contract…' : 'Creating contract…');

	function removeAttachment(fileName: string) {
		if (removedAttachmentNames.includes(fileName)) return;
		removedAttachmentNames = [...removedAttachmentNames, fileName];
		fileRejectError = '';
	}

	function restoreAttachments() {
		removedAttachmentNames = [];
		fileRejectError = '';
	}

	function handleFileReject(details: FileUploadFileRejectDetails) {
		const names = details.files
			.map(({ file }) => file.name)
			.filter(Boolean)
			.join(', ');
		fileRejectError = `Couldn't add ${names || 'that file'}. Use up to ${availableSlots} ${availableSlots === 1 ? 'file' : 'files'} in the supported formats, 25 MB each.`;
	}

	async function handleSubmit(event?: SubmitEvent) {
		event?.preventDefault();
		if (submitting) return;

		attempted = true;
		const validation = validateAll();
		if (Object.keys(validation).length > 0) return;

		const total = parseAmount(totalAmountText);
		if (total === null || total <= 0) return;
		const advance = advanceAmountText.trim() ? parseAmount(advanceAmountText) : null;

		submitting = true;
		submitError = '';
		try {
			await onSubmit({
				workDetails: workDetails.trim(),
				agreementSummary: agreementSummary.trim(),
				contractDate: dateString(contractDate),
				totalAmount: total,
				paymentTerms: paymentTerms.trim(),
				advanceAmount: advance,
				startDate: dateString(startDate),
				expectedCompletionDate: dateString(expectedCompletionDate),
				warrantyPeriod: warrantyPeriod.trim(),
				cancellationPolicy: cancellationPolicy.trim(),
				termsAndConditions: termsAndConditions.trim(),
				newFiles: [...newFiles],
				keptAttachments: [...keptAttachments],
				removedAttachmentNames: [...removedAttachmentNames]
			});
		} catch (cause) {
			submitError =
				cause instanceof Error && cause.message
					? cause.message
					: 'Could not save this contract. Try again.';
		} finally {
			submitting = false;
		}
	}
</script>

{#snippet datePanel()}
	<DatePickerPositioner>
		<DatePickerContent>
			<DatePickerCalendar />
		</DatePickerContent>
	</DatePickerPositioner>
{/snippet}

<form
	class="border-hairline bg-surface overflow-hidden rounded-lg border"
	onsubmit={handleSubmit}
	novalidate
>
	<header
		class="border-hairline flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4"
	>
		<div class="min-w-0">
			<h2 class="display-sm text-ink">Contract details</h2>
			<p class="caption text-muted-foreground mt-1">
				{#if mode === 'edit'}
					Fix what the revision asked for. Saving resets the contract to draft.
				{:else}
					Review the accepted terms before this becomes a draft for signing.
				{/if}
			</p>
		</div>
		<Badge variant="outline">{typeLabel}</Badge>
	</header>

	{#if submitError}
		<div class="px-4 pt-4">
			<Alert status="error">
				<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">Couldn't save this contract</AlertTitle>
					<AlertDescription class="caption">{submitError}</AlertDescription>
				</AlertContent>
			</Alert>
		</div>
	{:else if attempted && hasErrors}
		<div class="px-4 pt-4">
			<Alert status="error">
				<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
				<AlertContent>
					<AlertTitle class="body-sm-strong">Check the highlighted fields</AlertTitle>
					<AlertDescription class="caption">Nothing has been saved yet.</AlertDescription>
				</AlertContent>
			</Alert>
		</div>
	{/if}

	<div class="grid gap-4 p-4 sm:grid-cols-2">
		<Field>
			<FieldLabel>Contract type</FieldLabel>
			<Select
				class="w-full"
				collection={typeCollection}
				value={[contractType]}
				disabled
				aria-label="Contract type"
			>
				<SelectField placeholder="Contract type" triggerProps={{ 'aria-label': 'Contract type' }} />
				<SelectDropdown>
					{#each typeCollection.items as item (item.value)}
						<SelectOption {item}>{item.label}</SelectOption>
					{/each}
				</SelectDropdown>
			</Select>
			<FieldHelperText>Set by the request this contract is based on.</FieldHelperText>
		</Field>

		{#if request}
			<div class="border-hairline bg-surface-subtle rounded-md border px-3 py-2">
				<div class="flex items-start justify-between gap-2">
					<div class="min-w-0">
						<p class="eyebrow-mono">Linked request</p>
						<p class="body-sm-strong text-ink mt-0.5 truncate">{request.title}</p>
						<p class="data-value text-muted-foreground">{request.id}</p>
					</div>
					<Button variant="ghost" size="sm" class="shrink-0">
						{#snippet asChild(props)}
							<a {...props()} href={resolve(request.href as '/')}>
								Open
								<ArrowSquareOutIcon aria-hidden="true" />
							</a>
						{/snippet}
					</Button>
				</div>
			</div>
		{:else}
			<div class="border-hairline bg-surface-subtle rounded-md border px-3 py-2 sm:col-span-1">
				<p class="eyebrow-mono">Linked request</p>
				<p class="body-sm text-muted-foreground mt-1">No request linked to this contract.</p>
			</div>
		{/if}

		<Field class="sm:col-span-2" invalid={!!formErrors.workDetails}>
			<FieldLabel>
				{detailsLabel}
				<FieldRequiredIndicator />
			</FieldLabel>
			<Textarea
				bind:value={workDetails}
				rows={5}
				placeholder={detailsPlaceholder}
				aria-invalid={!!formErrors.workDetails}
				disabled={submitting}
			/>
			{#if formErrors.workDetails}
				<FieldErrorText>{formErrors.workDetails}</FieldErrorText>
			{:else}
				<FieldHelperText>
					This becomes the scope both parties sign. Be specific about quantities and access.
				</FieldHelperText>
			{/if}
		</Field>

		<Field class="sm:col-span-2" invalid={!!formErrors.agreementSummary}>
			<FieldLabel>
				Agreement summary
				<FieldRequiredIndicator />
			</FieldLabel>
			<Textarea
				bind:value={agreementSummary}
				rows={3}
				placeholder="Summarize the key terms, payment schedule and timeline."
				aria-invalid={!!formErrors.agreementSummary}
				disabled={submitting}
			/>
			{#if formErrors.agreementSummary}
				<FieldErrorText>{formErrors.agreementSummary}</FieldErrorText>
			{:else}
				<FieldHelperText>One short paragraph, not the full legal terms.</FieldHelperText>
			{/if}
		</Field>

		<Field invalid={!!formErrors.contractDate}>
			<DatePicker
				class="w-full"
				positioning={{ placement: 'bottom-start', gutter: 6 }}
				bind:value={contractDate}
				min={contractDateMin}
				name="contract-date"
				disabled={submitting}
			>
				<DatePickerLabel>
					Contract date
					<FieldRequiredIndicator />
				</DatePickerLabel>
				<DatePickerField
							inputProps={{ onkeydown: blockLettersInDate, onpaste: blockLettersInPaste }}
					placeholder="Choose a date"
					clearLabel="Clear contract date"
					triggerLabel="Open calendar"
				/>
				{@render datePanel()}
			</DatePicker>
			{#if formErrors.contractDate}
				<FieldErrorText>{formErrors.contractDate}</FieldErrorText>
			{/if}
		</Field>

		<Field invalid={!!formErrors.totalAmount}>
			<FieldLabel>
				Contract value
				<FieldRequiredIndicator />
			</FieldLabel>
			<InputGroup>
				<InputGroupAddon align="inline">
					<InputGroupText>₹</InputGroupText>
				</InputGroupAddon>
				<InputGroupInput
					bind:value={totalAmountText}
					inputmode="decimal"
					placeholder="e.g. 1,45,000"
					aria-label="Contract value in rupees"
					aria-invalid={!!formErrors.totalAmount}
					disabled={submitting}
				/>
				<InputGroupAddon align="inline">
					<InputGroupText>INR</InputGroupText>
				</InputGroupAddon>
			</InputGroup>
			{#if formErrors.totalAmount}
				<FieldErrorText>{formErrors.totalAmount}</FieldErrorText>
			{:else}
				<FieldHelperText>The agreed total. It must be greater than zero.</FieldHelperText>
			{/if}
		</Field>

		<Field invalid={!!formErrors.advanceAmount}>
			<FieldLabel>
				Advance amount
				<span class="text-muted-foreground font-normal">(optional)</span>
			</FieldLabel>
			<InputGroup>
				<InputGroupAddon align="inline">
					<InputGroupText>₹</InputGroupText>
				</InputGroupAddon>
				<InputGroupInput
					bind:value={advanceAmountText}
					inputmode="decimal"
					placeholder="e.g. 25,000"
					aria-label="Advance amount in rupees"
					aria-invalid={!!formErrors.advanceAmount}
					disabled={submitting}
				/>
				<InputGroupAddon align="inline">
					<InputGroupText>INR</InputGroupText>
				</InputGroupAddon>
			</InputGroup>
			{#if formErrors.advanceAmount}
				<FieldErrorText>{formErrors.advanceAmount}</FieldErrorText>
			{:else}
				<FieldHelperText>Cannot be more than the contract value.</FieldHelperText>
			{/if}
		</Field>

		<Field class="sm:col-span-2">
			<FieldLabel>
				Payment terms
				<span class="text-muted-foreground font-normal">(optional)</span>
			</FieldLabel>
			<Input
				bind:value={paymentTerms}
				placeholder="e.g. 50% advance, 50% on completion"
				disabled={submitting}
			/>
		</Field>

		<Field invalid={!!formErrors.startDate}>
			<DatePicker
				class="w-full"
				positioning={{ placement: 'bottom-start', gutter: 6 }}
				bind:value={startDate}
				min={startDateMin}
				name="contract-start-date"
				disabled={submitting}
			>
				<DatePickerLabel>
					Start date
					<FieldRequiredIndicator />
				</DatePickerLabel>
				<DatePickerField
							inputProps={{ onkeydown: blockLettersInDate, onpaste: blockLettersInPaste }}
					placeholder="Choose a date"
					clearLabel="Clear start date"
					triggerLabel="Open calendar"
				/>
				{@render datePanel()}
			</DatePicker>
			{#if formErrors.startDate}
				<FieldErrorText>{formErrors.startDate}</FieldErrorText>
			{/if}
		</Field>

		<Field invalid={!!formErrors.expectedCompletionDate}>
			<DatePicker
				class="w-full"
				positioning={{ placement: 'bottom-start', gutter: 6 }}
				bind:value={expectedCompletionDate}
				min={completionMin}
				name="contract-completion-date"
				disabled={submitting}
			>
				<DatePickerLabel>
					Expected completion
					<FieldRequiredIndicator />
				</DatePickerLabel>
				<DatePickerField
							inputProps={{ onkeydown: blockLettersInDate, onpaste: blockLettersInPaste }}
					placeholder="Choose a date"
					clearLabel="Clear completion date"
					triggerLabel="Open calendar"
				/>
				{@render datePanel()}
			</DatePicker>
			{#if formErrors.expectedCompletionDate}
				<FieldErrorText>{formErrors.expectedCompletionDate}</FieldErrorText>
			{:else}
				<FieldHelperText>Must be on or after the start date.</FieldHelperText>
			{/if}
		</Field>

		<Field>
			<FieldLabel>
				Warranty period
				<span class="text-muted-foreground font-normal">(optional)</span>
			</FieldLabel>
			<Input
				bind:value={warrantyPeriod}
				placeholder="e.g. 6 months, 1 year"
				disabled={submitting}
			/>
		</Field>

		<Field>
			<FieldLabel>
				Cancellation policy
				<span class="text-muted-foreground font-normal">(optional)</span>
			</FieldLabel>
			<Input
				bind:value={cancellationPolicy}
				placeholder="e.g. 48-hour notice required"
				disabled={submitting}
			/>
		</Field>

		<Field class="sm:col-span-2">
			<FieldLabel>
				Terms and conditions
				<span class="text-muted-foreground font-normal">(optional)</span>
			</FieldLabel>
			<Textarea
				bind:value={termsAndConditions}
				rows={6}
				placeholder="Detailed terms, conditions and legal requirements."
				disabled={submitting}
			/>
			<FieldHelperText>Long terms are fine. They scroll in the contract view.</FieldHelperText>
		</Field>
	</div>

	<div class="border-hairline space-y-3 border-t p-4">
		<div>
			<h3 class="body-sm-strong text-ink">Contract documents</h3>
			<p class="caption text-muted-foreground mt-1">
				Optional drawings, specifications or signed pages. Up to {MAX_FILES} files, 25 MB each.
			</p>
		</div>

		{#if starting.attachments && starting.attachments.length > 0}
			<div class="border-hairline divide-hairline divide-y overflow-hidden rounded-md border">
				{#each starting.attachments as attachment, index (attachment.filePath || `${attachment.fileName}-${index}`)}
					{#if !removedAttachmentNames.includes(attachment.fileName)}
						<div class="flex items-center gap-3 px-3 py-2">
							<FileIcon class="text-muted-foreground shrink-0" size={18} aria-hidden="true" />
							<div class="min-w-0 flex-1">
								<p class="body-sm text-ink truncate">{attachment.fileName}</p>
								<p class="caption text-muted-foreground">{formatFileSize(attachment.size)}</p>
							</div>
							<Button
								type="button"
								variant="ghost"
								size="icon-sm"
								class="text-muted-foreground hover:text-danger-ink shrink-0"
								onclick={() => removeAttachment(attachment.fileName)}
								disabled={submitting}
								aria-label={`Remove ${attachment.fileName}`}
							>
								<TrashIcon aria-hidden="true" />
							</Button>
						</div>
					{/if}
				{/each}
			</div>
			{#if removedAttachmentNames.length > 0}
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="caption text-muted-foreground">
						{removedAttachmentNames.length}
						{removedAttachmentNames.length === 1 ? 'existing file' : 'existing files'} will be removed
						when you save.
					</p>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onclick={restoreAttachments}
						disabled={submitting}
					>
						Restore removed
					</Button>
				</div>
			{/if}
		{/if}

		{#if availableSlots > 0}
			<FileUpload
				accept={ACCEPTED_TYPES}
				maxFiles={availableSlots}
				maxFileSize={MAX_FILE_BYTES}
				bind:acceptedFiles={newFiles}
				onFileReject={handleFileReject}
				onFileAccept={() => {
					fileRejectError = '';
				}}
				disabled={submitting}
				class="w-full"
			>
				<FileUploadHiddenInput />
				<FileUploadLabel class="body-sm-strong">
					Add files
					<span class="text-muted-foreground font-normal">(optional)</span>
				</FileUploadLabel>
				<FileUploadDropzone class="min-h-24 gap-1 p-4">
					<PaperclipIcon class="text-muted-foreground" size={20} aria-hidden="true" />
					<div>
						<p class="body-sm-strong text-ink">Attach contract documents</p>
						<p class="caption text-muted-foreground">
							Images, PDF, Word, Excel, DWG or DXF · up to {availableSlots} · 25 MB each
						</p>
					</div>
				</FileUploadDropzone>
				<FileUploadItemGroup>
					<FileUploadItems />
				</FileUploadItemGroup>
			</FileUpload>
		{:else}
			<p class="caption text-muted-foreground">
				The 15-file limit is reached. Remove an existing file to add another.
			</p>
		{/if}

		{#if fileRejectError || formErrors.files}
			<p class="caption text-danger-ink" role="alert">{fileRejectError || formErrors.files}</p>
		{/if}
	</div>

	<footer class="border-hairline flex flex-wrap items-center justify-between gap-3 border-t p-4">
		<p class="caption text-muted-foreground">
			{#if mode === 'edit'}
				Saving resets this contract to draft; both parties sign again.
			{:else}
				This creates a draft. Both parties review and sign next.
			{/if}
		</p>
		<div class="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				variant="outline"
				class="btn-secondary"
				onclick={onCancel}
				disabled={submitting}
			>
				{cancelLabel}
			</Button>
			<Button
				type="submit"
				loading={submitting}
				loadingText={submittingLabel}
				disabled={submitting}
			>
				{effectiveSubmitLabel}
			</Button>
		</div>
	</footer>
</form>
