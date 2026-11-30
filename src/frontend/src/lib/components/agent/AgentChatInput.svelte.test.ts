import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AgentChatInput from './AgentChatInput.svelte';

vi.mock('$lib/stores/auth', async () => {
	const { writable } = await import('svelte/store');
	return {
		authStore: writable({ token: 'test-token', user: null, isAuthenticated: true })
	};
});

type RecorderHandler<T> = ((event: T) => void) | null;

class MockMediaRecorder {
	static isTypeSupported = vi.fn(
		(type: string) => type === 'audio/webm;codecs=opus' || type === 'audio/ogg;codecs=opus'
	);

	state: 'inactive' | 'recording' = 'inactive';
	mimeType: string;
	ondataavailable: RecorderHandler<{ data: Blob }> = null;
	onstop: RecorderHandler<undefined> = null;
	onerror: RecorderHandler<undefined> = null;

	constructor(_stream: MediaStream, options?: { mimeType?: string }) {
		this.mimeType = options?.mimeType ?? '';
	}

	start() {
		this.state = 'recording';
	}

	stop() {
		if (this.state === 'inactive') return;
		this.state = 'inactive';
		this.ondataavailable?.({ data: new Blob(['audio'], { type: this.mimeType || 'audio/webm' }) });
		this.onstop?.(undefined);
	}
}

const fetchMock = vi.fn();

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
	// jsdom has no Web Audio API. Dictation must fall back to the CSS wave.
	vi.stubGlobal('AudioContext', undefined);
	vi.stubGlobal('webkitAudioContext', undefined);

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

function getTextarea(): HTMLTextAreaElement {
	return screen.getByPlaceholderText('Type your message here...') as HTMLTextAreaElement;
}

async function setDraft(text: string, caret: number) {
	const textarea = getTextarea();
	await fireEvent.input(textarea, { target: { value: text } });
	textarea.setSelectionRange(caret, caret);
	return textarea;
}

