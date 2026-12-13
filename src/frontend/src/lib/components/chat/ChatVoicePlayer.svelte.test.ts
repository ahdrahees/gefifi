import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChatVoicePlayer from './ChatVoicePlayer.svelte';

const wavesurfer = vi.hoisted(() => {
	const state = {
		failLoads: 0,
		instances: [] as Array<Record<string, unknown>>
	};

	const create = vi.fn((options: Record<string, unknown>) => {
		const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
		const emit = (event: string, ...args: unknown[]) => {
			for (const handler of handlers.get(event) ?? []) handler(...args);
		};

		const instance = {
			options,
			load: vi.fn(async () => {
				if (state.failLoads > 0) {
					state.failLoads -= 1;
					throw new Error('decode failed');
				}
				emit('ready', 41.16);
			}),
			play: vi.fn(async () => emit('play')),
			pause: vi.fn(() => emit('pause')),
			getDuration: vi.fn(() => 41.16),
			on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
				handlers.set(event, [...(handlers.get(event) ?? []), handler]);
			}),
			unAll: vi.fn(),
			destroy: vi.fn(),
			emit,
			handlers
		};

		state.instances.push(instance);
		return instance;
	});

	return { state, create };
});

vi.mock('wavesurfer.js', () => ({ default: { create: wavesurfer.create } }));

const api = vi.hoisted(() => ({ signChatVoiceUrl: vi.fn() }));

vi.mock('$lib/api', () => ({ default: api }));

function lastInstance() {
	return wavesurfer.state.instances.at(-1) as {
		play: ReturnType<typeof vi.fn>;
		pause: ReturnType<typeof vi.fn>;
		emit: (event: string, ...args: unknown[]) => void;
	};
}

describe('ChatVoicePlayer', () => {
	beforeEach(() => {
		wavesurfer.state.failLoads = 0;
		wavesurfer.state.instances.length = 0;
		wavesurfer.create.mockClear();
		api.signChatVoiceUrl.mockReset();
		api.signChatVoiceUrl.mockResolvedValue({ url: 'https://example.test/fresh.webm' });
	});

	afterEach(() => {
		cleanup();
	});

	it('shows the stored duration without loading the audio', () => {
		render(ChatVoicePlayer, {
			props: {
				src: 'https://example.test/voice.webm',
				chatId: 'chat-plumbing',
				fallbackSrc: 'chat-plumbing/voice.webm',
				duration: 6,
				label: 'Voice message from Meera Rao'
			}
		});

		expect(screen.getByText('0:00/0:06')).toBeInTheDocument();
		expect(wavesurfer.create).not.toHaveBeenCalled();
	});

	it('loads and plays on tap, then uses the decoded duration', async () => {
		render(ChatVoicePlayer, {
			props: {
				src: 'https://example.test/voice.webm',
				chatId: 'chat-plumbing',
				fallbackSrc: 'chat-plumbing/voice.webm',
				duration: 60,
				label: 'Voice message from Meera Rao'
			}
		});

		await fireEvent.click(
			screen.getByRole('button', { name: 'Play Voice message from Meera Rao' })
		);

		await waitFor(() => expect(wavesurfer.create).toHaveBeenCalledTimes(1));
		expect(wavesurfer.create.mock.calls[0][0]).toMatchObject({ backend: 'WebAudio' });

		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Pause Voice message from Meera Rao' })
			).toBeInTheDocument()
		);
		expect(screen.getByText('0:00/0:41')).toBeInTheDocument();

		lastInstance().emit('timeupdate', 12.4);
		await waitFor(() => expect(screen.getByText('0:12/0:41')).toBeInTheDocument());
	});

	it('pauses when the control is tapped again', async () => {
		render(ChatVoicePlayer, {
			props: {
				src: 'https://example.test/voice.webm',
				duration: 6,
				label: 'Voice message from Meera Rao'
			}
		});

		await fireEvent.click(
			screen.getByRole('button', { name: 'Play Voice message from Meera Rao' })
		);
		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Pause Voice message from Meera Rao' })
			).toBeInTheDocument()
		);

		await fireEvent.click(
			screen.getByRole('button', { name: 'Pause Voice message from Meera Rao' })
		);
		await waitFor(() => expect(lastInstance().pause).toHaveBeenCalled());
		expect(screen.getByRole('button', { name: 'Play Voice message from Meera Rao' })).toBeVisible();
	});

	it('pauses the previous voice message when another starts', async () => {
		render(ChatVoicePlayer, {
			props: { src: 'https://example.test/one.webm', duration: 6, label: 'Voice one' }
		});
		render(ChatVoicePlayer, {
			props: { src: 'https://example.test/two.webm', duration: 6, label: 'Voice two' }
		});

		const instances = wavesurfer.state.instances as unknown as Array<{
			pause: ReturnType<typeof vi.fn>;
		}>;

		await fireEvent.click(screen.getByRole('button', { name: 'Play Voice one' }));
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Pause Voice one' })).toBeInTheDocument()
		);

		await fireEvent.click(screen.getByRole('button', { name: 'Play Voice two' }));
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Pause Voice two' })).toBeInTheDocument()
		);

		expect(instances[0].pause).toHaveBeenCalledTimes(1);
		expect(instances[1].pause).not.toHaveBeenCalled();
		expect(screen.getByRole('button', { name: 'Play Voice one' })).toBeInTheDocument();
	});

	it('falls back to the media element backend when decoding fails', async () => {
		wavesurfer.state.failLoads = 1;

		render(ChatVoicePlayer, {
			props: {
				src: 'https://example.test/legacy.webm',
				duration: 6,
				label: 'Voice message from Meera Rao'
			}
		});

		await fireEvent.click(
			screen.getByRole('button', { name: 'Play Voice message from Meera Rao' })
		);

		await waitFor(() => expect(wavesurfer.create).toHaveBeenCalledTimes(2));
		expect(wavesurfer.create.mock.calls.map((call) => call[0].backend)).toEqual([
			'WebAudio',
			'MediaElement'
		]);
	});

	it('reports unavailable audio when both backends fail', async () => {
		wavesurfer.state.failLoads = 2;

		render(ChatVoicePlayer, {
			props: {
				src: 'https://example.test/broken.webm',
				duration: 6,
				label: 'Voice message from Meera Rao'
			}
		});

		await fireEvent.click(
			screen.getByRole('button', { name: 'Play Voice message from Meera Rao' })
		);

		expect(await screen.findByText('Voice message unavailable')).toBeInTheDocument();
	});

	it('stays unavailable when even a renewed link cannot load', async () => {
		wavesurfer.state.failLoads = 4;

		render(ChatVoicePlayer, {
			props: {
				src: 'https://example.test/expired.webm',
				chatId: 'chat-plumbing',
				fallbackSrc: 'chat-plumbing/expired.webm',
				duration: 6,
				label: 'Voice message from Meera Rao'
			}
		});

		await fireEvent.click(
			screen.getByRole('button', { name: 'Play Voice message from Meera Rao' })
		);
		expect(await screen.findByText('Voice message unavailable')).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

		await waitFor(() =>
			expect(api.signChatVoiceUrl).toHaveBeenCalledWith(
				'chat-plumbing',
				'chat-plumbing/expired.webm'
			)
		);
		expect(await screen.findByText('Voice message unavailable')).toBeInTheDocument();
	});
});
