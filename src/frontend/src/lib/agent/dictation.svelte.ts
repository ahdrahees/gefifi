// Dictation controller for the agent composer.
//
// The legacy AgentChatInput keeps this logic inline. The new composer needs the
// same interaction model, so it lives here as an instance-scoped controller:
// one controller per composer and no module-level audio state. The component
// owns presentation (toasts, labels); this module owns recording, the request,
// and caret insertion.

import { tick } from 'svelte';
import { API_BASE_URL } from '$lib/config';
import { authState } from '$lib/states/auth.svelte';

export type DictationStatus = 'idle' | 'starting' | 'recording' | 'transcribing';

export type DictationFailureCode =
	| 'unsupported'
	| 'permission'
	| 'no-device'
	| 'device-busy'
	| 'recording'
	| 'transcription';

export interface DictationFailure {
	code: DictationFailureCode;
	/** HTTP status for transcription failures that reached the API. */
	status?: number;
}

export interface DictationOptions {
	/** Identifies the chat/session the transcript belongs to. */
	getScope: () => string;
	/** True while the composer cannot start a new message. */
	isBlocked: () => boolean;
	getDraft: () => string;
	setDraft: (draft: string) => void;
	getTextarea: () => HTMLTextAreaElement | null;
	onError: (failure: DictationFailure) => void;
}

export const DICTATION_LONG_PRESS_MS = 350;
export const DICTATION_MAX_MS = 120_000;
export const DICTATION_TIMEOUT_MS = 60_000;
const MIN_RECORDING_MS = 300;
const MIN_POINTER_GRACE_MS = 500;
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

type ReleaseIntent = 'latch' | 'stop';

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

function formatElapsed(totalSeconds: number): string {
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function isDictationSupported(): boolean {
	return (
		typeof navigator !== 'undefined' &&
		typeof navigator.mediaDevices?.getUserMedia === 'function' &&
		typeof MediaRecorder !== 'undefined'
	);
}

function pickMimeType(): string {
	if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
		return '';
	}
	return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

function fileExtension(mimeType: string): string {
	if (mimeType.includes('ogg')) return 'ogg';
	if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
	return 'webm';
}

function microphoneFailureCode(error: unknown): DictationFailureCode {
	const name =
		typeof error === 'object' && error !== null && 'name' in error
			? String((error as { name?: unknown }).name)
			: '';

	if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
		return 'permission';
	}
	if (
		name === 'NotFoundError' ||
		name === 'DevicesNotFoundError' ||
		name === 'OverconstrainedError'
	) {
		return 'no-device';
	}
	if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
		return 'device-busy';
	}
	return 'recording';
}

function transcriptionErrorMessage(status: number | undefined): string {
	if (status === 413) return 'Recording is too long. Keep it under 2 minutes.';
	if (status === 415) return "This browser's audio format isn't supported.";
	if (status === 429) return 'Dictation is busy, try again in a moment.';
	if (status === 503) return "Dictation isn't configured.";
	if (status === 504) return 'Dictation timed out. Try a shorter recording.';
	if (status === 401 || status === 403)
		return 'Your session expired. Refresh the page and try again.';
	return "Couldn't transcribe. Check microphone access and try again.";
}

/** User-facing description for a failure. The composer chooses the toast title. */
export function dictationErrorMessage(failure: DictationFailure): string {
	switch (failure.code) {
		case 'unsupported':
			return "This browser can't record audio. Use a browser with microphone support, or type your message.";
		case 'permission':
			return 'Microphone access was blocked. Allow microphone access and try again.';
		case 'no-device':
			return 'No microphone was found. Connect a microphone and try again.';
		case 'device-busy':
			return 'The microphone is in use by another app. Close it and try again.';
		case 'recording':
			return "Couldn't start recording. Check microphone access and try again.";
		case 'transcription':
			return transcriptionErrorMessage(failure.status);
	}
}

/**
 * One recorder per composer. Interaction model matches the legacy composer:
 * hold to record and release to transcribe, or tap to latch and tap again to
 * stop. Escape/cancel discard the clip without calling the API.
 */
export class DictationController {
	status = $state<DictationStatus>('idle');
	elapsed = $state(0);

	private readonly options: DictationOptions;

