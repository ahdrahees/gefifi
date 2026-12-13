<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		FileUpload,
		FileUploadClearTrigger,
		FileUploadHiddenInput,
		FileUploadTrigger,
		type FileUploadFileRejectDetails
	} from '@moduix/svelte-tailwind/file-upload';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import {
		MicrophoneIcon,
		PaperclipIcon,
		PaperPlaneTiltIcon,
		PauseIcon,
		PlayIcon,
		XIcon
	} from 'phosphor-svelte';
	import AttachmentPreview from '$lib/components/attachments/AttachmentPreview.svelte';
	import { watchVirtualKeyboard } from '$lib/utils/virtualKeyboard';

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
	const HOLD_TO_SEND_MS = 450;
	const WAVE_BAR_COUNT = 300;
	const WAVE_SAMPLE_MS = 50;
	const ACCEPT =
		'image/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.dwg,.dxf';

	let text = $state('');
	let files = $state<File[]>([]);
	let fileError = $state('');
	let recordError = $state('');

	// --- Voice recording (MediaRecorder) ---
	let recorder: MediaRecorder | null = null;
	let stream: MediaStream | null = null;
	let audioContext: AudioContext | null = null;
	let analyser: AnalyserNode | null = null;
	let analyserData: Uint8Array<ArrayBuffer> | null = null;
	let chunks: Blob[] = [];
	let timer: ReturnType<typeof setInterval> | null = null;
	let sendOnStop = false;
	let isPreparing = $state(false);
	let isRecording = $state(false);
	let isPaused = $state(false);
	let isLocked = $state(false);
	let elapsed = $state(0);
	let waveCanvas: HTMLCanvasElement | undefined = $state();
	let waveHistory: number[] = Array.from({ length: WAVE_BAR_COUNT }, () => 0.08);
	let waveFrame: number | null = null;
	let lastWaveSampleAt = 0;
	let lastWaveLevel = 0.08;
	let meterActive = false;
	let levelSamples = 0;
	let maxPeak = 0;
	let recordedMs = 0;
	let segmentStartedAt = 0;
	let pressStartedAt = 0;
	let pointerHandledAt = 0;
	let holdActive = false;
	let holdPointerId = -1;
	let lockWhenReady = false;
	let captureRequestSeq = 0;
	let activeCaptureRequest = 0;
	let destroyed = false;
	let virtualKeyboard = $state(false);

	const hasMessage = $derived(text.trim().length > 0 || files.length > 0);
	const canSend = $derived(!disabled && hasMessage);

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

	function prepareAudioContext(): boolean {
		if (audioContext) return true;

		const AudioContextConstructor =
			window.AudioContext ??
			(window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioContextConstructor) return false;

		try {
			const context = new AudioContextConstructor();
			audioContext = context;
			void context
				.resume()
				.then(() => {
					if (audioContext === context) meterActive = true;
				})
				.catch(() => {});
			return true;
		} catch {
			audioContext = null;
			return false;
		}
	}

	function startLevelMeter(input: MediaStream): void {
		if (!audioContext) return;
		try {
			analyser = audioContext.createAnalyser();
			analyser.fftSize = 512;
			analyser.smoothingTimeConstant = 0.7;
			audioContext.createMediaStreamSource(input).connect(analyser);
			analyserData = new Uint8Array(analyser.fftSize);
		} catch {
			analyser = null;
			analyserData = null;
			meterActive = false;
		}
	}

	function resetWave(): void {
		if (waveFrame !== null) cancelAnimationFrame(waveFrame);
		waveFrame = null;
		waveHistory = Array.from({ length: WAVE_BAR_COUNT }, () => 0.08);
		lastWaveLevel = 0.08;
		lastWaveSampleAt = 0;

		if (typeof CanvasRenderingContext2D === 'undefined') return;
		const canvas = waveCanvas;
		const ctx = canvas?.getContext('2d');
		if (canvas && ctx) {
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.clearRect(0, 0, canvas.width, canvas.height);
		}
	}

	function stopLevelMeter(): void {
		void audioContext?.close().catch(() => {});
		audioContext = null;
		analyser = null;
		analyserData = null;
		meterActive = false;
		resetWave();
	}

	function sampleLevel(): void {
		if (!analyser || !analyserData) return;
		analyser.getByteTimeDomainData(analyserData);

		let peak = 0;
		for (const sample of analyserData) {
			peak = Math.max(peak, Math.abs(sample - 128) / 128);
		}

		maxPeak = Math.max(maxPeak, peak);
		levelSamples += 1;

		// Shape the meter like a voice waveform: lift quiet syllables and ease
		// between samples so the bars flow instead of jumping.
		const target = Math.max(0.08, Math.pow(peak, 0.65));
		lastWaveLevel = lastWaveLevel * 0.25 + target * 0.75;
		waveHistory = [...waveHistory.slice(1), lastWaveLevel];
		lastWaveSampleAt = performance.now();
	}

	/**
	 * Draw the scrolling recorder wave on a canvas. Sampling happens in the
	 * interval; this loop interpolates the scroll at 60fps so the bars glide
	 * instead of re-rendering a state array in discrete steps.
	 */
	function startWaveAnimation(): () => void {
		if (typeof CanvasRenderingContext2D === 'undefined') return () => {};
		const canvas = waveCanvas;
		if (!canvas) return () => {};
		const ctx = canvas.getContext('2d');
		if (!ctx) return () => {};

		const strokeColor = getComputedStyle(canvas).color || 'currentColor';

		const draw = (now: number) => {
			const width = canvas.clientWidth;
			const height = canvas.clientHeight;
			if (!width || !height) {
				waveFrame = requestAnimationFrame(draw);
				return;
			}

			const dpr = window.devicePixelRatio || 1;
			const pixelWidth = Math.round(width * dpr);
			const pixelHeight = Math.round(height * dpr);
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}

			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, width, height);
			ctx.strokeStyle = strokeColor;
			ctx.globalAlpha = 0.8;
			ctx.lineWidth = 2;
			ctx.lineCap = 'round';

			const step = 4;
			const visible = Math.min(waveHistory.length, Math.max(1, Math.floor((width - step) / step)));
			const fraction = lastWaveSampleAt
				? Math.min(1, Math.max(0, (now - lastWaveSampleAt) / WAVE_SAMPLE_MS))
				: 0;

			for (let index = 0; index < visible; index += 1) {
				const historyIndex = waveHistory.length - 1 - index;
				if (historyIndex < 0) break;
				const level = waveHistory[historyIndex] ?? 0.08;
				const barHeight = Math.max(2, level * (height - 2));
				const x = width - step - (index + fraction) * step;
				if (x < -step) break;
				const y = (height - barHeight) / 2;
				ctx.beginPath();
				ctx.moveTo(x, y);
				ctx.lineTo(x, y + barHeight);
				ctx.stroke();
			}

			waveFrame = requestAnimationFrame(draw);
		};

		waveFrame = requestAnimationFrame(draw);
		return () => {
			if (waveFrame !== null) cancelAnimationFrame(waveFrame);
			waveFrame = null;
		};
	}

	function currentRecordedMs(): number {
		if (!isRecording) return recordedMs;
		return recordedMs + (isPaused ? 0 : Math.max(0, Date.now() - segmentStartedAt));
	}

	async function startRecording(): Promise<void> {
		recordError = '';
		if (disabled || isPreparing || isRecording) return;

		if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
			recordError = 'Voice recording is not supported in this browser.';
			return;
		}

		const requestId = ++captureRequestSeq;
		activeCaptureRequest = requestId;
		isPreparing = true;
		// Create/resume the audio context inside the original pointer gesture so
		// mobile browsers keep the live waveform running after permission resolves.
		prepareAudioContext();
		try {
			const nextStream = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (destroyed || activeCaptureRequest !== requestId) {
				nextStream.getTracks().forEach((track) => track.stop());
				return;
			}
			stream = nextStream;
			const mimeType = pickMimeType();
			recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
			chunks = [];
			sendOnStop = false;
			isPaused = false;
			resetWave();
			maxPeak = 0;
			levelSamples = 0;
			recordedMs = 0;
			segmentStartedAt = 0;

			recorder.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};

			recorder.onerror = () => {
				clearRecordingTimer();
				stopLevelMeter();
				isRecording = false;
				elapsed = 0;
				recordError = 'Recording stopped unexpectedly. Try again.';
				recorder = null;
				sendOnStop = false;
				stopTracks();
			};

			recorder.onstop = () => {
				if (!isPaused && segmentStartedAt) {
					recordedMs += Date.now() - segmentStartedAt;
				}
				const duration = Math.max(1, Math.round(recordedMs / 1000));
				const mimeType = recorder?.mimeType || chunks[0]?.type || 'audio/webm';
				const blob = new Blob(chunks, { type: mimeType });
				const shouldSend = sendOnStop && blob.size > 0;
				// Only reject when the meter actually ran, so a browser without
				// Web Audio or a throttled tab does not block every recording.
				const capturedSound = !meterActive || levelSamples < 5 || maxPeak >= 0.008;

				clearRecordingTimer();
				stopLevelMeter();
				chunks = [];
				recorder = null;
				activeCaptureRequest = 0;
				stopTracks();

				if (destroyed) return;

				isRecording = false;
				isPaused = false;
				isLocked = false;
				elapsed = 0;
				recordedMs = 0;
				segmentStartedAt = 0;
				lockWhenReady = false;
				sendOnStop = false;

				if (shouldSend && capturedSound) {
					onvoicesend?.({ blob, duration });
				} else if (sendOnStop && !capturedSound) {
					recordError = 'No sound was captured. Check your microphone and try again.';
				} else if (sendOnStop) {
					recordError = 'No audio was captured. Check your microphone and try again.';
				}
			};

			recorder.start(500);
			segmentStartedAt = Date.now();
			isRecording = true;
			isPaused = false;
			isLocked = lockWhenReady;
			lockWhenReady = false;
			startLevelMeter(stream);
			timer = setInterval(() => {
				elapsed = Math.floor(currentRecordedMs() / 1000);
				if (!isPaused) sampleLevel();
				if (elapsed >= MAX_RECORDING_SECONDS) {
					finishRecording(true);
				}
			}, WAVE_SAMPLE_MS);
		} catch (error: unknown) {
			if (activeCaptureRequest !== requestId) return;
			activeCaptureRequest = 0;
			console.error('Could not start voice recording:', error);
			recordError =
				error instanceof DOMException && error.name === 'NotAllowedError'
					? 'Microphone permission was denied. Allow it in your browser settings.'
					: 'Could not start recording. Check that a microphone is connected.';
			lockWhenReady = false;
			stopTracks();
			stopLevelMeter();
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
		stopLevelMeter();
		isRecording = false;
		isPaused = false;
		isLocked = false;
		elapsed = 0;
		recordedMs = 0;
		segmentStartedAt = 0;
		lockWhenReady = false;
		activeCaptureRequest = 0;
		sendOnStop = false;
		stopTracks();
	}

	function cancelRecording(): void {
		activeCaptureRequest = 0;
		sendOnStop = false;
		if (recorder && recorder.state !== 'inactive') {
			recorder.stop();
			return;
		}
		finishRecording(false);
	}

	function togglePause(): void {
		if (!recorder || !isRecording) return;
		try {
			if (isPaused) {
				recorder.resume();
				segmentStartedAt = Date.now();
				isPaused = false;
			} else {
				recorder.pause();
				recordedMs += Date.now() - segmentStartedAt;
				isPaused = true;
			}
		} catch {
			recordError = 'Pause is not supported in this browser.';
		}
	}

	function handleVoicePointerDown(event: PointerEvent): void {
		if (disabled || isPreparing || isRecording || hasMessage) return;
		event.preventDefault();
		const target = event.currentTarget as HTMLElement | null;
		try {
			if (event.pointerId != null) target?.setPointerCapture?.(event.pointerId);
		} catch {
			// Synthetic pointers and some browsers can reject capture; the window
			// pointerup listener still completes the gesture.
		}
		pointerHandledAt = Date.now();
		pressStartedAt = Date.now();
		holdActive = true;
		holdPointerId = event.pointerId;
		lockWhenReady = false;
		void startRecording();
	}

	function handleWindowPointerUp(event: PointerEvent): void {
		if (!holdActive || event.pointerId !== holdPointerId) return;
		holdActive = false;
		pointerHandledAt = Date.now();
		if (isPreparing) {
			// The permission prompt can outlast the gesture. Keep the recording
			// open for review instead of sending a fragment.
			lockWhenReady = true;
			return;
		}
		if (!isRecording || isLocked) return;
		if (Date.now() - pressStartedAt >= HOLD_TO_SEND_MS) {
			finishRecording(true);
		} else {
			isLocked = true;
		}
	}

	function handleWindowPointerCancel(event: PointerEvent): void {
		if (!holdActive || event.pointerId !== holdPointerId) return;
		holdActive = false;
		pointerHandledAt = Date.now();
		if (isPreparing) {
			lockWhenReady = true;
		} else if (isRecording && !isLocked) {
			cancelRecording();
		}
	}

	function handleVoiceClick(event: MouseEvent): void {
		// Pointer down/up already handled the gesture.
		if (event.detail > 0) return;
		if (Date.now() - pointerHandledAt < 500) return;
		if (disabled || isPreparing || isRecording || hasMessage) return;
		pressStartedAt = Date.now();
		lockWhenReady = true;
		void startRecording();
	}

	function submit(): void {
		if (!canSend) return;
		onsend?.({ text: text.trim(), files: [...files] });
		text = '';
		files = [];
		fileError = '';
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		// On a phone or tablet the on-screen keyboard's Enter adds a line;
		// the explicit send button submits.
		if (virtualKeyboard) return;
		event.preventDefault();
		submit();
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

	function formatClock(seconds: number): string {
		const minutes = Math.floor(seconds / 60);
		const rest = seconds % 60;
		return `${minutes}:${String(rest).padStart(2, '0')}`;
	}

	onMount(() => {
		const unwatch = watchVirtualKeyboard((value) => (virtualKeyboard = value));
		window.addEventListener('pointerup', handleWindowPointerUp);
		window.addEventListener('pointercancel', handleWindowPointerCancel);
		return () => {
			unwatch();
			window.removeEventListener('pointerup', handleWindowPointerUp);
			window.removeEventListener('pointercancel', handleWindowPointerCancel);
		};
	});

	$effect(() => {
		if (!isRecording || isPaused || !waveCanvas) return;
		return startWaveAnimation();
	});

	onDestroy(() => {
		destroyed = true;
		sendOnStop = false;
		holdActive = false;
		activeCaptureRequest = 0;
		clearRecordingTimer();
		stopLevelMeter();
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

<footer
	class="border-hairline bg-surface flex-none border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
>
	{#if isRecording}
		<div
			class="border-hairline bg-surface-subtle flex items-center gap-2 rounded-md border px-2 py-1.5"
		>
			<span
				class="bg-danger-ink size-2.5 shrink-0 rounded-full"
				class:animate-pulse={!isPaused}
				class:animate-none={isPaused}
				aria-hidden="true"
			></span>
			<span class="sr-only" role="status" aria-live="polite">
				{isPaused ? 'Recording paused' : 'Recording'}
			</span>
			<span
				class="data-value shrink-0 tabular-nums"
				class:text-danger-ink={!isPaused}
				class:text-muted-foreground={isPaused}
			>
				{formatClock(elapsed)}
			</span>

			<div class="min-w-0 flex-1" class:opacity-50={isPaused}>
				<canvas
					bind:this={waveCanvas}
					class="text-danger-ink block h-8 w-full [mask-image:linear-gradient(to_right,transparent,black_8%,black_100%)]"
					aria-hidden="true"
				></canvas>
			</div>

			{#if isLocked}
				<div class="flex shrink-0 items-center gap-0.5">
					<Button
						variant="ghost"
						size="icon-sm"
						class="text-danger-ink"
						aria-label="Discard recording"
						title="Discard recording"
						onclick={cancelRecording}
					>
						<XIcon aria-hidden="true" />
					</Button>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={isPaused ? 'Resume recording' : 'Pause recording'}
						title={isPaused ? 'Resume recording' : 'Pause recording'}
						onclick={togglePause}
					>
						{#if isPaused}
							<PlayIcon weight="fill" aria-hidden="true" />
						{:else}
							<PauseIcon weight="fill" aria-hidden="true" />
						{/if}
					</Button>
					<Button
						size="icon-sm"
						aria-label="Send voice message"
						title="Send voice message"
						onclick={() => finishRecording(true)}
					>
						<PaperPlaneTiltIcon aria-hidden="true" />
					</Button>
				</div>
			{:else}
				<span class="caption text-danger-ink/70 shrink-0">Release to send</span>
			{/if}
		</div>
	{:else}
		<FileUpload
			class="flex w-full flex-col items-stretch gap-3"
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

			{#if files.length > 0}
				<div class="space-y-1.5">
					<div class="flex items-center justify-between gap-2">
						<span class="eyebrow-mono">
							{files.length} file{files.length === 1 ? '' : 's'} attached
						</span>
						<FileUploadClearTrigger>
							{#snippet asChild(props)}
								<Button {...props()} variant="link" size="xs" class="caption h-auto p-0">
									Clear all
								</Button>
							{/snippet}
						</FileUploadClearTrigger>
					</div>
					<AttachmentPreview variant="chips" />
				</div>
			{/if}

			<div class="flex items-end gap-2">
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
					{#if hasMessage}
						<Button size="icon-md" aria-label="Send message" disabled={!canSend} onclick={submit}>
							<PaperPlaneTiltIcon aria-hidden="true" />
						</Button>
					{:else}
						<Button
							size="icon-md"
							class="touch-none select-none"
							aria-label="Hold to record and send, tap to review"
							title="Hold to record and send; tap to record and review"
							{disabled}
							onpointerdown={handleVoicePointerDown}
							onclick={handleVoiceClick}
							oncontextmenu={(event) => event.preventDefault()}
						>
							{#if isPreparing}
								<Spinner size="xs" decorative />
							{:else}
								<MicrophoneIcon aria-hidden="true" />
							{/if}
						</Button>
					{/if}
				</div>
			</div>
		</FileUpload>
	{/if}

	{#if fileError}
		<p class="caption text-danger-ink mt-2" role="alert">{fileError}</p>
	{/if}
	{#if recordError}
		<p class="caption text-danger-ink mt-2" role="alert">{recordError}</p>
	{/if}

	<p class="caption text-muted-foreground mt-1.5 hidden sm:block">
		{#if virtualKeyboard}
			Tap send to send · Enter for a new line
		{:else}
			Enter to send · Shift + Enter for a new line
		{/if}
	</p>
</footer>
