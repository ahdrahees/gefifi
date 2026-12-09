<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		FileUpload,
		FileUploadHiddenInput,
		FileUploadTrigger,
		type FileUploadFileRejectDetails
	} from '@moduix/svelte-tailwind/file-upload';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import { Tooltip, TooltipPanel, TooltipTrigger } from '@moduix/svelte-tailwind/tooltip';
	import {
		MicrophoneIcon,
		PaperclipIcon,
		PaperPlaneTiltIcon,
		StopIcon,
		XIcon
	} from 'phosphor-svelte';
	import { formatFileSize } from '$lib/format';

	interface Props {
		otherName?: string;
		disabled?: boolean;
		onsend?: (draft: { text: string; files: File[] }) => void;
		onvoicesend?: (draft: { blob: Blob; duration: number }) => void;
	}

	let { otherName = 'this conversation', disabled = false, onsend, onvoicesend }: Props = $props();

	const MAX_FILES = 5;
	const MAX_FILE_BYTES = 30 * 1024 * 1024;
	const MAX_RECORDING_SECONDS = 180;
	const ACCEPT =
		'image/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.dwg,.dxf';

	let text = $state('');
	let files = $state<File[]>([]);
	let fileError = $state('');
	let recordError = $state('');

	// --- Voice recording (MediaRecorder) ---
	let recorder: MediaRecorder | null = null;
	let stream: MediaStream | null = null;
	let chunks: Blob[] = [];
	let timer: ReturnType<typeof setInterval> | null = null;
	let startedAt = 0;
	let sendOnStop = false;
	let isPreparing = $state(false);
	let isRecording = $state(false);
	let elapsed = $state(0);
	let destroyed = false;

	const canSend = $derived(!disabled && (text.trim().length > 0 || files.length > 0));

	function pickMimeType(): string {
		if (typeof MediaRecorder === 'undefined') return '';
		const candidates = [
			'audio/webm;codecs=opus',
			'audio/webm',
			'audio/ogg;codecs=opus',
			'audio/mp4'
		];
		return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
	}

	function clearRecordingTimer(): void {
		if (timer) {
			clearInterval(timer);
			timer = null;
		}
	}

	function stopTracks(): void {
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
	}

	async function startRecording(): Promise<void> {
		recordError = '';
		if (disabled) return;

		if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
			recordError = 'Voice recording is not supported in this browser.';
			return;
		}

		isPreparing = true;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (destroyed) {
				stopTracks();
				return;
			}
			const mimeType = pickMimeType();
			recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
			chunks = [];
			sendOnStop = false;

			recorder.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};

			recorder.onstop = () => {
				const duration = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
				const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
				const shouldSend = sendOnStop && blob.size > 0;

				clearRecordingTimer();
				chunks = [];
				recorder = null;
				stopTracks();

				if (destroyed) return;

				isRecording = false;
				elapsed = 0;

				if (shouldSend) {
					onvoicesend?.({ blob, duration });
				}
			};

			recorder.start(500);
			startedAt = Date.now();
			elapsed = 0;
			isRecording = true;
			timer = setInterval(() => {
				elapsed = Math.floor((Date.now() - startedAt) / 1000);
				if (elapsed >= MAX_RECORDING_SECONDS) {
					finishRecording(true);
				}
			}, 250);
		} catch (error: unknown) {
			console.error('Could not start voice recording:', error);
			recordError =
				error instanceof DOMException && error.name === 'NotAllowedError'
					? 'Microphone permission was denied. Allow it in your browser settings.'
					: 'Could not start recording. Check that a microphone is connected.';
			stopTracks();
		} finally {
			isPreparing = false;
		}
	}

	function finishRecording(send: boolean): void {
		sendOnStop = send;
		if (recorder && recorder.state !== 'inactive') {
			recorder.stop();
			return;
		}
		// Nothing was captured; reset the UI.
		clearRecordingTimer();
		isRecording = false;
		elapsed = 0;
		stopTracks();
	}

	function cancelRecording(): void {
		finishRecording(false);
	}

	function submit(): void {
		if (!canSend) return;
		onsend?.({ text: text.trim(), files: [...files] });
		text = '';
		files = [];
		fileError = '';
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			submit();
		}
	}

	function handleReject(details: FileUploadFileRejectDetails): void {
		const rejection = details.files[0];
		const errors = rejection?.errors ?? [];
		if (errors.includes('TOO_MANY_FILES')) {
			fileError = `Attach up to ${MAX_FILES} files per message.`;
		} else if (errors.includes('FILE_TOO_LARGE')) {
			fileError = `Each file must be 30 MB or smaller.`;
		} else if (errors.includes('FILE_INVALID_TYPE')) {
			fileError = 'Use images, PDF, Word, Excel, DWG, or DXF files.';
		} else {
			fileError = 'That file could not be attached.';
		}
	}

	function removeFile(index: number): void {
		files = files.filter((_, currentIndex) => currentIndex !== index);
		fileError = '';
	}

	function formatClock(seconds: number): string {
		const minutes = Math.floor(seconds / 60);
		const rest = seconds % 60;
		return `${minutes}:${String(rest).padStart(2, '0')}`;
	}

	onDestroy(() => {
		destroyed = true;
		sendOnStop = false;
		clearRecordingTimer();
		if (recorder && recorder.state !== 'inactive') {
			try {
				recorder.stop();
			} catch {
				// The recorder may already be shutting down.
			}
		}
		recorder = null;
		chunks = [];
		stopTracks();
	});