	private mediaRecorder: MediaRecorder | null = null;
	private mediaStream: MediaStream | null = null;
	private chunks: Blob[] = [];
	private segmentStartedAt = 0;
	private accumulatedMs = 0;
	private lastDurationMs = 0;
	private paused = false;
	private pressStartedAt = 0;
	private latched = false;
	private requestSeq = 0;
	private activeRequestId = 0;
	private releaseIntent: ReleaseIntent | null = null;
	private elapsedTimer: ReturnType<typeof setInterval> | null = null;
	private autoStopTimer: ReturnType<typeof setTimeout> | null = null;
	private abortController: AbortController | null = null;
	private capturedScope = '';
	private caretStart = 0;
	private caretEnd = 0;
	private lastKeyboardActivationAt = 0;
	private lastPointerActivationAt = 0;
	private visibilityAttached = false;
	private destroyed = false;

	constructor(options: DictationOptions) {
		this.options = options;
	}

	get isStarting(): boolean {
		return this.status === 'starting';
	}

	get isRecording(): boolean {
		return this.status === 'recording';
	}

	get isTranscribing(): boolean {
		return this.status === 'transcribing';
	}

	get isActive(): boolean {
		return this.status !== 'idle';
	}

	get elapsedLabel(): string {
		return formatElapsed(this.elapsed);
	}

	get label(): string {
		if (this.isRecording) return 'Stop dictation';
		if (this.isStarting) return 'Requesting microphone…';
		if (this.isTranscribing) return 'Transcribing dictation';
		return 'Hold to dictate, tap to lock';
	}

	get hint(): string {
		if (this.isRecording) return 'Stop dictation';
		if (this.isStarting) return 'Requesting microphone…';
		if (this.isTranscribing) return 'Transcribing…';
		return 'Hold to dictate, tap to lock';
	}

	get announcement(): string {
		if (this.isStarting) return 'Requesting microphone';
		if (this.isRecording) {
			return 'Recording. Tap the microphone to stop, or cancel to discard the recording.';
		}
		if (this.isTranscribing) return 'Transcribing dictation';
		return '';
	}

	/**
	 * Cancel an in-flight capture when it no longer belongs to this composer:
	 * the chat/session changed, or the composer became disabled while recording.
	 */
	syncState(): void {
		if (this.status === 'idle') return;
		if (this.options.isBlocked()) {
			this.cancel();
			return;
		}
		if (!this.capturedScope) return;
		if (this.options.getScope() === this.capturedScope) return;
		this.cancel();
	}

	handlePointerDown = (event: PointerEvent): void => {
		this.lastPointerActivationAt = Date.now();
		if (this.status === 'transcribing') return;
		if (this.status === 'recording') {
			if (this.latched) this.stopAndTranscribe();
			return;
		}
		if (this.status !== 'idle' || this.options.isBlocked()) return;

		event.preventDefault();
		const target = event.currentTarget as HTMLElement | null;
		target?.setPointerCapture?.(event.pointerId);
		this.pressStartedAt = Date.now();
		this.releaseIntent = null;
		void this.start(false);
	};

	handlePointerUp = (): void => {
		this.lastPointerActivationAt = Date.now();
		if (this.status === 'starting') {
			// Permission may still be pending; decide once recording begins.
			this.releaseIntent =
				Date.now() - this.pressStartedAt < DICTATION_LONG_PRESS_MS ? 'latch' : 'stop';
			return;
		}
		if (this.status !== 'recording') return;

		if (Date.now() - this.pressStartedAt < DICTATION_LONG_PRESS_MS) {
			this.latched = true;
		} else {
			this.stopAndTranscribe();
		}
	};

	handlePointerCancel = (): void => {
		if (this.status === 'starting' || this.status === 'recording') this.cancel();
	};

