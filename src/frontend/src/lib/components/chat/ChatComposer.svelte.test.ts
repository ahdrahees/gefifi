// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChatComposer from './ChatComposer.svelte';

type Handler<T> = ((event: T) => void) | null;

class MockMediaRecorder {
	static isTypeSupported = vi.fn(() => true);
	static instances: MockMediaRecorder[] = [];

	state: 'inactive' | 'recording' | 'paused' = 'inactive';
	mimeType: string;
	ondataavailable: Handler<{ data: Blob }> = null;
	onstop: Handler<undefined> = null;
	onerror: Handler<undefined> = null;

	constructor(_stream: MediaStream, options?: { mimeType?: string }) {
		this.mimeType = options?.mimeType ?? 'audio/webm';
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
		this.ondataavailable?.({
			data: new Blob(['audio'], { type: this.mimeType })
		});
		this.onstop?.(undefined);
	}
}

const getUserMedia = vi.fn();
const onvoicesend = vi.fn();
let clockNow = 0;
let restoreDateNow: (() => void) | null = null;

function stubCapture() {
	const stopTrack = vi.fn();
	const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
	getUserMedia.mockResolvedValue(stream);

	Object.defineProperty(navigator, 'mediaDevices', {
		configurable: true,
		value: { getUserMedia }
	});
	vi.stubGlobal('MediaRecorder', MockMediaRecorder);
}

function renderComposer() {
	return render(ChatComposer, {
		otherName: 'Meera Rao',
		onvoicesend
	});
}

function getMic() {
	return screen.getByRole('button', { name: 'Hold to record and send, tap to review' });
}

describe('ChatComposer voice combo', () => {
	beforeEach(() => {
		clockNow = Date.parse('2026-12-13T00:00:00Z');
		const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => clockNow);
		restoreDateNow = () => dateNowSpy.mockRestore();
		getUserMedia.mockReset();
		onvoicesend.mockReset();
		MockMediaRecorder.instances = [];
		stubCapture();
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		restoreDateNow?.();
		restoreDateNow = null;
	});

	it('shows a single send button as soon as there is a message', async () => {
		renderComposer();

		expect(getMic()).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Send message' })).not.toBeInTheDocument();

		const textarea = screen.getByLabelText('Message Meera Rao');
		await fireEvent.input(textarea, { target: { value: 'Hello' } });

		expect(screen.getByRole('button', { name: 'Send message' })).toBeInTheDocument();
		expect(
			screen.queryByRole('button', { name: 'Hold to record and send, tap to review' })
		).not.toBeInTheDocument();
	});

	it('taps to record, allows pause and resume, then sends from the panel', async () => {
		renderComposer();

		await fireEvent.pointerDown(getMic());
		await waitFor(() => expect(screen.getByText(/Recording/)).toBeInTheDocument());

		await fireEvent.pointerUp(window);
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Pause recording' })).toBeInTheDocument()
		);

		const recorder = MockMediaRecorder.instances.at(-1);
		expect(recorder?.state).toBe('recording');

		await fireEvent.click(screen.getByRole('button', { name: 'Pause recording' }));
		expect(recorder?.state).toBe('paused');

		// Paused time must not inflate the voice duration.
		clockNow += 5000;
		await fireEvent.click(screen.getByRole('button', { name: 'Resume recording' }));
		expect(recorder?.state).toBe('recording');
		clockNow += 1000;

		await fireEvent.click(screen.getByRole('button', { name: 'Send voice message' }));

		await waitFor(() => expect(onvoicesend).toHaveBeenCalledTimes(1));
		const payload = onvoicesend.mock.calls[0][0] as { blob: Blob; duration: number };
		expect(payload.blob).toBeInstanceOf(Blob);
		expect(payload.duration).toBe(1);
		expect(screen.queryByText(/Recording/)).not.toBeInTheDocument();
	});

	it('holds to record and sends as soon as the pointer is released', async () => {
		renderComposer();

		await fireEvent.pointerDown(getMic());
		await waitFor(() => expect(screen.getByText(/Recording/)).toBeInTheDocument());

		clockNow += 600;
		await fireEvent.pointerUp(window);

		await waitFor(() => expect(onvoicesend).toHaveBeenCalledTimes(1));
		expect(screen.queryByText(/Recording/)).not.toBeInTheDocument();
	});

	it('discards a tapped recording without sending it', async () => {
		renderComposer();

		await fireEvent.pointerDown(getMic());
		await waitFor(() => expect(screen.getByText(/Recording/)).toBeInTheDocument());

		await fireEvent.pointerUp(window);
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Discard recording' })).toBeInTheDocument()
		);

		await fireEvent.click(screen.getByRole('button', { name: 'Discard recording' }));

		await waitFor(() => expect(screen.queryByText(/Recording/)).not.toBeInTheDocument());
		expect(onvoicesend).not.toHaveBeenCalled();
	});
});
