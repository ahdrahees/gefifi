import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AgentComposer from './AgentComposer.svelte';
import { toast } from '@moduix/svelte-tailwind/toast';

vi.mock('$lib/states/auth.svelte', () => ({
	authState: {
		token: 'test-token',
		user: null,
		isAuthenticated: true,
		error: null,
		isLoading: false
	}
}));

vi.mock('$app/state', () => ({
	get page() {
		return { url: { pathname: '/agent' }, params: {} };
	}
}));

vi.mock('@moduix/svelte-tailwind/toast', () => ({
	toast: {
		error: vi.fn(),
		success: vi.fn(),
		info: vi.fn(),
		warning: vi.fn()
	}
}));

type RecorderHandler<T> = ((event: T) => void) | null;

class MockMediaRecorder {
	static isTypeSupported = vi.fn(
		(type: string) => type === 'audio/webm;codecs=opus' || type === 'audio/ogg;codecs=opus'
	);
	static instances: MockMediaRecorder[] = [];

	state: 'inactive' | 'recording' | 'paused' = 'inactive';
	mimeType: string;
	ondataavailable: RecorderHandler<{ data: Blob }> = null;
	onstop: RecorderHandler<undefined> = null;
	onerror: RecorderHandler<undefined> = null;

	constructor(_stream: MediaStream, options?: { mimeType?: string }) {
		this.mimeType = options?.mimeType ?? '';
		MockMediaRecorder.instances.push(this);
	}

	start() {
		this.state = 'recording';
	}

	pause() {
		if (this.state === 'recording') this.state = 'paused';
	}

	resume() {
		if (this.state === 'paused') this.state = 'recording';
	}

	stop() {
		if (this.state === 'inactive') return;
		this.state = 'inactive';
		this.ondataavailable?.({ data: new Blob(['audio'], { type: this.mimeType || 'audio/webm' }) });
		this.onstop?.(undefined);
	}
}

const fetchMock = vi.fn();
const onsubmit = vi.fn();

let clockNow = 0;
let restoreDateNow: (() => void) | null = null;

function advanceClock(ms: number) {
	clockNow += ms;
}

function stubMediaCapture() {
	const stopTrack = vi.fn();
	const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
	const getUserMedia = vi.fn().mockResolvedValue(stream);

	Object.defineProperty(navigator, 'mediaDevices', {
		configurable: true,
		value: { getUserMedia }
	});
	vi.stubGlobal('MediaRecorder', MockMediaRecorder);
	vi.stubGlobal('fetch', fetchMock);

	return { getUserMedia, stopTrack };
}

function jsonResponse(data: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => data
	};
}

async function quickTap(mic: HTMLElement) {
	await fireEvent.pointerDown(mic);
	await fireEvent.pointerUp(mic);
}

async function startLatchedRecording(mic: HTMLElement) {
	await quickTap(mic);
	await waitFor(() => expect(mic.getAttribute('aria-pressed')).toBe('true'));
	// Past the 300ms minimum so the stop path actually calls the API.
	advanceClock(400);
}

function getMic(): HTMLElement {
	return screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });
}

function getTextarea(): HTMLTextAreaElement {
	return screen.getByLabelText('Message to Gefifi') as HTMLTextAreaElement;
}

async function setDraft(text: string, caret: number) {
	const textarea = getTextarea();
	await fireEvent.input(textarea, { target: { value: text } });
	textarea.setSelectionRange(caret, caret);
	return textarea;
}

function deferGetUserMedia() {
	const { getUserMedia } = stubMediaCapture();
	const pending: Array<{
		resolve: (stream: MediaStream) => void;
		reject: (reason?: unknown) => void;
	}> = [];

	getUserMedia.mockImplementation(
		() =>
			new Promise<MediaStream>((resolve, reject) => {
				pending.push({ resolve, reject });
			})
	);

	return pending;
}