function deferGetUserMedia() {
	const getUserMedia = vi.mocked(navigator.mediaDevices.getUserMedia);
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

describe('AgentChatInput dictation', () => {
	beforeEach(() => {
		clockNow = Date.parse('2026-11-30T00:00:00Z');
		const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => clockNow);
		restoreDateNow = () => dateNowSpy.mockRestore();
		fetchMock.mockReset();
		fetchMock.mockResolvedValue(jsonResponse({ text: 'there', raw: 'there', cleaned: true }));
		stubMediaCapture();
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		restoreDateNow?.();
		restoreDateNow = null;
	});

	it('latches on a quick tap and posts to the dictation endpoint on the second tap', async () => {
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		await quickTap(mic);

		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

		const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain('/api/dictation/transcribe');
		expect(options.method).toBe('POST');
		expect((options.headers as Record<string, string>).Authorization).toBe('Bearer test-token');

		const body = options.body as FormData;
		expect(body).toBeInstanceOf(FormData);
		expect(body.get('cleanup')).toBe('true');
		expect(body.get('durationMs')).toMatch(/^\d+$/);
		expect(body.get('audio')).toBeInstanceOf(File);
	});

	it('shows a 44-bar waveform and fades the textarea while recording, then clears it', async () => {
		render(AgentChatInput);

		const textarea = getTextarea();
		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		expect(screen.queryByTestId('dictation-wave')).toBeNull();

		await startLatchedRecording(mic);

		const wave = screen.getByTestId('dictation-wave');
		expect(wave.classList.contains('wave-fallback')).toBe(true);
		expect(wave.querySelectorAll('i')).toHaveLength(44);
		expect(textarea.classList.contains('opacity-0')).toBe(true);

		await quickTap(mic);

		await waitFor(() => expect(screen.queryByTestId('dictation-wave')).toBeNull());
		expect(textarea.classList.contains('opacity-0')).toBe(false);
	});

	it('cancels a latched recording without posting audio', async () => {
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		await fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }));

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(screen.queryByTestId('dictation-wave')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Cancel dictation' })).toBeNull();
	});

	it('keeps ownership when a cancelled permission request resolves after a restart', async () => {
		const pending = deferGetUserMedia();
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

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

	it('cancels dictation when the chat scope changes while recording', async () => {
		const { stopTrack } = stubMediaCapture();
		const { rerender } = render(AgentChatInput, { dictationScope: '/agent/a' });

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		await rerender({ dictationScope: '/agent/b' });

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(stopTrack).toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('discards a transcript when the chat scope changes while transcribing', async () => {
		let resolveFetch!: (value: unknown) => void;
		fetchMock.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveFetch = resolve;
				})
		);

		const { rerender } = render(AgentChatInput, { dictationScope: '/agent/a' });

		const textarea = getTextarea();
		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

		await rerender({ dictationScope: '/agent/b' });
		resolveFetch(jsonResponse({ text: 'there', raw: 'there', cleaned: true }));

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(textarea.value).toBe('');
	});

	it('does not move focus to the textarea when Space activates the mic', async () => {
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });
		const textarea = getTextarea();

		mic.focus();
		expect(document.activeElement).toBe(mic);

		await fireEvent.keyDown(mic, { key: ' ' });

		expect(document.activeElement).toBe(mic);
		expect(document.activeElement).not.toBe(textarea);
		await waitFor(() => expect(mic.getAttribute('aria-pressed')).toBe('true'));
	});

	it('keeps the textarea read-only while the microphone request is pending', async () => {
		deferGetUserMedia();
		render(AgentChatInput);

		const textarea = getTextarea();
		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await quickTap(mic);
		expect(mic.getAttribute('aria-label')).toBe('Requesting microphone…');
		await waitFor(() => expect(textarea.readOnly).toBe(true));

		await fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }));
		await waitFor(() => expect(textarea.readOnly).toBe(false));
	});

	it('ignores repeated Space keydowns on the mic', async () => {
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });
		const textarea = getTextarea();

		mic.focus();
		await fireEvent.keyDown(mic, { key: ' ' });
		await waitFor(() => expect(mic.getAttribute('aria-pressed')).toBe('true'));

		await fireEvent.keyDown(mic, { key: ' ', repeat: true });

		expect(mic.getAttribute('aria-pressed')).toBe('true');
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');
		expect(document.activeElement).toBe(mic);
		expect(document.activeElement).not.toBe(textarea);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('starts and stops from an accessibility click', async () => {
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await fireEvent.click(mic);
		await waitFor(() => expect(mic.getAttribute('aria-pressed')).toBe('true'));
		expect(mic.getAttribute('aria-label')).toBe('Stop dictation');

		advanceClock(400);
		await fireEvent.click(mic);

		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
	});

	it('does not show a transcription error after switching chats when the request rejects', async () => {
		let rejectFetch!: (reason?: unknown) => void;
		fetchMock.mockImplementation(
			() =>
				new Promise((_resolve, reject) => {
					rejectFetch = reject;
				})
		);

		const { rerender } = render(AgentChatInput, { dictationScope: '/agent/a' });

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

		await rerender({ dictationScope: '/agent/b' });
		rejectFetch(new Error('network down'));

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(
			screen.queryByText("Couldn't transcribe. Check microphone access and try again.")
		).toBeNull();
	});

	it('does not show an API error after switching chats', async () => {
		let resolveFetch!: (value: unknown) => void;
		fetchMock.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveFetch = resolve;
				})
		);

		const { rerender } = render(AgentChatInput, { dictationScope: '/agent/a' });

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

		await rerender({ dictationScope: '/agent/b' });
		resolveFetch(jsonResponse({ message: 'upstream failed' }, 502));

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(
			screen.queryByText("Couldn't transcribe. Check microphone access and try again.")
		).toBeNull();
	});

	it('inserts the transcript at the captured caret', async () => {
		render(AgentChatInput);

		const textarea = await setDraft('Hi ', 3);
		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() => expect(textarea.value).toBe('Hi there'));
		expect(textarea.selectionStart).toBe('Hi there'.length);
	});

	it('inserts nothing when the backend returns empty text', async () => {
		fetchMock.mockResolvedValue(jsonResponse({ text: '   ', raw: '   ', cleaned: true }));
		render(AgentChatInput);

		const textarea = await setDraft('Hi ', 3);
		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() =>
			expect(mic.getAttribute('aria-label')).toBe('Hold to dictate, tap to lock')
		);
		expect(textarea.value).toBe('Hi ');
	});

	it('shows the inline error and does not insert when transcription fails', async () => {
		fetchMock.mockResolvedValue(jsonResponse({ message: 'upstream failed' }, 502));
		render(AgentChatInput);

		const textarea = await setDraft('Hi ', 3);
		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() =>
			expect(
				screen.getByText("Couldn't transcribe. Check microphone access and try again.")
			).toBeTruthy()
		);
		expect(textarea.value).toBe('Hi ');
	});

	it('maps 429 and 503 errors to specific messages', async () => {
		fetchMock.mockResolvedValue(jsonResponse({ message: 'busy' }, 429));
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() =>
			expect(screen.getByText('Dictation is busy, try again in a moment.')).toBeTruthy()
		);
	});

	it('maps a 504 timeout to a specific message', async () => {
		fetchMock.mockResolvedValue(jsonResponse({ message: 'timeout' }, 504));
		render(AgentChatInput);

		const mic = screen.getByRole('button', { name: 'Hold to dictate, tap to lock' });

		await startLatchedRecording(mic);
		await quickTap(mic);

		await waitFor(() =>
			expect(
				screen.getByText('Dictation timed out. Try a shorter recording.')
			).toBeTruthy()
		);
	});
});
