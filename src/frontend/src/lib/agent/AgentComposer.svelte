<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		FileUpload,
		FileUploadHiddenInput,
		FileUploadTrigger
	} from '@moduix/svelte-tailwind/file-upload';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import {
		MicrophoneIcon,
		PaperclipIcon,
		PaperPlaneRightIcon,
		SpinnerGapIcon,
		StopIcon,
		XIcon
	} from 'phosphor-svelte';
	import type { AgentContext } from '$lib/agent/types';
	import { agentUi } from '$lib/agent/agentUi.svelte';
	import AttachmentPreview from '$lib/components/attachments/AttachmentPreview.svelte';
	import {
		createDictation,
		dictationErrorMessage,
		type DictationFailure
	} from '$lib/agent/dictation.svelte';
	import { watchVirtualKeyboard } from '$lib/utils/virtualKeyboard';

	interface Props {
		disabled?: boolean;
		placeholder?: string;
		context?: AgentContext;
		/** Identifies the chat/session; a change cancels an in-flight dictation. */
		dictationScope?: string;
		onsubmit: (detail: { message: string; files: File[] }) => void | Promise<void>;
	}

	let {
		disabled = false,
		placeholder = 'Ask Gefifi about your project…',
		context,
		dictationScope = '',
		onsubmit
	}: Props = $props();

	const ACCEPTED_FILE_TYPES = '.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.dwg,.dxf';

	// A small reactive model keeps the composer's editable state together and
	// lets the prefill effect hand text to the textarea without a binding loop.
	class ComposerState {
		message = $state('');
		files = $state<File[]>([]);
		sending = $state(false);
		textarea = $state<HTMLTextAreaElement | null>(null);
	}

	const composer = new ComposerState();
	const scope = $derived(dictationScope || page.url.pathname);

	const dictation = createDictation({
		getScope: () => scope,
		isBlocked: () => disabled || composer.sending,
		getDraft: () => composer.message,
		setDraft: (draft) => {
			composer.message = draft;
		},
		getTextarea: () => composer.textarea,
		onError: showDictationError
	});

	const canSend = $derived(
		!disabled && !composer.sending && !dictation.isActive && composer.message.trim().length > 0
	);
	const attachmentsDisabled = $derived(disabled || composer.sending);

	$effect(() => {
		dictation.syncState();
	});

	let virtualKeyboard = $state(false);
	onDestroy(() => dictation.destroy());
	onMount(() => watchVirtualKeyboard((value) => (virtualKeyboard = value)));

	function showDictationError(failure: DictationFailure) {
		if (failure.code === 'unsupported') {
			toast.error("Dictation isn't supported in this browser", {
				description: 'Use a browser with microphone recording, or type your message.'
			});
			return;
		}

		if (failure.code === 'transcription' && failure.status === 503) {
			toast.error("Dictation isn't configured", {
				description:
					"Voice dictation isn't available in this workspace yet. Type your message instead."
			});
			return;
		}

		toast.error(
			failure.code === 'transcription' ? "Couldn't transcribe dictation" : 'Microphone unavailable',
			{ description: dictationErrorMessage(failure) }
		);
	}

	async function focusInput() {
		await tick();
		composer.textarea?.focus();
	}

	// The parent can hand the composer a suggestion without sending it.
	$effect(() => {
		const prefill = agentUi.prefill;
		if (!prefill) return;
		composer.message = prefill;
		agentUi.prefill = '';
	});

	async function handleSubmit() {
		const text = composer.message.trim();
		if (!text || disabled || composer.sending || dictation.isActive) return;

		composer.sending = true;
		try {
			await onsubmit({ message: text, files: [...composer.files] });
			composer.message = '';
			composer.files = [];
		} catch (error) {
			// Keep the text and files so the user can retry without retyping.
			toast.error('Could not send that message', {
				description:
					error instanceof Error ? error.message : 'Something went wrong. Please try again.'
			});
		} finally {
			composer.sending = false;
			await focusInput();
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		// Mobile keyboards use Enter for a new line; only the send button submits.
		if (virtualKeyboard) return;
		event.preventDefault();
		void handleSubmit();
	}
</script>

<div class="flex flex-col gap-1">
	<FileUpload
		class="border-hairline bg-surface focus-within:border-mint focus-within:ring-mint/25 flex w-full flex-col items-stretch gap-0 rounded-lg border transition-[border-color,box-shadow] focus-within:ring-2"
		accept={ACCEPTED_FILE_TYPES}
		maxFiles={5}
		bind:acceptedFiles={composer.files}
		disabled={attachmentsDisabled}
	>
		<FileUploadHiddenInput />

		<Textarea
			bind:ref={composer.textarea}
			bind:value={composer.message}
			rows={2}
			{placeholder}
			disabled={disabled || composer.sending}
			onkeydown={handleKeydown}
			aria-label="Message to Gefifi"
			class="min-h-16 resize-none border-0 bg-transparent px-3 py-2 focus-visible:border-0 focus-visible:outline-none"
		/>

		{#if composer.files.length > 0}
			<AttachmentPreview variant="chips" class="px-2 pb-2" />
		{/if}

		<div class="border-hairline flex items-center justify-between gap-2 border-t px-2 py-1.5">
			<div class="flex min-w-0 items-center gap-1">
				<FileUploadTrigger>
					{#snippet asChild(props)}
						<Button
							{...props()}
							type="button"
							variant="ghost"
							size="icon-sm"
							disabled={attachmentsDisabled}
							aria-label="Attach files"
						>
							<PaperclipIcon aria-hidden="true" />
						</Button>
					{/snippet}
				</FileUploadTrigger>

				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					class={[
						'touch-none select-none',
						dictation.isRecording
							? 'text-danger-ink bg-danger-soft hover:bg-danger-soft/80 hover:text-danger-ink'
							: ''
					]}
					disabled={disabled || composer.sending || dictation.isTranscribing}
					aria-label={dictation.label}
					aria-pressed={dictation.isRecording}
					aria-busy={dictation.isStarting || dictation.isTranscribing}
					title={dictation.hint}
					onpointerdown={dictation.handlePointerDown}
					onpointerup={dictation.handlePointerUp}
					onpointercancel={dictation.handlePointerCancel}
					onkeydown={dictation.handleKeydown}
					onclick={dictation.handleClick}
				>
					{#if dictation.isStarting || dictation.isTranscribing}
						<SpinnerGapIcon
							class="size-4 animate-spin motion-reduce:animate-none"
							aria-hidden="true"
						/>
					{:else if dictation.isRecording}
						<StopIcon weight="fill" aria-hidden="true" />
					{:else}
						<MicrophoneIcon aria-hidden="true" />
					{/if}
				</Button>

				{#if dictation.isRecording}
					<span class="data-value text-danger-ink shrink-0 tabular-nums" aria-hidden="true">
						{dictation.elapsedLabel}
					</span>
				{/if}

				{#if dictation.isStarting || dictation.isRecording}
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						class="text-muted-foreground hover:text-danger-ink"
						onclick={() => dictation.cancel()}
						aria-label="Cancel dictation"
						title="Cancel dictation"
					>
						<XIcon aria-hidden="true" />
					</Button>
				{/if}
			</div>

			<Button
				size="icon-sm"
				onclick={handleSubmit}
				disabled={!canSend}
				loading={composer.sending}
				aria-label="Send message"
			>
				<PaperPlaneRightIcon aria-hidden="true" />
			</Button>
		</div>
	</FileUpload>

	<span class="sr-only" aria-live="polite">{dictation.announcement}</span>

	<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
		<p class="caption text-muted-foreground hidden sm:block">
			{#if virtualKeyboard}
				Tap send to submit · Enter for a new line
			{:else}
				Enter to send · Shift + Enter for a new line
			{/if}
		</p>
		{#if context && context.surface !== 'home' && context.title?.trim()}
			<p class="caption text-muted-foreground min-w-0 truncate">
				Context: {context.title.trim()}
			</p>
		{/if}
	</div>
</div>