function renderComposer(props: Record<string, unknown> = {}) {
	return render(AgentComposer, {
		props: { onsubmit, dictationScope: '/agent/a', ...props }
	});
}

describe('AgentComposer page context', () => {
	it('hides generic home context and shows the concrete record context', async () => {
		const { unmount } = renderComposer({ context: { surface: 'home' } });
		expect(screen.queryByText(/Context:/)).not.toBeInTheDocument();
		unmount();

		renderComposer({
			context: {
				surface: 'request',
				entityType: 'request',
				entityId: 'wr-waterproofing',
				requestType: 'work',
				title: 'Bathroom waterproofing — 2BHK'
			}
		});
		expect(screen.getByText('Context: Bathroom waterproofing — 2BHK')).toBeInTheDocument();
	});
});

describe('AgentComposer dictation', () => {
	beforeEach(() => {
		clockNow = Date.parse('2026-11-30T00:00:00Z');
		const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => clockNow);
		restoreDateNow = () => dateNowSpy.mockRestore();
		fetchMock.mockReset();
		onsubmit.mockReset();
		vi.mocked(toast.error).mockClear();
		MockMediaRecorder.instances = [];
		fetchMock.mockResolvedValue(jsonResponse({ text: 'there', raw: 'there', cleaned: true }));
		stubMediaCapture();
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		restoreDateNow?.();
		restoreDateNow = null;
	});

	it('latches on a quick tap and posts to the dictation endpoint on the second tap', async () => {
		renderComposer();

		const mic = getMic();
		await startLatchedRecording(mic);
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		await quickTap(mic);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

		const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain('/api/dictation/transcribe');
		expect(options.method).toBe('POST');
		expect((options.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
		expect(options.signal).toBeInstanceOf(AbortSignal);

		const body = options.body as FormData;
		expect(body).toBeInstanceOf(FormData);
		expect(body.get('cleanup')).toBe('true');
		expect(body.get('durationMs')).toMatch(/^\d+$/);
		expect(body.get('audio')).toBeInstanceOf(File);
	});

	it('inserts the transcript at the caret and never sends automatically', async () => {
		renderComposer();

		const textarea = await setDraft('Hi ', 3);
		const mic = getMic();

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() => expect(textarea.value).toBe('Hi there'));
		expect(textarea.selectionStart).toBe('Hi there'.length);
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('inserts nothing when the backend returns blank text', async () => {
		fetchMock.mockResolvedValue(jsonResponse({ text: '   ', raw: '   ', cleaned: true }));
		renderComposer();

		const textarea = await setDraft('Hi ', 3);
		const mic = getMic();

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(textarea.value).toBe('Hi ');
	});

	it('cancels a latched recording without posting audio', async () => {
		const { stopTrack } = stubMediaCapture();
		renderComposer();

		const mic = getMic();
		await startLatchedRecording(mic);

		await fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }));

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(stopTrack).toHaveBeenCalled();
		expect(screen.queryByRole('button', { name: 'Cancel dictation' })).toBeNull();
	});

	it('cancels dictation when the dictation scope changes while recording', async () => {
		const { stopTrack } = stubMediaCapture();
		const { rerender } = renderComposer({ dictationScope: '/agent/a' });

		const mic = getMic();
		await startLatchedRecording(mic);

		await rerender({ dictationScope: '/agent/b' });

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(stopTrack).toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('discards a transcript when the dictation scope changes while transcribing', async () => {
		let resolveFetch!: (value: unknown) => void;
		fetchMock.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveFetch = resolve;
				})
		);

		const { rerender } = renderComposer({ dictationScope: '/agent/a' });
		const textarea = await setDraft('Hi ', 3);
		const mic = getMic();

		await startLatchedRecording(mic);
		await quickTap(mic);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

		await rerender({ dictationScope: '/agent/b' });
		resolveFetch(jsonResponse({ text: 'there', raw: 'there', cleaned: true }));

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(textarea.value).toBe('Hi ');
	});

	it('cancels the capture and releases the microphone on unmount', async () => {
		const { stopTrack } = stubMediaCapture();
		const { unmount } = renderComposer();

		const mic = getMic();
		await startLatchedRecording(mic);

		unmount();

		expect(stopTrack).toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('pauses recording while the tab is hidden and resumes when visible', async () => {
		renderComposer();

		const mic = getMic();
		await startLatchedRecording(mic);
		const recorder = MockMediaRecorder.instances.at(-1);
		expect(recorder?.state).toBe('recording');

		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
		await fireEvent(document, new Event('visibilitychange'));

		expect(recorder?.state).toBe('paused');
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');
		expect(fetchMock).not.toHaveBeenCalled();

		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
		await fireEvent(document, new Event('visibilitychange'));

		expect(recorder?.state).toBe('recording');
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		advanceClock(400);
		await quickTap(mic);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
	});

	it('shows a clear toast when dictation is not configured', async () => {
		fetchMock.mockResolvedValue(jsonResponse({ message: 'Dictation is not configured.' }, 503));
		renderComposer();

		const mic = getMic();
		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Dictation isn't configured",
				expect.objectContaining({
					description: expect.stringContaining('Type your message instead')
				})
			)
		);
	});

	it.each([
		[413, 'Recording is too long. Keep it under 2 minutes.'],
		[429, 'Dictation is busy, try again in a moment.'],
		[504, 'Dictation timed out. Try a shorter recording.']
	])('maps a %i transcription error to a specific message', async (status, description) => {
		fetchMock.mockResolvedValue(jsonResponse({ message: 'failed' }, status));
		renderComposer();

		const textarea = await setDraft('Hi ', 3);
		const mic = getMic();

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Couldn't transcribe dictation",
				expect.objectContaining({ description })
			)
		);
		expect(textarea.value).toBe('Hi ');
	});

	it('starts and stops from keyboard activation', async () => {
		renderComposer();

		const mic = getMic();
		mic.focus();
		await fireEvent.keyDown(mic, { key: ' ' });

		await waitFor(() => expect(mic.getAttribute('aria-pressed')).toBe('true'));
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		advanceClock(400);
		await fireEvent.keyDown(mic, { key: ' ' });

		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
	});

	it('disables sending but keeps attachments available while recording', async () => {
		renderComposer();
		await setDraft('Draft while dictating', 0);

		const mic = getMic();
		await startLatchedRecording(mic);

		expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
		expect(screen.getByRole('button', { name: 'Attach files' })).not.toBeDisabled();

		await fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('reports unsupported browsers without calling the API', async () => {
		vi.stubGlobal('MediaRecorder', undefined);
		renderComposer();

		const mic = getMic();
		await fireEvent.click(mic);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Dictation isn't supported in this browser",
				expect.objectContaining({
					description: expect.stringContaining('browser with microphone recording')
				})
			)
		);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('reports a denied microphone permission', async () => {
		const { getUserMedia } = stubMediaCapture();
		getUserMedia.mockRejectedValueOnce(
			Object.assign(new Error('denied'), { name: 'NotAllowedError' })
		);
		renderComposer();

		const mic = getMic();
		await fireEvent.click(mic);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				'Microphone unavailable',
				expect.objectContaining({
					description: expect.stringContaining('Microphone access was blocked')
				})
			)
		);
		expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('reports a missing microphone', async () => {
		const { getUserMedia } = stubMediaCapture();
		getUserMedia.mockRejectedValueOnce(
			Object.assign(new Error('missing'), { name: 'NotFoundError' })
		);
		renderComposer();

		await fireEvent.click(getMic());

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				'Microphone unavailable',
				expect.objectContaining({
					description: expect.stringContaining('No microphone was found')
				})
			)
		);
	});

	it('reports a microphone that another app is using', async () => {
		const { getUserMedia } = stubMediaCapture();
		getUserMedia.mockRejectedValueOnce(
			Object.assign(new Error('busy'), { name: 'NotReadableError' })
		);
		renderComposer();

		await fireEvent.click(getMic());

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				'Microphone unavailable',
				expect.objectContaining({
					description: expect.stringContaining('microphone is in use')
				})
			)
		);
	});

	it('reports a browser without getUserMedia', async () => {
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: {}
		});
		renderComposer();

		await fireEvent.click(getMic());

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Dictation isn't supported in this browser",
				expect.anything()
			)
		);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('keeps ownership when a cancelled permission request resolves after a restart', async () => {
		const pending = deferGetUserMedia();
		renderComposer();

		const mic = getMic();

		// Start A and cancel while its permission request is still pending.
		await quickTap(mic);
		expect(mic.getAttribute('aria-label')).toBe('Requesting microphone…');
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }));
		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);

		// Start B before A's getUserMedia call resolves.
		await quickTap(mic);
		expect(mic.getAttribute('aria-label')).toBe('Requesting microphone…');
		expect(pending).toHaveLength(2);

		// A resolves late: its stream must be stopped, and it must not become active.
		const stopA = vi.fn();
		pending[0].resolve({
			getTracks: () => [{ stop: stopA }]
		} as unknown as MediaStream);
		await waitFor(() => expect(stopA).toHaveBeenCalled());
		expect(mic.getAttribute('aria-label')).toBe('Requesting microphone…');

		// B resolves and records normally.
		const stopB = vi.fn();
		pending[1].resolve({
			getTracks: () => [{ stop: stopB }]
		} as unknown as MediaStream);
		await waitFor(() => expect(mic.getAttribute('aria-pressed')).toBe('true'));
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		advanceClock(400);
		await quickTap(mic);

		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		expect(stopB).toHaveBeenCalled();
	});
});

