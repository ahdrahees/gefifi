<script lang="ts">
	import { slide } from 'svelte/transition';
	import { page } from '$app/state';
	import { onMount, onDestroy, tick } from 'svelte';
	import { authState } from '$lib/states/auth.svelte';
	import { API_BASE_URL } from '$lib/config';

	// --- PROPS ---
	let {
		isSending = false,
		onSubmit,
		noTopBorder = false,
		dictationScope = ''
	}: {
		isSending?: boolean;
		onSubmit?: (detail: { message: string; files: File[] }) => void;
		noTopBorder?: boolean;
		dictationScope?: string;
	} = $props();
	const MAX_FILES = 10;
	// Allowed file extensions
	const ALLOWED_EXTENSIONS = [
		'jpg',
		'jpeg',
		'png',
		'gif',
		'webp',
		'svg',
		'pdf',
		'doc',
		'docx',
		'xls',
		'xlsx',
		'dwg',
		'dxf'
	];

	// --- INTERNAL STATE ---
	let value = $state('');
	let textarea: HTMLTextAreaElement | undefined = $state();
	let fileInput: HTMLInputElement | undefined = $state();
	let selectedFiles: File[] = $state([]);
	let fileError = $state('');
	let isValidatingFiles = $state(false);
	const previewUrls = new WeakMap<File, string>();

	// --- DICTATION STATE ---
	type DictationStatus = 'idle' | 'starting' | 'recording' | 'transcribing';
	const DICTATION_LONG_PRESS_MS = 350;
	const DICTATION_MAX_MS = 120_000;

	let dictationStatus = $state<DictationStatus>('idle');
	let dictationError = $state('');
	let dictationElapsed = $state(0);
	let isDictationStarting = $derived(dictationStatus === 'starting');
	let isDictationRecording = $derived(dictationStatus === 'recording');
	let isDictationTranscribing = $derived(dictationStatus === 'transcribing');
	let isDictationSpinning = $derived(isDictationStarting || isDictationTranscribing);
	let isDictationActive = $derived(dictationStatus !== 'idle');
	let dictationLabel = $derived.by(() => {
		if (isDictationRecording) return 'Stop dictation';
		if (isDictationStarting) return 'Requesting microphone…';
		if (isDictationTranscribing) return 'Transcribing dictation';
		return 'Hold to dictate, tap to lock';
	});
	let dictationTitle = $derived.by(() => {
		if (isDictationRecording) return 'Stop dictation';
		if (isDictationStarting) return 'Requesting microphone…';
		if (isDictationTranscribing) return 'Transcribing…';
		return 'Hold to dictate, tap to lock';
	});

	// Dictation is scoped to the chat open when recording started. Tests can
	// override the scope with `dictationScope`; otherwise the route is used.
	let currentDictationScope = $derived(dictationScope || page.url.pathname);
	let capturedDictationScope = '';

	// Abandon an in-flight capture if the user switches chats. Transcribing
	// responses are checked separately right before insertion.
	$effect(() => {
		const scope = currentDictationScope;
		if (!capturedDictationScope || scope === capturedDictationScope) return;
		if (dictationStatus === 'starting' || dictationStatus === 'recording') {
			cancelDictation();
		}
	});

	let mediaRecorder: MediaRecorder | null = null;
	let mediaStream: MediaStream | null = null;
	let audioChunks: Blob[] = [];
	let recordingStartedAt = 0;
	let pressStartedAt = 0;
	let isLatched = false;
	let captureRequestSeq = 0;
	let activeCaptureRequestId = 0;
	let releaseIntent: 'latch' | 'stop' | null = null;
	let elapsedTimer: ReturnType<typeof setInterval> | null = null;
	let autoStopTimer: ReturnType<typeof setTimeout> | null = null;
	let lastKeyboardActivationAt = 0;
	let lastPointerActivationAt = 0;
	let caretStart = 0;
	let caretEnd = 0;

	// --- DICTATION WAVEFORM (variant 02) ---
	const WAVE_BAR_COUNT = 44;
	const WAVE_BAR_INDEXES = Array.from({ length: WAVE_BAR_COUNT }, (_, i) => i);
	const WAVE_BAR_HEIGHT = 30;

	let waveEl: HTMLDivElement | undefined = $state();
	let waveFallback = $state(false);
	let isWaveformVisible = $derived(isDictationRecording || isDictationTranscribing);

	let audioContext: AudioContext | null = null;
	let analyserNode: AnalyserNode | null = null;
	let analyserSource: MediaStreamAudioSourceNode | null = null;
	let analyserData: Uint8Array<ArrayBuffer> | null = null;
	let waveFrame: number | null = null;
	let audioLevel = 0;

	// --- HELPERS ---
	function getFileIcon(fileName: string): string {
		const extension = fileName.split('.').pop()?.toLowerCase() || '';
		if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(extension)) return '🖼️';
		if (extension === 'pdf') return '📄';
		if (['doc', 'docx'].includes(extension)) return '📝';
		if (['xls', 'xlsx'].includes(extension)) return '📊';
		if (['dwg', 'dxf'].includes(extension)) return '📐';
		return '📁';
	}

	function shouldShowThumbnail(file: File): boolean {
		return file.type.startsWith('image/');
	}

	function createFilePreviewUrl(file: File): string {
		let url = previewUrls.get(file);
		if (!url) {
			url = URL.createObjectURL(file);
			previewUrls.set(file, url);
		}
		return url;
	}

	// function formatBytes(bytes: number): string {
	// 	if (bytes === 0) return '0 Bytes';
	// 	const k = 1024;
	// 	const sizes = ['Bytes', 'KB', 'MB', 'GB'];
	// 	const i = Math.floor(Math.log(bytes) / Math.log(k));
	// 	return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
	// }

	function validateFile(file: File): boolean {
		const ext = file.name.split('.').pop()?.toLowerCase() || '';
		return ALLOWED_EXTENSIONS.includes(ext);
	}

	async function hasUsableImageSize(file: File): Promise<boolean> {
		if (!file.type.startsWith('image/')) return true;
		const url = URL.createObjectURL(file);
		try {
			const image = await new Promise<HTMLImageElement>((resolve, reject) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = () => reject(new Error('Image could not be decoded'));
				img.src = url;
			});
			return image.naturalWidth >= 16 && image.naturalHeight >= 16;
		} catch {
			return false;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	function formatElapsed(totalSeconds: number): string {
		const minutes = Math.floor(totalSeconds / 60);
		const seconds = totalSeconds % 60;
		return `${minutes}:${String(seconds).padStart(2, '0')}`;
	}

	function isDictationSupported(): boolean {
		return (
			typeof navigator !== 'undefined' &&
			typeof navigator.mediaDevices?.getUserMedia === 'function' &&
			typeof MediaRecorder !== 'undefined'
		);
	}

	function pickDictationMimeType(): string {
		if (
			typeof MediaRecorder === 'undefined' ||
			typeof MediaRecorder.isTypeSupported !== 'function'
		) {
			return '';
		}
		const candidates = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
		return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
	}

	function dictationFileExtension(mimeType: string): string {
		if (mimeType.includes('ogg')) return 'ogg';
		if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
		return 'webm';
	}

	function dictationErrorMessage(status: number): string {
		if (status === 413) return 'Recording is too long. Keep it under 2 minutes.';
		if (status === 415) return "This browser's audio format isn't supported.";
		if (status === 429) return 'Dictation is busy, try again in a moment.';
		if (status === 503) return "Dictation isn't configured.";
		if (status === 504) return 'Dictation timed out. Try a shorter recording.';
		return "Couldn't transcribe. Check microphone access and try again.";
	}

	function clearDictationTimers() {
		if (elapsedTimer) {
			clearInterval(elapsedTimer);
			elapsedTimer = null;
		}
		if (autoStopTimer) {
			clearTimeout(autoStopTimer);
			autoStopTimer = null;
		}
	}

	function stopMediaStream() {
		mediaStream?.getTracks().forEach((track) => track.stop());
		mediaStream = null;
	}

	function prefersReducedMotion(): boolean {
		return (
			typeof window !== 'undefined' &&
			typeof window.matchMedia === 'function' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		);
	}

	function getAudioContextConstructor(): typeof AudioContext | null {
		if (typeof window === 'undefined') return null;
		const win = window as typeof window & { webkitAudioContext?: typeof AudioContext };
		return win.AudioContext ?? win.webkitAudioContext ?? null;
	}

	function ensureAudioContext(): AudioContext | null {
		if (audioContext && audioContext.state !== 'closed') return audioContext;
		const AudioContextCtor = getAudioContextConstructor();
		if (!AudioContextCtor) return null;
		try {
			audioContext = new AudioContextCtor();
		} catch {
			audioContext = null;
		}
		return audioContext;
	}

	function prepareAudioContext(): boolean {
		const ctx = ensureAudioContext();
		if (!ctx) return false;
		if (ctx.state === 'suspended') {
			try {
				void ctx.resume().catch(() => {});
			} catch {
				// resume() can throw on some browsers without a gesture; keep going.
			}
		}
		return true;
	}

	function connectAnalyser(stream: MediaStream) {
		disposeAnalyser();
		const ctx = ensureAudioContext();
		if (!ctx) {
			waveFallback = true;
			return;
		}
		try {
			const source = ctx.createMediaStreamSource(stream);
			const analyser = ctx.createAnalyser();
			analyser.fftSize = 1024;
			analyser.smoothingTimeConstant = 0.72;
			source.connect(analyser);
			analyserSource = source;
			analyserNode = analyser;
			analyserData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
			waveFallback = false;
		} catch {
			disposeAnalyser();
			waveFallback = true;
		}
	}

	function disposeAnalyser() {
		try {
			analyserSource?.disconnect();
		} catch {
			// Already disconnected.
		}
		try {
			analyserNode?.disconnect();
		} catch {
			// Already disconnected.
		}
		analyserSource = null;
		analyserNode = null;
		analyserData = null;
	}

	function cancelWaveFrame() {
		if (waveFrame !== null) {
			cancelAnimationFrame(waveFrame);
			waveFrame = null;
		}
	}

	function stopWaveAnimation() {
		cancelWaveFrame();
		disposeAnalyser();
		audioLevel = 0;
	}

	function closeAudioContext() {
		const ctx = audioContext;
		audioContext = null;
		if (!ctx || ctx.state === 'closed') return;
		try {
			void ctx.close().catch(() => {});
		} catch {
			// Context already closed.
		}
	}

	function getWaveBars(): HTMLElement[] {
		return waveEl ? (Array.from(waveEl.children) as HTMLElement[]) : [];
	}

	function setWaveBarsStatic(scale: number) {
		for (const bar of getWaveBars()) {
			bar.style.transform = `scaleY(${scale})`;
		}
	}

	function applyWaveLevel(level: number, timeSeconds: number) {
		const bars = getWaveBars();
		for (let i = 0; i < bars.length; i += 1) {
			const syllable = Math.abs(Math.sin(timeSeconds * 7 + i * 0.52));
			const envelope = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.7 + timeSeconds * 1.8));
			const height = 6 + Math.pow(syllable, 1.5) * (10 + level * 44) * envelope;
			const scale = Math.max(0.08, Math.min(1, height / WAVE_BAR_HEIGHT));
			bars[i].style.transform = `scaleY(${scale.toFixed(3)})`;
		}
	}

	function waveStep(time: number) {
		waveFrame = null;
		if (dictationStatus !== 'recording' || !analyserNode || !analyserData) return;

		analyserNode.getByteTimeDomainData(analyserData);
		let sum = 0;
		for (let i = 0; i < analyserData.length; i += 1) {
			const sample = (analyserData[i] - 128) / 128;
			sum += sample * sample;
		}
		const rms = Math.sqrt(sum / analyserData.length);
		const target = Math.min(1, Math.max(0, (rms - 0.012) * 7.5));
		audioLevel += (target - audioLevel) * 0.28;

		applyWaveLevel(audioLevel, time / 1000);
		waveFrame = requestAnimationFrame(waveStep);
	}

	function startWaveAnimation() {
		cancelWaveFrame();
		audioLevel = 0;
		if (dictationStatus !== 'recording' || !waveEl) return;

		if (prefersReducedMotion()) {
			setWaveBarsStatic(0.25);
			return;
		}
		// Missing AudioContext / analyser: let the CSS fallback animate the bars.
		if (waveFallback || !analyserNode || !analyserData) return;

		applyWaveLevel(0, performance.now() / 1000);
		waveFrame = requestAnimationFrame(waveStep);
	}

	async function startRecording(latch = false) {
		if (dictationStatus !== 'idle') return;
		if (isSending || isValidatingFiles) return;
		dictationError = '';
		if (!isDictationSupported()) {
			dictationError = "Dictation isn't supported in this browser.";
			return;
		}

		const textareaEl = textarea;
		caretStart = textareaEl?.selectionStart ?? value.length;
		caretEnd = textareaEl?.selectionEnd ?? caretStart;
		const requestId = ++captureRequestSeq;
		activeCaptureRequestId = requestId;
		capturedDictationScope = currentDictationScope;
		isLatched = latch;
		releaseIntent = null;
		dictationStatus = 'starting';

		// Create/resume the AudioContext inside the original user gesture,
		// before awaiting permission, so browsers allow it to run.
		waveFallback = !prepareAudioContext();

		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
			});

			// A newer request (or a cancel) took ownership while we were waiting.
			if (activeCaptureRequestId !== requestId) {
				stream.getTracks().forEach((track) => track.stop());
				return;
			}

			const preferredMime = pickDictationMimeType();
			mediaStream = stream;
			const recorderOptions: MediaRecorderOptions = { audioBitsPerSecond: 64_000 };
			if (preferredMime) recorderOptions.mimeType = preferredMime;
			const recorder = new MediaRecorder(stream, recorderOptions);

			mediaRecorder = recorder;
			audioChunks = [];

			recorder.ondataavailable = (event: BlobEvent) => {
				if (activeCaptureRequestId !== requestId) return;
				if (event.data && event.data.size > 0) audioChunks.push(event.data);
			};
			recorder.onstop = () => {
				if (activeCaptureRequestId !== requestId) return;
				handleRecorderStopped();
			};
			recorder.onerror = () => {
				if (activeCaptureRequestId !== requestId) return;
				activeCaptureRequestId = 0;
				capturedDictationScope = '';
				mediaRecorder = null;
				audioChunks = [];
				dictationError = "Couldn't record audio. Check microphone access and try again.";
				stopWaveAnimation();
				stopMediaStream();
				clearDictationTimers();
				dictationStatus = 'idle';
			};

			recorder.start();
			connectAnalyser(stream);
			recordingStartedAt = Date.now();
			dictationElapsed = 0;
			dictationStatus = 'recording';
			void tick().then(() => startWaveAnimation());
			elapsedTimer = setInterval(() => {
				dictationElapsed = Math.floor((Date.now() - recordingStartedAt) / 1000);
			}, 250);
			autoStopTimer = setTimeout(() => {
				if (dictationStatus === 'recording') stopRecordingAndTranscribe();
			}, DICTATION_MAX_MS);

			if (releaseIntent === 'latch') {
				isLatched = true;
			} else if (releaseIntent === 'stop') {
				stopRecordingAndTranscribe();
			}
			releaseIntent = null;
		} catch {
			if (activeCaptureRequestId !== requestId) return;
			activeCaptureRequestId = 0;
			capturedDictationScope = '';
			stopWaveAnimation();
			stopMediaStream();
			clearDictationTimers();
			dictationStatus = 'idle';
			dictationError = "Couldn't start recording. Check microphone access and try again.";
		}
	}

	function handleRecorderStopped() {
		const recorder = mediaRecorder;
		const chunks = audioChunks;
		audioChunks = [];
		stopWaveAnimation();
		stopMediaStream();
		clearDictationTimers();
		mediaRecorder = null;
		activeCaptureRequestId = 0;

		if (!recorder) {
			dictationStatus = 'idle';
			capturedDictationScope = '';
			return;
		}

		const mimeType = recorder.mimeType || chunks[0]?.type || 'audio/webm';
		const blob = new Blob(chunks, { type: mimeType });
		const durationMs = Math.max(0, Date.now() - recordingStartedAt);

		// Accidental taps produce empty/tiny blobs; don't ship them to the API.
		if (blob.size === 0 || durationMs < 300) {
			dictationStatus = 'idle';
			dictationElapsed = 0;
			capturedDictationScope = '';
			return;
		}

		dictationStatus = 'transcribing';
		void transcribeDictation(blob, durationMs);
	}

	function stopRecordingAndTranscribe() {
		isLatched = false;
		clearDictationTimers();
		stopWaveAnimation();
		if (mediaRecorder && mediaRecorder.state !== 'inactive') {
			dictationStatus = 'transcribing';
			try {
				mediaRecorder.stop();
			} catch {
				activeCaptureRequestId = 0;
				capturedDictationScope = '';
				stopMediaStream();
				mediaRecorder = null;
				dictationStatus = 'idle';
			}
		} else if (dictationStatus === 'recording') {
			activeCaptureRequestId = 0;
			capturedDictationScope = '';
			dictationStatus = 'idle';
		}
	}

	function cancelDictation() {
		if (dictationStatus !== 'starting' && dictationStatus !== 'recording') return;

		// Invalidate ownership first: a pending getUserMedia result or any
		// recorder callback from this session must be ignored from now on.
		activeCaptureRequestId = 0;
		capturedDictationScope = '';
		isLatched = false;
		releaseIntent = null;
		clearDictationTimers();
		stopWaveAnimation();
		dictationElapsed = 0;
		dictationStatus = 'idle';

		const recorder = mediaRecorder;
		mediaRecorder = null;
		audioChunks = [];
		if (recorder && recorder.state !== 'inactive') {
			try {
				recorder.stop();
			} catch {
				// The stream is still stopped below.
			}
		}
		stopMediaStream();
	}

	async function transcribeDictation(blob: Blob, durationMs: number) {
		const scopeAtStart = capturedDictationScope;
		try {
			const extension = dictationFileExtension(blob.type);
			const file = new File([blob], `dictation-${Date.now()}.${extension}`, {
				type: blob.type || 'audio/webm'
			});
			const formData = new FormData();
			formData.append('audio', file);
			formData.append('durationMs', String(Math.round(durationMs)));
			formData.append('cleanup', 'true');

			const response = await fetch(`${API_BASE_URL}/api/dictation/transcribe`, {
				method: 'POST',
				headers: { Authorization: `Bearer ${authState.token}` },
				body: formData
			});

			if (!response.ok) {
				if (!scopeAtStart || currentDictationScope === scopeAtStart) {
					dictationError = dictationErrorMessage(response.status);
				}
				return;
			}

			const result = await response.json();
			// The user switched chats while the audio was uploading; do not
			// insert this transcript into the newly opened draft.
			if (scopeAtStart && currentDictationScope !== scopeAtStart) return;
			insertDictationText(typeof result?.text === 'string' ? result.text : '');
		} catch {
			if (!scopeAtStart || currentDictationScope === scopeAtStart) {
				dictationError = "Couldn't transcribe. Check microphone access and try again.";
			}
		} finally {
			dictationStatus = 'idle';
			dictationElapsed = 0;
			capturedDictationScope = '';
		}
	}

	function insertDictationText(rawText: string) {
		const transcript = rawText.trim();
		if (!transcript) return;

		const el = textarea;
		const draft = value;
		const start = Math.min(Math.max(caretStart, 0), draft.length);
		const end = Math.min(Math.max(caretEnd, start), draft.length);
		const before = draft.slice(0, start);
		const after = draft.slice(end);

		let insertion = transcript;
		if (before && !/\s$/.test(before)) insertion = ' ' + insertion;
		if (after && !/^\s/.test(after)) insertion = insertion + ' ';

		value = before + insertion + after;
		const nextCaret = before.length + insertion.length;

		if (!el) return;
		void tick().then(() => {
			el.focus();
			el.setSelectionRange(nextCaret, nextCaret);
			resizeTextarea(el);
		});
	}

	function handleMicPointerDown(e: PointerEvent) {
		lastPointerActivationAt = Date.now();
		if (dictationStatus === 'transcribing') return;
		if (dictationStatus === 'recording') {
			if (isLatched) stopRecordingAndTranscribe();
			return;
		}
		if (dictationStatus !== 'idle') return;
		if (isSending || isValidatingFiles) return;

		e.preventDefault();
		const target = e.currentTarget as HTMLElement | null;
		target?.setPointerCapture?.(e.pointerId);
		pressStartedAt = Date.now();
		releaseIntent = null;
		void startRecording();
	}

	function handleMicPointerUp() {
		lastPointerActivationAt = Date.now();
		if (dictationStatus === 'starting') {
			releaseIntent = Date.now() - pressStartedAt < DICTATION_LONG_PRESS_MS ? 'latch' : 'stop';
			return;
		}
		if (dictationStatus !== 'recording') return;

		if (Date.now() - pressStartedAt < DICTATION_LONG_PRESS_MS) {
			isLatched = true;
		} else {
			stopRecordingAndTranscribe();
		}
	}

	function handleMicPointerCancel() {
		if (dictationStatus === 'recording' || dictationStatus === 'starting') cancelDictation();
	}

	function handleMicKeydown(e: KeyboardEvent) {
		if (e.repeat) {
			// A held Space/Enter must not toggle dictation again, and must not
			// fall through to the window handler that autofocuses the textarea.
			if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
			return;
		}

		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			lastKeyboardActivationAt = Date.now();
			if (dictationStatus === 'recording') {
				stopRecordingAndTranscribe();
			} else if (dictationStatus === 'idle') {
				pressStartedAt = Date.now();
				void startRecording(true);
			}
		} else if (e.key === 'Escape') {
			e.preventDefault();
			cancelDictation();
		}
	}

	function handleMicClick(e: MouseEvent) {
		// Pointer/touch activation is already handled by pointerdown/up.
		if (e.detail > 0) return;
		if (Date.now() - lastPointerActivationAt < 500) return;
		// Keyboard Enter/Space is handled in keydown; ignore its synthetic click.
		if (Date.now() - lastKeyboardActivationAt < 500) return;

		// Assistive-technology activation has no pointer or key event of its own.
		if (dictationStatus === 'recording') {
			stopRecordingAndTranscribe();
		} else if (dictationStatus === 'idle') {
			pressStartedAt = Date.now();
			void startRecording(true);
		}
	}

	// --- HANDLERS ---
	async function handleFilesSelected(e: Event) {
		const target = e.target as HTMLInputElement;
		isValidatingFiles = true;
		fileError = '';
		try {
			if (target.files) {
				const newFiles = Array.from(target.files);
				const validFiles = newFiles.filter(validateFile);

				if (validFiles.length < newFiles.length) {
					fileError = `Some files were rejected. Allowed types: ${ALLOWED_EXTENSIONS.join(', ')}.`;
				}

				const imageChecks = await Promise.all(validFiles.map(hasUsableImageSize));
				const usableFiles = validFiles.filter((_, index) => imageChecks[index]);
				if (usableFiles.length < validFiles.length) {
					fileError =
						'One or more images are too small to process. Please upload a normal photo.';
				}

				if (selectedFiles.length + usableFiles.length > MAX_FILES) {
					fileError = `Max ${MAX_FILES} files allowed.`;
					return;
				}

				selectedFiles = [...selectedFiles, ...usableFiles];
			}
		} finally {
			isValidatingFiles = false;
			// Reset input
			if (target) target.value = '';
		}
	}

	function revokePreviewUrl(file: File) {
		const url = previewUrls.get(file);
		if (url) {
			URL.revokeObjectURL(url);
			previewUrls.delete(file);
		}
	}

	function removeFile(index: number) {
		const file = selectedFiles[index];
		if (file) revokePreviewUrl(file);
		selectedFiles = selectedFiles.filter((_, i) => i !== index);
	}

	onDestroy(() => {
		selectedFiles.forEach(revokePreviewUrl);
		clearDictationTimers();
		activeCaptureRequestId = 0;
		stopWaveAnimation();
		if (mediaRecorder && mediaRecorder.state !== 'inactive') {
			try {
				mediaRecorder.stop();
			} catch {
				// Ignore teardown errors; the stream is stopped below.
			}
		}
		stopMediaStream();
		closeAudioContext();
	});

	function handleSubmit() {
		if (isDictationActive) return;
		if ((!value.trim() && selectedFiles.length === 0) || isSending || isValidatingFiles) return;

		onSubmit?.({
			message: value,
			files: selectedFiles
		});

		// Clear state
		value = '';
		selectedFiles = [];
		if (textarea) {
			textarea.style.height = 'auto';
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			handleSubmit();
		}
	}

	function resizeTextarea(target: HTMLTextAreaElement) {
		target.style.height = 'auto';
		target.style.height = Math.min(target.scrollHeight, 24 * 10) + 'px'; // Max 10 lines approx
	}

	function autoResize(e: Event) {
		resizeTextarea(e.target as HTMLTextAreaElement);
	}

	// Handle TextArea focus
	let isVirtualKeyboard = $state(false);

	onMount(() => {
		// This query checks if the PRIMARY input is a finger (touch)
		// Devices with only virtual keyboards (phones/standard tablets)
		// match "coarse"
		const checkKeyboardType = () => {
			isVirtualKeyboard = window.matchMedia('(pointer: coarse)').matches;
		};

		checkKeyboardType();

		// Optional: Listen for changes (e.g., if someone plugs in a
		// specialized touch monitor to a desktop)
		const watcher = window.matchMedia('(pointer: coarse)');
		watcher.addEventListener('change', (e) => (isVirtualKeyboard = e.matches));
	});

	function handleKeydownWindow(e: KeyboardEvent) {
		// Handled by a focused control (e.g. Space/Enter on the mic button).
		if (e.defaultPrevented) return;

		// Escape cancels an in-progress dictation, wherever focus is.
		if (e.key === 'Escape' && (dictationStatus === 'recording' || dictationStatus === 'starting')) {
			e.preventDefault();
			cancelDictation();
			return;
		}

		// Ignore if user is using a shortcut modifier (Command, Control, Alt)
		if (e.metaKey || e.ctrlKey || e.altKey) {
			return;
		}

		// List of control/navigation keys that shouldn't trigger autofocus
		const ignoreKeys = [
			'Enter',
			'Shift',
			'Control',
			'Meta',
			'Alt',
			'Escape',
			'Tab',
			'CapsLock',
			'ArrowUp',
			'ArrowDown',
			'ArrowLeft',
			'ArrowRight',
			'Backspace',
			'Delete'
		];

		if (ignoreKeys.includes(e.key) || isVirtualKeyboard) {
			return;
		}

		// Avoid stealing focus if user is already typing in another input/textarea
		const activeEl = document.activeElement;
		if (
			activeEl &&
			(activeEl.tagName === 'INPUT' ||
				activeEl.tagName === 'TEXTAREA' ||
				activeEl.getAttribute('contenteditable') === 'true')
		) {
			return;
		}

		// Avoid stealing focus if the user currently has text selected (e.g. attempting to copy)
		if (window.getSelection()?.toString()) {
			return;
		}

		textarea?.focus();
	}

	/**
	 * @param {HTMLTextAreaElement} node
	 */
	function autofocus(node: HTMLTextAreaElement) {
		node.focus();
	}

	// $effect runs whenever the values inside it (like page.url) change
	$effect(() => {
		const pathname = page.url.pathname;

		// For mobile and other devices with virtual keyboard, focus the textarea when in the newchat page (which is /agent)
		if (isVirtualKeyboard && pathname === '/agent') {
			textarea?.focus();
			return;
		}

		if (pathname === '/agent' || pathname.startsWith('/agent/')) {
			textarea?.focus();
		}
	});