</script>

<footer class="border-hairline bg-surface flex-none border-t p-3">
	{#if files.length > 0 && !isRecording}
		<div class="mb-2 space-y-1">
			<div class="flex items-center justify-between gap-2">
				<span class="eyebrow-mono">
					{files.length} file{files.length === 1 ? '' : 's'} attached
				</span>
				<Button
					variant="link"
					size="xs"
					class="caption h-auto p-0"
					onclick={() => {
						files = [];
						fileError = '';
					}}
				>
					Clear all
				</Button>
			</div>
			<ul class="flex flex-wrap gap-1.5">
				{#each files as file, index (`${file.name}-${file.size}-${file.lastModified}-${index}`)}
					<li
						class="border-hairline bg-surface-subtle flex max-w-full items-center gap-1.5 rounded-md border py-1 ps-2 pe-1"
					>
						<span class="body-sm min-w-0 truncate" title={file.name}>{file.name}</span>
						<span class="data-value text-muted-foreground shrink-0">
							{formatFileSize(file.size)}
						</span>
						<Button
							variant="ghost"
							size="icon-sm"
							class="size-5 shrink-0"
							aria-label={`Remove ${file.name}`}
							onclick={() => removeFile(index)}
						>
							<XIcon size={12} aria-hidden="true" />
						</Button>
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if isRecording}
		<div
			class="border-danger-border bg-danger-soft flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
			role="status"
			aria-live="polite"
		>
			<span class="bg-danger-ink size-2.5 shrink-0 animate-pulse rounded-full" aria-hidden="true"
			></span>
			<div class="min-w-0 flex-1">
				<p class="body-sm-strong text-danger-ink">
					Recording {formatClock(elapsed)}
					<span class="caption font-normal">/ {formatClock(MAX_RECORDING_SECONDS)}</span>
				</p>
				<p class="caption text-danger-ink/80">Tap send to stop and attach the voice note.</p>
			</div>
			<Button variant="outline" size="sm" class="btn-secondary" onclick={cancelRecording}>
				<XIcon aria-hidden="true" />
				Cancel
			</Button>
			<Button size="sm" onclick={() => finishRecording(true)}>
				<StopIcon weight="fill" aria-hidden="true" />
				Send
			</Button>
		</div>
	{:else}
		<div class="flex items-end gap-2">
			<FileUpload
				class="w-auto shrink-0"
				accept={ACCEPT}
				maxFiles={MAX_FILES}
				maxFileSize={MAX_FILE_BYTES}
				bind:acceptedFiles={files}
				onFileReject={handleReject}
				onFileAccept={() => {
					fileError = '';
				}}
				disabled={disabled || isPreparing}
			>
				<FileUploadHiddenInput />
				<FileUploadTrigger>
					{#snippet asChild(props)}
						<Button
							{...props()}
							variant="ghost"
							size="icon-sm"
							class="text-muted-foreground"
							aria-label="Attach photos or documents"
							title="Attach photos or documents"
							{disabled}
						>
							<PaperclipIcon aria-hidden="true" />
						</Button>
					{/snippet}
				</FileUploadTrigger>
			</FileUpload>

			<Textarea
				bind:value={text}
				onkeydown={handleKeydown}
				rows={2}
				placeholder={`Message ${otherName}…`}
				aria-label={`Message ${otherName}`}
				class="min-h-10 flex-1 resize-none"
				{disabled}
			/>

			<div class="flex flex-none items-center gap-1">
				<Tooltip positioning={{ placement: 'top', gutter: 6 }}>
					<TooltipTrigger>
						{#snippet asChild(props)}
							<Button
								{...props()}
								variant="ghost"
								size="icon-sm"
								class="text-muted-foreground"
								aria-label="Record a voice message"
								disabled={disabled || isPreparing}
								onclick={() => void startRecording()}
							>
								{#if isPreparing}
									<Spinner size="xs" decorative />
								{:else}
									<MicrophoneIcon aria-hidden="true" />
								{/if}
							</Button>
						{/snippet}
					</TooltipTrigger>
					<TooltipPanel>Record a voice message</TooltipPanel>
				</Tooltip>

				<Button size="icon-md" aria-label="Send message" disabled={!canSend} onclick={submit}>
					<PaperPlaneTiltIcon aria-hidden="true" />
				</Button>
			</div>
		</div>
	{/if}

	{#if fileError}
		<p class="caption text-danger-ink mt-2" role="alert">{fileError}</p>
	{/if}
	{#if recordError}
		<p class="caption text-danger-ink mt-2" role="alert">{recordError}</p>
	{/if}

	<p class="caption text-muted-foreground mt-1.5 hidden sm:block">
		Enter to send · Shift + Enter for a new line
	</p>
</footer>