describe('AgentComposer keyboard behavior', () => {
	const originalMatchMedia = window.matchMedia;
	const originalTouchPoints = navigator.maxTouchPoints;

	function stubMobileKeyboard() {
		window.matchMedia = vi.fn().mockImplementation((query: string) => ({
			matches: query === '(pointer: coarse)',
			media: query,
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			dispatchEvent: vi.fn()
		})) as unknown as typeof window.matchMedia;
		Object.defineProperty(navigator, 'maxTouchPoints', {
			configurable: true,
			value: 5
		});
	}

	beforeEach(() => {
		onsubmit.mockReset();
	});

	afterEach(() => {
		cleanup();
		window.matchMedia = originalMatchMedia;
		Object.defineProperty(navigator, 'maxTouchPoints', {
			configurable: true,
			value: originalTouchPoints
		});
	});

	it('sends on Enter with a physical keyboard', async () => {
		renderComposer();
		const textarea = getTextarea();
		await fireEvent.input(textarea, { target: { value: 'Desktop line' } });

		const enter = new KeyboardEvent('keydown', {
			key: 'Enter',
			bubbles: true,
			cancelable: true
		});
		textarea.dispatchEvent(enter);

		expect(enter.defaultPrevented).toBe(true);
		await waitFor(() => expect(onsubmit).toHaveBeenCalledTimes(1));
		expect(onsubmit).toHaveBeenCalledWith({ message: 'Desktop line', files: [] });
	});

	it('inserts a newline on a mobile keyboard and sends from the button', async () => {
		stubMobileKeyboard();
		renderComposer();
		const textarea = getTextarea();
		await fireEvent.input(textarea, { target: { value: 'Mobile line' } });

		const enter = new KeyboardEvent('keydown', {
			key: 'Enter',
			bubbles: true,
			cancelable: true
		});
		textarea.dispatchEvent(enter);

		expect(enter.defaultPrevented).toBe(false);
		expect(onsubmit).not.toHaveBeenCalled();

		await fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
		await waitFor(() => expect(onsubmit).toHaveBeenCalledTimes(1));
		expect(onsubmit).toHaveBeenCalledWith({ message: 'Mobile line', files: [] });
	});
});