</script>

<svelte:window onkeydown={handleKeydownWindow} />
<div class="border-t border-slate-700/50 bg-slate-900 p-4{noTopBorder ? ' border-t-0' : ''}">
	<div
		class="mx-auto max-w-3xl rounded-xl border border-slate-700 bg-slate-800/50 p-2 shadow-lg backdrop-blur-sm transition-colors focus-within:border-slate-600 hover:border-slate-600"
	>
		<!-- File Preview Row -->
		{#if selectedFiles.length > 0}
			<div class="scrollable-content mb-2 flex gap-3 overflow-x-auto px-2 py-2" transition:slide>
				{#each selectedFiles as file, i (file.name)}
					<div
						class="group relative flex h-20 w-20 shrink-0 items-center justify-center overflow-visible rounded-xl border border-slate-700/50 bg-slate-900/50 shadow-sm transition-transform hover:scale-[1.02]"
					>
						{#if shouldShowThumbnail(file)}
							<img
								src={createFilePreviewUrl(file)}
								alt={file.name}
								class="h-full w-full rounded-xl object-cover"
							/>
						{:else}
							<div class="flex flex-col items-center gap-1">
								<span class="text-2xl">{getFileIcon(file.name)}</span>
								<span class="max-w-[60px] truncate text-[9px] text-slate-500">{file.name}</span>
							</div>
						{/if}

						<!-- Remove Button -->
						<button
							onclick={() => removeFile(i)}
							aria-label="Remove file"
							class="absolute -top-1.5 -right-1.5 z-50 flex h-6 w-6 items-center justify-center rounded-full bg-slate-600 text-white shadow-xl transition-all hover:scale-110 hover:bg-red-500"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								width="14"
								height="14"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="3"
								stroke-linecap="round"
								stroke-linejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg
							>
						</button>
					</div>
				{/each}
			</div>
		{/if}

		{#if fileError}
			<p class="caption px-2 pb-1 text-red-400" role="alert">{fileError}</p>
		{/if}

		<!-- Input Area -->
		<div class="relative">
			<textarea
				bind:this={textarea}
				bind:value
				use:autofocus
				oninput={autoResize}
				onkeydown={handleKeydown}
				disabled={isSending || isValidatingFiles}
				readonly={isDictationStarting || isWaveformVisible}
				rows="1"
				class="scrollable-content w-full resize-none border-0 bg-transparent px-2 py-2 text-sm text-slate-200 placeholder-slate-400 transition-opacity duration-200 focus:border-0 focus:ring-0 focus:outline-0 focus:outline-none {isWaveformVisible
					? 'opacity-0'
					: 'opacity-100'}"
				placeholder="Type your message here..."
				style="min-height: 24px; max-height: 240px; overflow-y: {(textarea?.scrollHeight || 0) > 230
					? 'auto'
					: 'hidden'}; outline: none !important; box-shadow: none !important;"
			></textarea>

			{#if isWaveformVisible}
				<div
					bind:this={waveEl}
					class="wave-fx {waveFallback ? 'wave-fallback' : ''} {isDictationTranscribing
						? 'wave-shimmer'
						: ''}"
					data-testid="dictation-wave"
					aria-hidden="true"
				>
					{#each WAVE_BAR_INDEXES as barIndex (barIndex)}
						<i style="--bar-index: {barIndex}"></i>
					{/each}
				</div>
			{/if}
		</div>

		{#if dictationError}
			<p class="px-2 pt-1 text-xs text-red-400" role="alert">{dictationError}</p>
		{/if}

		<!-- Actions Row -->
		<div class="mt-2 flex items-center justify-between px-1">
			<div class="flex items-center gap-1">
				<!-- Attachment Button -->
				<div class="group relative">
					<input
						type="file"
						multiple
						class="hidden"
						bind:this={fileInput}
						onchange={handleFilesSelected}
						accept={ALLOWED_EXTENSIONS.map((e) => '.' + e).join(',')}
					/>
					<button
						onclick={() => fileInput?.click()}
						disabled={isSending || isValidatingFiles}
						class="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-700 hover:text-slate-200"
						aria-label="Add files"
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="18"
							height="18"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path
								d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
							/>
						</svg>
					</button>
					<!-- Tooltip -->
					<div
						class="absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 rounded bg-black px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block"
					>
						Add files
					</div>
				</div>

				<!-- Dictation Button -->
				<div class="group relative flex items-center">
					<button
						type="button"
						onpointerdown={handleMicPointerDown}
						onpointerup={handleMicPointerUp}
						onpointercancel={handleMicPointerCancel}
						onclick={handleMicClick}
						onkeydown={handleMicKeydown}
						disabled={isDictationTranscribing}
						aria-label={dictationLabel}
						aria-pressed={isDictationRecording}
						title={dictationTitle}
						class="flex h-8 w-8 touch-none items-center justify-center rounded-lg transition-colors select-none disabled:cursor-not-allowed {isDictationRecording
							? 'bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300'
							: 'text-slate-400 hover:bg-slate-700 hover:text-slate-200'}"
					>
						{#if isDictationSpinning}
							<div
								class="h-4 w-4 animate-spin rounded-full border-2 border-slate-500/40 border-t-slate-200"
							></div>
						{:else if isDictationRecording}
							<span class="relative flex h-4 w-4 items-center justify-center">
								<span
									class="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-60"
								></span>
								<span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500"></span>
							</span>
						{:else}
							<svg
								xmlns="http://www.w3.org/2000/svg"
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
								<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
								<line x1="12" y1="19" x2="12" y2="22" />
							</svg>
						{/if}
					</button>
					{#if isDictationRecording}
						<span class="ml-1 font-mono text-xs text-red-400 tabular-nums" aria-hidden="true">
							{formatElapsed(dictationElapsed)}
						</span>
					{/if}
					{#if isDictationStarting || isDictationRecording}
						<button
							type="button"
							onclick={cancelDictation}
							class="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-500/15 hover:text-red-400"
							aria-label="Cancel dictation"
							title="Cancel dictation"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								width="12"
								height="12"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.5"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M18 6 6 18" />
								<path d="m6 6 12 12" />
							</svg>
						</button>
					{/if}
					<!-- Tooltip -->
					<div
						class="absolute bottom-full left-0 mb-2 hidden rounded bg-black px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block"
					>
						{dictationTitle}
					</div>
				</div>
			</div>

			<!-- Send Button -->
			<div class="group relative">
				<button
					onclick={handleSubmit}
					disabled={(!value.trim() && selectedFiles.length === 0) ||
						isSending ||
						isValidatingFiles ||
						isDictationActive}
					class="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white transition-colors hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500"
					aria-label="Send message"
				>
					{#if isSending}
						<div
							class="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
						></div>
					{:else}
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="18"
							height="18"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d="m5 12 7-7 7 7" />
							<path d="M12 19V5" />
						</svg>
					{/if}
				</button>
				<!-- Tooltip -->
				<div
					class="absolute right-0 bottom-full mb-2 hidden rounded bg-black px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block"
				>
					Send message
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	/* Slimmer, more subtle emerald scrollbar for a premium feel */
	.scrollable-content::-webkit-scrollbar {
		width: 4px;
		height: 4px;
		background-color: transparent;
	}
	.scrollable-content::-webkit-scrollbar-track {
		background: transparent;
		border-radius: 9999px;
		margin: 2px;
	}
	.scrollable-content::-webkit-scrollbar-thumb {
		background: linear-gradient(
			135deg,
			rgba(16, 185, 129, 0.3),
			rgba(5, 150, 105, 0.4)
		); /* Subtle emerald gradient */
		border-radius: 9999px;
		border: 1px solid rgba(16, 185, 129, 0.1);
		transition: all 0.3s ease;
	}
	.scrollable-content::-webkit-scrollbar-thumb:hover {
		background: linear-gradient(
			135deg,
			rgba(16, 185, 129, 0.7),
			rgba(5, 150, 105, 0.9)
		); /* Glows on hover */
		border-color: rgba(16, 185, 129, 0.3);
	}
	.scrollable-content::-webkit-scrollbar-corner {
		background: transparent;
	}
	/* Firefox support */
	.scrollable-content {
		scrollbar-width: thin;
		scrollbar-color: rgba(16, 185, 129, 0.3) transparent;
		color-scheme: dark;
	}

	/* Dictation waveform (variant 02) */
	.wave-fx {
		position: absolute;
		inset: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 3px;
		padding: 0 2px;
		overflow: hidden;
		pointer-events: none;
	}

	.wave-fx i {
		flex: 0 0 3px;
		width: 3px;
		height: 30px;
		border-radius: 999px;
		background: linear-gradient(180deg, #6ee7b7, rgba(16, 185, 129, 0.2));
		transform: scaleY(0.08);
		transform-origin: center;
		transition:
			transform 0.07s linear,
			opacity 0.2s;
		opacity: 0.92;
	}

	.wave-fallback i {
		animation: wave-gentle 1.6s ease-in-out infinite;
		animation-delay: calc(var(--bar-index) * -0.04s);
		opacity: 0.8;
	}

	.wave-shimmer i {
		animation: wave-shimmer 1s ease-in-out infinite;
		opacity: 0.5;
	}

	@keyframes wave-gentle {
		0%,
		100% {
			transform: scaleY(0.12);
		}
		50% {
			transform: scaleY(0.42);
		}
	}

	@keyframes wave-shimmer {
		0%,
		100% {
			transform: scaleY(0.18);
		}
		50% {
			transform: scaleY(0.55);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.wave-fx i,
		.wave-fallback i,
		.wave-shimmer i {
			animation: none !important;
			transform: scaleY(0.25) !important;
			transition: none !important;
		}
	}
</style>