	handleKeydown = (event: KeyboardEvent): void => {
		if (event.repeat) {
			// A held Space/Enter must not toggle dictation again.
			if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
			return;
		}

		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			this.lastKeyboardActivationAt = Date.now();
			if (this.status === 'recording') {
				this.stopAndTranscribe();
			} else if (this.status === 'idle' && !this.options.isBlocked()) {
				this.pressStartedAt = Date.now();
				void this.start(true);
			}
		} else if (event.key === 'Escape') {
			event.preventDefault();
			this.cancel();
		}
	};

	handleClick = (event: MouseEvent): void => {
		// Pointer and keyboard activation are handled by their own events.
		if (event.detail > 0) return;
		if (Date.now() - this.lastPointerActivationAt < MIN_POINTER_GRACE_MS) return;
		if (Date.now() - this.lastKeyboardActivationAt < MIN_POINTER_GRACE_MS) return;

		// Assistive technology activation has no pointer or key event of its own.
		if (this.status === 'recording') {
			this.stopAndTranscribe();
		} else if (this.status === 'idle' && !this.options.isBlocked()) {
			this.pressStartedAt = Date.now();
			void this.start(true);
		}
	};

	cancel = (): void => {
		this.abortController?.abort();
		this.abortController = null;

		if (this.status === 'idle') return;

		// Invalidate ownership first: a pending getUserMedia result or any
		// recorder callback from this session must be ignored from now on.
		this.activeRequestId = 0;
		this.capturedScope = '';
		this.latched = false;
		this.releaseIntent = null;
		this.clearTimers();
		this.resetTiming();
		this.status = 'idle';

		const recorder = this.mediaRecorder;
		this.mediaRecorder = null;
		this.chunks = [];
		if (recorder && recorder.state !== 'inactive') {
			try {
				recorder.stop();
			} catch {
				// The stream is still stopped below.
			}
		}
		this.stopStream();
	};

	destroy = (): void => {
		this.destroyed = true;
		if (this.visibilityAttached && typeof document !== 'undefined') {
			document.removeEventListener('visibilitychange', this.handleVisibilityChange);
			this.visibilityAttached = false;
		}
		this.cancel();
	};

	private async start(latch: boolean): Promise<void> {
		if (this.status !== 'idle' || this.destroyed || this.options.isBlocked()) return;

		if (!isDictationSupported()) {
			this.options.onError({ code: 'unsupported' });
			return;
		}

		const textarea = this.options.getTextarea();
		const draft = this.options.getDraft();
		this.caretStart = textarea?.selectionStart ?? draft.length;
		this.caretEnd = textarea?.selectionEnd ?? this.caretStart;

		const requestId = ++this.requestSeq;
		this.activeRequestId = requestId;
		this.capturedScope = this.options.getScope();
		this.latched = latch;
		this.releaseIntent = null;
		this.status = 'starting';
		this.attachVisibilityListener();

		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
			});

			// A newer request (or a cancel) took ownership while we were waiting.
			if (this.destroyed || this.activeRequestId !== requestId) {
				stream.getTracks().forEach((track) => track.stop());
				return;
			}

			this.mediaStream = stream;
			const recorder = this.createRecorder(stream);
			this.mediaRecorder = recorder;
			this.chunks = [];

			recorder.ondataavailable = (event: BlobEvent) => {
				if (this.activeRequestId !== requestId) return;
				if (event.data && event.data.size > 0) this.chunks.push(event.data);
			};
			recorder.onstop = () => {
				if (this.activeRequestId !== requestId) return;
				this.handleRecorderStopped();
			};
			recorder.onerror = () => {
				if (this.activeRequestId !== requestId) return;
				this.cleanupCapture();
				this.status = 'idle';
				this.options.onError({ code: 'recording' });
			};

			recorder.start();
			this.segmentStartedAt = Date.now();
			this.accumulatedMs = 0;
			this.lastDurationMs = 0;
			this.paused = false;
			this.elapsed = 0;
			this.status = 'recording';
			this.startElapsedTimer();
			this.scheduleAutoStop();

			if (this.releaseIntent === 'latch') {
				this.latched = true;
			} else if (this.releaseIntent === 'stop') {
				this.stopAndTranscribe();
			}
			this.releaseIntent = null;

			// Permission can resolve after the tab was backgrounded.
			if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
				this.pauseCapture();
			}
		} catch (error) {
			// A cancel while permission was pending is not a user-visible failure.
			if (this.destroyed || this.activeRequestId !== requestId) return;
			this.cleanupCapture();
			this.status = 'idle';
			this.options.onError({ code: microphoneFailureCode(error) });
		}
	}

	private createRecorder(stream: MediaStream): MediaRecorder {
		const mimeType = pickMimeType();
		const options: MediaRecorderOptions = { audioBitsPerSecond: 64_000 };
		if (mimeType) options.mimeType = mimeType;
		try {
			return new MediaRecorder(stream, options);
		} catch {
			// Some browsers support recording but not an explicit mimeType.
			return new MediaRecorder(stream);
		}
	}

	private stopAndTranscribe(): void {
		this.latched = false;
		const durationMs = this.recordingElapsedMs();
		this.clearTimers();

		if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
			this.lastDurationMs = durationMs;
			this.status = 'transcribing';
			try {
				this.mediaRecorder.stop();
			} catch {
				this.cleanupCapture();
				this.status = 'idle';
			}
		} else if (this.status === 'recording') {
			this.cleanupCapture();
			this.status = 'idle';
		}
	}

	private handleRecorderStopped(): void {
		const recorder = this.mediaRecorder;
		const chunks = this.chunks;
		const durationMs = this.lastDurationMs || this.recordingElapsedMs();
		this.chunks = [];
		this.clearTimers();
		this.stopStream();
		this.mediaRecorder = null;
		this.activeRequestId = 0;
		this.resetTiming();

		if (!recorder) {
			this.status = 'idle';
			this.capturedScope = '';
			return;
		}

		const mimeType = recorder.mimeType || chunks[0]?.type || 'audio/webm';
		const blob = new Blob(chunks, { type: mimeType });

		// Accidental taps produce empty/tiny blobs; don't ship them to the API.
		if (blob.size === 0 || durationMs < MIN_RECORDING_MS) {
			this.status = 'idle';
			this.elapsed = 0;
			this.capturedScope = '';
			return;
		}

		this.status = 'transcribing';
		void this.transcribe(blob, durationMs);
	}

	private async transcribe(blob: Blob, durationMs: number): Promise<void> {
		const scopeAtStart = this.capturedScope;
		const controller = new AbortController();
		this.abortController = controller;
		let timedOut = false;
		const timeout = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, DICTATION_TIMEOUT_MS);

		try {
			const extension = fileExtension(blob.type);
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
				body: formData,
				signal: controller.signal
			});

			if (this.isStale(controller, scopeAtStart)) return;

			if (!response.ok) {
				this.options.onError({ code: 'transcription', status: response.status });
				return;
			}

			const result: unknown = await response.json();
			if (this.isStale(controller, scopeAtStart)) return;

			const text =
				typeof (result as { text?: unknown })?.text === 'string'
					? (result as { text: string }).text
					: '';
			this.insertText(text);
		} catch {
			if (timedOut) {
				const scopeUnchanged = !scopeAtStart || this.options.getScope() === scopeAtStart;
				if (!this.destroyed && scopeUnchanged) {
					this.options.onError({ code: 'transcription', status: 504 });
				}
				return;
			}
			if (this.isStale(controller, scopeAtStart)) return;
			this.options.onError({ code: 'transcription' });
		} finally {
			clearTimeout(timeout);
			if (this.abortController === controller) this.abortController = null;
			if (!this.destroyed && this.capturedScope === scopeAtStart) {
				this.status = 'idle';
				this.elapsed = 0;
				this.capturedScope = '';
			}
		}
	}

	private isStale(controller: AbortController, scopeAtStart: string): boolean {
		if (this.destroyed || controller.signal.aborted) return true;
		return Boolean(scopeAtStart && this.options.getScope() !== scopeAtStart);
	}

	private insertText(rawText: string): void {
		const transcript = rawText.trim();
		if (!transcript || this.destroyed) return;

		const draft = this.options.getDraft();
		const textarea = this.options.getTextarea();
		const fallbackStart = clamp(this.caretStart, 0, draft.length);
		const fallbackEnd = clamp(this.caretEnd, fallbackStart, draft.length);
		// Prefer the caret as it is now; fall back to the caret captured when
		// recording started (e.g. if the textarea was remounted).
		const start = clamp(textarea?.selectionStart ?? fallbackStart, 0, draft.length);
		const end = clamp(textarea?.selectionEnd ?? fallbackEnd, start, draft.length);
		const before = draft.slice(0, start);
		const after = draft.slice(end);

		let insertion = transcript;
		if (before && !/\s$/.test(before)) insertion = ` ${insertion}`;
		if (after && !/^\s/.test(after)) insertion = `${insertion} `;

		this.options.setDraft(before + insertion + after);
		const nextCaret = before.length + insertion.length;

		void tick().then(() => {
			if (this.destroyed) return;
			const element = this.options.getTextarea();
			if (!element) return;
			element.focus();
			element.setSelectionRange(nextCaret, nextCaret);
		});
	}

	private cleanupCapture(): void {
		this.activeRequestId = 0;
		this.capturedScope = '';
		this.latched = false;
		this.releaseIntent = null;
		this.clearTimers();
		this.resetTiming();

		const recorder = this.mediaRecorder;
		this.mediaRecorder = null;
		this.chunks = [];
		if (recorder && recorder.state !== 'inactive') {
			try {
				recorder.stop();
			} catch {
				// The stream is still stopped below.
			}
		}
		this.stopStream();
	}

	private clearTimers(): void {
		if (this.elapsedTimer !== null) {
			clearInterval(this.elapsedTimer);
			this.elapsedTimer = null;
		}
		if (this.autoStopTimer !== null) {
			clearTimeout(this.autoStopTimer);
			this.autoStopTimer = null;
		}
	}

	private resetTiming(): void {
		this.segmentStartedAt = 0;
		this.accumulatedMs = 0;
		this.lastDurationMs = 0;
		this.paused = false;
		this.elapsed = 0;
	}

	private recordingElapsedMs(): number {
		if (this.status !== 'recording' || this.paused) return this.accumulatedMs;
		return this.accumulatedMs + Math.max(0, Date.now() - this.segmentStartedAt);
	}

	private startElapsedTimer(): void {
		if (this.elapsedTimer !== null) clearInterval(this.elapsedTimer);
		this.elapsedTimer = setInterval(() => {
			this.elapsed = Math.floor(this.recordingElapsedMs() / 1000);
		}, 250);
	}

	private scheduleAutoStop(): void {
		if (this.autoStopTimer !== null) clearTimeout(this.autoStopTimer);
		const remaining = Math.max(0, DICTATION_MAX_MS - this.recordingElapsedMs());
		this.autoStopTimer = setTimeout(() => {
			if (this.status === 'recording') this.stopAndTranscribe();
		}, remaining);
	}

	private pauseCapture(): void {
		if (this.status !== 'recording' || this.paused) return;
		const recorder = this.mediaRecorder;
		if (!recorder || recorder.state !== 'recording') return;

		this.accumulatedMs = this.recordingElapsedMs();
		this.paused = true;
		this.clearTimers();
		this.elapsed = Math.floor(this.accumulatedMs / 1000);
		try {
			recorder.pause();
		} catch {
			// No pause support: discard rather than capture in the background.
			this.cancel();
		}
	}

	private resumeCapture(): void {
		if (this.status !== 'recording' || !this.paused) return;
		const recorder = this.mediaRecorder;
		if (!recorder || recorder.state !== 'paused') return;

		try {
			recorder.resume();
			this.segmentStartedAt = Date.now();
			this.paused = false;
			this.elapsed = Math.floor(this.recordingElapsedMs() / 1000);
			this.startElapsedTimer();
			this.scheduleAutoStop();
		} catch {
			this.cancel();
		}
	}

	private stopStream(): void {
		this.mediaStream?.getTracks().forEach((track) => track.stop());
		this.mediaStream = null;
	}

	private attachVisibilityListener(): void {
		if (this.visibilityAttached || typeof document === 'undefined') return;
		document.addEventListener('visibilitychange', this.handleVisibilityChange);
		this.visibilityAttached = true;
	}

	// Background tabs and mobile app switches can swallow pointerup, and file
	// pickers can background the page. Pause the recorder instead of leaving the
	// microphone live; resume when the composer is visible again.
	private handleVisibilityChange = (): void => {
		if (typeof document === 'undefined') return;
		if (document.visibilityState === 'hidden') {
			this.pauseCapture();
			return;
		}
		this.resumeCapture();
	};
}

export function createDictation(options: DictationOptions): DictationController {
	return new DictationController(options);
}
