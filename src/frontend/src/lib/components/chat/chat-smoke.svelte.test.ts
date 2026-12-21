import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Chat } from '$lib/types';
import ChatListPane from './ChatListPane.svelte';
import ChatMessageItem from './ChatMessageItem.svelte';
import ChatThread from './ChatThread.svelte';

const mocks = vi.hoisted(() => {
	const chats = [
		{
			id: 'chat-plumbing',
			participants: ['local-customer', 'local-expert-2'],
			workRequestId: 'wr-plumbing',
			createdAt: '2026-12-07T18:21:34.545Z',
			updatedAt: '2026-12-08T16:21:34.545Z',
			lastMessage: {
				id: 'msg-3',
				content: 'I have the contract ready for your signature.',
				timestamp: '2026-12-08T16:21:34.545Z',
				senderId: 'local-customer'
			}
		},
		{
			id: 'chat-cement',
			participants: ['local-customer', 'local-supplier-2'],
			materialRequestId: 'mr-cement',
			createdAt: '2026-12-06T18:21:34.545Z',
			updatedAt: '2026-12-07T18:21:34.545Z',
			lastMessage: {
				id: 'msg-c3',
				content: 'Can you confirm the site gate timing for delivery?',
				timestamp: '2026-12-07T18:21:34.545Z',
				senderId: 'local-supplier-2'
			}
		}
	];

	const messages = [
		{
			id: 'msg-1',
			senderId: 'local-expert-2',
			content: 'I can inspect the leak tomorrow morning.',
			timestamp: '2026-12-07T18:21:34.545Z',
			messageType: 'text' as const
		},
		{
			id: 'msg-2',
			senderId: 'local-customer',
			content: 'That works. The contract is in the request thread.',
			timestamp: '2026-12-08T15:21:34.545Z',
			messageType: 'text' as const
		}
	];

	return {
		chats,
		messages,
		authUser: null as { uid: string } | null,
		authCallback: null as ((user: unknown) => void) | null,
		subscribeToMessages: vi.fn(
			(
				_chatId: string,
				_callback: (messages: unknown[]) => void,
				_limit?: number,
				_options?: { onStatus?: (status: string) => void }
			) =>
				() => {}
		),
		subscribeToUserChats: vi.fn(
			(
				_userId: string,
				_callback: (chats: Chat[]) => void,
				_options?: { onStatus?: (status: string) => void }
			) =>
				() => {}
		),
		getUserChats: vi.fn(async () => chats),
		getUserById: vi.fn(async (id: string) => ({
			id,
			email: `${id}@example.test`,
			userType: id.includes('supplier') ? 'supplier' : 'expert',
			profile: {
				fullName: id.includes('supplier') ? 'Naseem Traders' : 'Meera Rao',
				companyName: id.includes('supplier') ? 'Naseem Traders' : undefined,
				expertise: 'Plumbing',
				category: 'Cement, Steel'
			},
			createdAt: '',
			updatedAt: ''
		})),
		getChatById: vi.fn(async () => chats[0]),
		getChatMessages: vi.fn(
			async (
				_chatId: string,
				_options?: {
					limit?: number;
					offset?: number;
					latest?: boolean;
					before?: string;
					beforeId?: string;
				}
			) => ({
				messages,
				totalCount: messages.length,
				hasMore: false
			})
		),
		sendChatMessage: vi.fn(async (_chatId: string, data: { messageId?: string }) => ({
			id: data.messageId ?? 'sent-id',
			senderId: 'local-customer',
			content: '',
			timestamp: new Date().toISOString()
		}))
	};
});

vi.mock('$lib/api', () => {
	class ApiError extends Error {
		status = 500;
	}
	return {
		default: {
			getUserChats: mocks.getUserChats,
			getUserById: mocks.getUserById,
			getChatById: mocks.getChatById,
			getChatMessages: mocks.getChatMessages,
			sendChatMessage: mocks.sendChatMessage,
			uploadChatFile: vi.fn()
		},
		ApiError
	};
});

vi.mock('$lib/states/auth.svelte', () => ({
	authState: {
		user: {
			id: 'local-customer',
			userType: 'customer',
			email: 'ravi.menon@example.test',
			profile: { fullName: 'Ravi Menon' }
		},
		token: 'test-token',
		isAuthenticated: true,
		error: null,
		isLoading: false
	}
}));

vi.mock('$app/paths', () => ({
	resolve: (path: string) => path
}));

vi.mock('$app/navigation', () => ({
	replaceState: vi.fn(),
	afterNavigate: vi.fn()
}));

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/chat'),
		state: {}
	}
}));

vi.mock('$lib/firebase', () => ({
	auth: {},
	db: {},
	functions: {}
}));

vi.mock('firebase/auth', () => ({
	onAuthStateChanged: (_auth: unknown, callback: (user: unknown) => void) => {
		mocks.authCallback = callback;
		callback(mocks.authUser);
		return () => {};
	}
}));

vi.mock('$lib/services/realtimeChat', () => ({
	realtimeChatService: {
		subscribeToMessages: mocks.subscribeToMessages,
		subscribeToUserChats: mocks.subscribeToUserChats
	}
}));

vi.mock('$lib/agent/agentUi.svelte', () => ({
	openAgent: vi.fn()
}));

beforeEach(() => {
	vi.clearAllMocks();
	mocks.authUser = null;
	mocks.authCallback = null;
	mocks.subscribeToMessages.mockImplementation(() => () => {});
	mocks.subscribeToUserChats.mockImplementation(() => () => {});
	mocks.getUserChats.mockImplementation(async () => mocks.chats);
	mocks.getChatById.mockImplementation(async () => mocks.chats[0]);
	mocks.getChatMessages.mockImplementation(async () => ({
		messages: mocks.messages,
		totalCount: mocks.messages.length,
		hasMore: false
	}));
	Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
		configurable: true,
		value: vi.fn()
	});
});

afterEach(() => {
	cleanup();
});

function capturePollingTimers() {
	const active = new Map<number, () => void>();
	const originalSetInterval = globalThis.setInterval;
	const originalClearInterval = globalThis.clearInterval;
	let nextId = 5000;
	const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((
		handler: TimerHandler,
		timeout?: number,
		...args: unknown[]
	) => {
		if (timeout === 5000 && typeof handler === 'function') {
			const id = nextId++;
			active.set(id, () => handler());
			return id;
		}
		return (originalSetInterval as (...input: unknown[]) => unknown)(handler, timeout, ...args);
	}) as unknown as typeof setInterval);
	const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval').mockImplementation(((
		id?: unknown
	) => {
		if (typeof id === 'number' && active.delete(id)) return;
		(originalClearInterval as (input: unknown) => void)(id);
	}) as unknown as typeof clearInterval);

	return {
		active,
		runAll(): void {
			for (const callback of [...active.values()]) callback();
		},
		restore(): void {
			setIntervalSpy.mockRestore();
			clearIntervalSpy.mockRestore();
		}
	};
}

describe('chat redesign smoke', () => {
	it('renders the conversation list with the other participant', async () => {
		render(ChatListPane, { activeChatId: 'chat-plumbing' });

		await waitFor(() => {
			expect(screen.getByText('Meera Rao')).toBeInTheDocument();
		});
		expect(screen.getByText('Naseem Traders')).toBeInTheDocument();
		expect(screen.getByText('Supplier · Plumbing')).toBeInTheDocument();

		const activeRow = screen.getByText('Meera Rao').closest('a');
		expect(activeRow).toHaveAttribute('href', '/chat/chat-plumbing');
		expect(activeRow).toHaveAttribute('aria-current', 'page');
	});

	it('renders messages and sends through the REST route with a client messageId', async () => {
		render(ChatThread, { chatId: 'chat-plumbing' });

		await waitFor(() => {
			expect(screen.getByText('Meera Rao')).toBeInTheDocument();
		});
		expect(screen.getByText('I can inspect the leak tomorrow morning.')).toBeInTheDocument();

		const composer = screen.getByLabelText('Message Meera Rao');
		await fireEvent.input(composer, { target: { value: 'On my way.' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

		await waitFor(() => {
			expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1);
		});
		const payload = mocks.sendChatMessage.mock.calls[0][1] as {
			content: string;
			messageId: string;
		};
		expect(payload.content).toBe('On my way.');
		expect(payload.messageId).toBeTruthy();
	});

	it('shows a thumbnail preview and remove control for an attached document', async () => {
		render(ChatThread, { chatId: 'chat-plumbing' });

		await waitFor(() => {
			expect(screen.getByText('Meera Rao')).toBeInTheDocument();
		});

		const input = document.querySelector('input[type=file]') as HTMLInputElement | null;
		expect(input).not.toBeNull();

		const pdf = new File(['%PDF-1.7'], 'project-brief.pdf', { type: 'application/pdf' });
		Object.defineProperty(input, 'files', {
			configurable: true,
			value: [pdf]
		});
		await fireEvent.input(input!);

		await waitFor(() => {
			expect(screen.getByText('project-brief.pdf')).toBeInTheDocument();
		});
		expect(screen.getByRole('button', { name: 'Remove project-brief.pdf' })).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Remove project-brief.pdf' }));

		await waitFor(() => {
			expect(screen.queryByText('project-brief.pdf')).not.toBeInTheDocument();
		});
	});

	it('leaves Ask Gefifi to the app topbar instead of duplicating it in the thread', async () => {
		render(ChatThread, { chatId: 'chat-plumbing' });

		await waitFor(() => {
			expect(screen.getByText('Meera Rao')).toBeInTheDocument();
		});

		expect(screen.queryByRole('button', { name: /Ask Gefifi/i })).not.toBeInTheDocument();
	});

	it('adds a newline on a mobile keyboard and sends from the button', async () => {
		const originalMatchMedia = window.matchMedia;
		const originalTouchPoints = navigator.maxTouchPoints;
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

		try {
			render(ChatThread, { chatId: 'chat-plumbing' });

			await waitFor(() => {
				expect(screen.getByText('Meera Rao')).toBeInTheDocument();
			});

			const composer = screen.getByLabelText('Message Meera Rao');
			await fireEvent.input(composer, { target: { value: 'Mobile line' } });

			const enter = new KeyboardEvent('keydown', {
				key: 'Enter',
				bubbles: true,
				cancelable: true
			});
			composer.dispatchEvent(enter);

			expect(enter.defaultPrevented).toBe(false);
			expect(mocks.sendChatMessage).not.toHaveBeenCalled();

			await fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
			await waitFor(() => expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1));

			const payload = mocks.sendChatMessage.mock.calls[0][1] as { content: string };
			expect(payload.content).toBe('Mobile line');
		} finally {
			window.matchMedia = originalMatchMedia;
			Object.defineProperty(navigator, 'maxTouchPoints', {
				configurable: true,
				value: originalTouchPoints
			});
		}
	});

	it('renders a quote card aligned to the other participant', () => {
		const { container } = render(ChatMessageItem, {
			message: {
				id: 'quote-1',
				senderId: 'local-expert-2',
				content: 'Bathroom waterproofing - Two coats.',
				timestamp: '2026-12-08T16:21:34.545Z',
				messageType: 'quote',
				quoteTitle: 'Bathroom waterproofing',
				quoteAmount: 145000,
				quoteValidity: '2026-12-20T00:00:00.000Z',
				requestId: 'wr-plumbing',
				requestType: 'work'
			},
			currentUserId: 'local-customer',
			otherName: 'Meera Rao'
		});

		expect(screen.getByText('Bathroom waterproofing')).toBeInTheDocument();
		expect(screen.getByText(/1,45,000/)).toBeInTheDocument();
		expect(screen.getByText('Work request')).toBeInTheDocument();
		expect(container.firstElementChild?.className).toContain('justify-start');
	});

	it('renders a visible play control for voice messages', () => {
		render(ChatMessageItem, {
			message: {
				id: 'voice-1',
				senderId: 'local-expert-2',
				content: '',
				timestamp: '2026-12-08T16:21:34.545Z',
				audioType: 'voice',
				audioUrl: 'chat-plumbing/voice-1.webm',
				signedAudioUrl: 'https://example.test/voice-1.webm',
				audioDuration: 6
			},
			currentUserId: 'local-customer',
			otherName: 'Meera Rao',
			chatId: 'chat-plumbing'
		});

		const play = screen.getByRole('button', { name: 'Play Voice message from Meera Rao' });
		expect(play).toBeInTheDocument();
		expect(play.className).toContain('text-current');
		expect(screen.getByText('0:00/0:06')).toBeInTheDocument();
	});

	it('keeps failed voice status readable on the sender bubble', () => {
		const { container } = render(ChatMessageItem, {
			message: {
				id: 'voice-failed',
				senderId: 'local-customer',
				content: '',
				timestamp: '2026-12-08T16:21:34.545Z',
				audioType: 'voice',
				audioUrl: 'blob:https://example.test/voice-failed',
				audioDuration: 4,
				deliveryState: 'failed',
				deliveryError: 'Could not upload the voice message. Retry in a moment.'
			},
			currentUserId: 'local-customer',
			otherName: 'Meera Rao',
			chatId: 'chat-plumbing'
		});

		expect(screen.getByText('Not sent')).toBeInTheDocument();
		expect(
			screen.getByText('Could not upload the voice message. Retry in a moment.')
		).toBeInTheDocument();
		expect(container.firstElementChild?.className).toContain('justify-end');
	});

	it('keeps the earliest cursor moving across equal-timestamp pages and uses page hasMore', async () => {
		const tie = '2026-12-08T16:21:34.545Z';
		const message = (id: string, content: string) => ({
			id,
			senderId: 'local-expert-2',
			content,
			timestamp: tie,
			messageType: 'text' as const
		});

		mocks.getChatMessages
			.mockImplementationOnce(async () => ({
				messages: [message('msg-3', 'Three'), message('msg-4', 'Four')],
				totalCount: 4,
				hasMore: true
			}))
			.mockImplementationOnce(async () => ({
				messages: [message('msg-1', 'One'), message('msg-2', 'Two')],
				totalCount: 4,
				hasMore: true
			}))
			.mockImplementationOnce(async () => ({
				messages: [],
				totalCount: 4,
				hasMore: false
			}));

		render(ChatThread, { chatId: 'chat-plumbing' });

		expect(await screen.findByText('Three')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /Load earlier messages/i }));

		await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(2));
		expect(mocks.getChatMessages.mock.calls[1][1]).toMatchObject({
			before: tie,
			beforeId: 'msg-3'
		});
		expect(await screen.findByText('One')).toBeInTheDocument();

		// hasMore, not totalCount minus the loaded length, keeps history available.
		const stillAvailable = screen.getByRole('button', { name: /Load earlier messages/i });
		await fireEvent.click(stillAvailable);
		await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(3));
		expect(mocks.getChatMessages.mock.calls[2][1]).toMatchObject({
			before: tie,
			beforeId: 'msg-1'
		});
	});

	it('discards an earlier-page response after the loaded window is replaced', async () => {
		type MessagesResult = Awaited<ReturnType<typeof mocks.getChatMessages>>;
		const message = (id: string, content: string, timestamp: string) => ({
			id,
			senderId: 'local-expert-2',
			content,
			timestamp,
			messageType: 'text' as const
		});
		let resolveEarlier: ((value: MessagesResult) => void) | undefined;

		mocks.getChatMessages
			.mockImplementationOnce(async () => ({
				messages: [
					message('m50', 'Fifty', '2026-12-08T16:21:34.545Z'),
					message('m51', 'Fifty-one', '2026-12-08T16:21:34.545Z')
				],
				totalCount: 100,
				hasMore: true
			}))
			.mockImplementationOnce(
				() =>
					new Promise<MessagesResult>((resolve) => {
						resolveEarlier = resolve;
					})
			)
			.mockImplementationOnce(async () => ({
				messages: [
					message('m103', 'Hundred three', '2026-12-09T16:21:34.545Z'),
					message('m104', 'Hundred four', '2026-12-09T16:21:34.545Z')
				],
				totalCount: 100,
				hasMore: true
			}));

		render(ChatThread, { chatId: 'chat-plumbing' });
		expect(await screen.findByText('Fifty')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /Load earlier messages/i }));
		await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(2));

		await fireEvent(document, new Event('visibilitychange'));
		await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(3));
		expect(await screen.findByText('Hundred three')).toBeInTheDocument();

		resolveEarlier?.({
			messages: [
				message('m1', 'One', '2026-12-07T16:21:34.545Z'),
				message('m2', 'Two', '2026-12-07T16:21:34.545Z')
			],
			totalCount: 100,
			hasMore: false
		});

		expect(
			await screen.findByRole('button', { name: /Load earlier messages/i })
		).toBeInTheDocument();
		expect(screen.queryByText('One')).not.toBeInTheDocument();
		expect(screen.queryByText('Fifty')).not.toBeInTheDocument();
		expect(screen.getByText('Hundred three')).toBeInTheDocument();
	});

	it('queues a realtime list refresh that overlaps an in-flight request', async () => {
		type ChatsResult = Awaited<ReturnType<typeof mocks.getUserChats>>;
		let resolveInFlight: ((chats: ChatsResult) => void) | undefined;
		let realtimeCallback: ((chats: Chat[]) => void) | undefined;

		mocks.authUser = { uid: 'local-customer' };
		mocks.subscribeToUserChats.mockImplementation((_userId, callback) => {
			realtimeCallback = callback;
			return () => {};
		});
		mocks.getUserChats
			.mockImplementationOnce(async () => mocks.chats)
			.mockImplementationOnce(
				() =>
					new Promise<ChatsResult>((resolve) => {
						resolveInFlight = resolve;
					})
			)
			.mockImplementationOnce(async () => mocks.chats);

		render(ChatListPane, { activeChatId: 'chat-plumbing' });
		await waitFor(() => expect(mocks.subscribeToUserChats).toHaveBeenCalledTimes(1), {
			timeout: 5000
		});
		expect(await screen.findByText('Meera Rao')).toBeInTheDocument();

		realtimeCallback?.(mocks.chats);
		await waitFor(() => expect(mocks.getUserChats).toHaveBeenCalledTimes(2), {
			timeout: 2500
		});

		realtimeCallback?.(mocks.chats);
		await new Promise((resolve) => setTimeout(resolve, 600));
		expect(mocks.getUserChats).toHaveBeenCalledTimes(2);

		resolveInFlight?.(mocks.chats);
		await waitFor(() => expect(mocks.getUserChats).toHaveBeenCalledTimes(3));
	});

	it('restarts fallback polling when a realtime-triggered list refresh fails', async () => {
		const timers = capturePollingTimers();
		let realtimeCallback: ((chats: Chat[]) => void) | undefined;
		let realtimeOptions: { onStatus?: (status: string) => void } | undefined;
		let failNext = false;

		mocks.authUser = { uid: 'local-customer' };
		mocks.subscribeToUserChats.mockImplementation((_userId, callback, options) => {
			realtimeCallback = callback;
			realtimeOptions = options;
			return () => {};
		});
		mocks.getUserChats.mockImplementation(async () => {
			if (failNext) {
				failNext = false;
				throw new Error('temporary outage');
			}
			return mocks.chats;
		});

		try {
			render(ChatListPane, { activeChatId: 'chat-plumbing' });
			await waitFor(() => expect(mocks.subscribeToUserChats).toHaveBeenCalledTimes(1), {
				timeout: 5000
			});
			expect(await screen.findByText('Meera Rao')).toBeInTheDocument();

			realtimeOptions?.onStatus?.('connected');
			expect(timers.active.size).toBe(0);
			failNext = true;
			realtimeCallback?.(mocks.chats);

			await waitFor(() => expect(mocks.getUserChats).toHaveBeenCalledTimes(2), {
				timeout: 2500
			});
			await waitFor(() => expect(timers.active.size).toBe(1));

			timers.runAll();
			await waitFor(() => expect(mocks.getUserChats).toHaveBeenCalledTimes(3));
			await waitFor(() => expect(timers.active.size).toBe(0));
			expect(screen.getByText('Meera Rao')).toBeInTheDocument();
		} finally {
			timers.restore();
		}
	});

	it('recovers earlier-history availability after an initial message load failure', async () => {
		let realtimeCallback: (() => void) | undefined;
		mocks.authUser = { uid: 'local-customer' };
		mocks.subscribeToMessages.mockImplementation((_chatId, callback) => {
			realtimeCallback = () => callback([]);
			return () => {};
		});
		mocks.getChatMessages
			.mockImplementationOnce(async () => {
				throw new Error('temporary outage');
			})
			.mockImplementationOnce(async () => ({
				messages: [mocks.messages[0]],
				totalCount: 2,
				hasMore: true
			}));

		render(ChatThread, { chatId: 'chat-plumbing' });

		await waitFor(() => expect(mocks.subscribeToMessages).toHaveBeenCalledTimes(1), {
			timeout: 5000
		});
		expect(await screen.findByText('Messages could not load')).toBeInTheDocument();

		realtimeCallback?.();

		expect(
			await screen.findByRole('button', { name: /Load earlier messages/i }, { timeout: 2500 })
		).toBeInTheDocument();
		expect(
			screen.getByText('I can inspect the leak tomorrow morning.', { exact: false })
		).toBeInTheDocument();
	});

	it('keeps fallback polling after auth-loss reset of realtimeConnected', async () => {
		const timers = capturePollingTimers();
		try {
			mocks.authUser = { uid: 'local-customer' };
			mocks.subscribeToUserChats.mockImplementation(() => () => {});

			render(ChatListPane, { activeChatId: 'chat-plumbing' });
			await waitFor(() => expect(mocks.subscribeToUserChats).toHaveBeenCalledTimes(1), {
				timeout: 5000
			});
			expect(await screen.findByText('Meera Rao')).toBeInTheDocument();

			const options = mocks.subscribeToUserChats.mock.calls[0][2] as {
				onStatus?: (status: string) => void;
			};
			options?.onStatus?.('connected');
			expect(timers.active.size).toBe(0);

			mocks.authCallback?.(null);
			await waitFor(() => expect(timers.active.size).toBe(1));

			const callsBefore = mocks.getUserChats.mock.calls.length;
			timers.runAll();
			await waitFor(() => expect(mocks.getUserChats).toHaveBeenCalledTimes(callsBefore + 1));
			// Without an active listener, a successful REST refresh must keep polling.
			expect(timers.active.size).toBe(1);
		} finally {
			timers.restore();
		}
	});

	it('keeps fallback polling when realtime resubscription fails', async () => {
		const timers = capturePollingTimers();
		try {
			mocks.authUser = { uid: 'local-customer' };
			let subscribeCalls = 0;
			mocks.subscribeToMessages.mockImplementation(() => {
				subscribeCalls += 1;
				if (subscribeCalls > 1) throw new Error('listener unavailable');
				return () => {};
			});

			render(ChatThread, { chatId: 'chat-plumbing' });
			await waitFor(() => expect(mocks.subscribeToMessages).toHaveBeenCalledTimes(1), {
				timeout: 5000
			});
			expect(await screen.findByText('Meera Rao')).toBeInTheDocument();

			const options = mocks.subscribeToMessages.mock.calls[0][3] as {
				onStatus?: (status: string) => void;
			};
			options?.onStatus?.('connected');
			expect(timers.active.size).toBe(0);

			mocks.authCallback?.({ uid: 'local-customer' });
			await waitFor(() => expect(subscribeCalls).toBe(2));
			expect(timers.active.size).toBe(1);

			const callsBefore = mocks.getChatMessages.mock.calls.length;
			timers.runAll();
			await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(callsBefore + 1));
			expect(timers.active.size).toBe(1);
		} finally {
			timers.restore();
		}
	});

	it('queues a realtime refresh that overlaps an in-flight message request', async () => {
		type MessagesResult = Awaited<ReturnType<typeof mocks.getChatMessages>>;
		let resolveInFlight: ((value: MessagesResult) => void) | undefined;
		let realtimeCallback: (() => void) | undefined;

		mocks.authUser = { uid: 'local-customer' };
		mocks.subscribeToMessages.mockImplementation((_chatId, callback) => {
			realtimeCallback = () => callback([]);
			return () => {};
		});
		mocks.getChatMessages
			.mockImplementationOnce(async () => ({
				messages: mocks.messages,
				totalCount: mocks.messages.length,
				hasMore: false
			}))
			.mockImplementationOnce(
				() =>
					new Promise<MessagesResult>((resolve) => {
						resolveInFlight = resolve;
					})
			)
			.mockImplementationOnce(async () => ({
				messages: [
					...mocks.messages,
					{
						id: 'msg-queued',
						senderId: 'local-customer',
						content: 'Queued update',
						timestamp: '2026-12-21T10:00:00.000Z',
						messageType: 'text' as const
					}
				],
				totalCount: 3,
				hasMore: false
			}));

		render(ChatThread, { chatId: 'chat-plumbing' });
		await waitFor(() => expect(mocks.subscribeToMessages).toHaveBeenCalledTimes(1), {
			timeout: 5000
		});
		expect(await screen.findByText('I can inspect the leak tomorrow morning.')).toBeInTheDocument();

		realtimeCallback?.();
		await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(2), {
			timeout: 2500
		});

		realtimeCallback?.();
		await new Promise((resolve) => setTimeout(resolve, 450));
		expect(mocks.getChatMessages).toHaveBeenCalledTimes(2);

		resolveInFlight?.({
			messages: mocks.messages,
			totalCount: mocks.messages.length,
			hasMore: false
		});
		await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(3));
		expect(await screen.findByText('Queued update')).toBeInTheDocument();
	});

	it('throttles fallback polling refreshes within 900ms', async () => {
		const timers = capturePollingTimers();
		try {
			render(ChatThread, { chatId: 'chat-plumbing' });
			expect(
				await screen.findByText('I can inspect the leak tomorrow morning.')
			).toBeInTheDocument();
			await waitFor(() => expect(timers.active.size).toBe(1));
			expect(mocks.getChatMessages).toHaveBeenCalledTimes(1);

			timers.runAll();
			await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(2));
			await new Promise((resolve) => setTimeout(resolve, 0));

			timers.runAll();
			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(mocks.getChatMessages).toHaveBeenCalledTimes(2);

			await new Promise((resolve) => setTimeout(resolve, 950));
			timers.runAll();
			await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(3));
		} finally {
			timers.restore();
		}
	});

	it('restarts fallback polling when a realtime-triggered thread refresh fails', async () => {
		const timers = capturePollingTimers();
		let realtimeCallback: (() => void) | undefined;
		let realtimeOptions: { onStatus?: (status: string) => void } | undefined;
		let failNext = false;

		mocks.authUser = { uid: 'local-customer' };
		mocks.subscribeToMessages.mockImplementation((_chatId, callback, _limit, options) => {
			realtimeCallback = () => callback([]);
			realtimeOptions = options;
			return () => {};
		});
		mocks.getChatMessages.mockImplementation(async () => {
			if (failNext) {
				failNext = false;
				throw new Error('temporary outage');
			}
			return {
				messages: mocks.messages,
				totalCount: mocks.messages.length,
				hasMore: false
			};
		});

		try {
			render(ChatThread, { chatId: 'chat-plumbing' });
			await waitFor(() => expect(mocks.subscribeToMessages).toHaveBeenCalledTimes(1), {
				timeout: 5000
			});
			expect(
				await screen.findByText('I can inspect the leak tomorrow morning.')
			).toBeInTheDocument();

			realtimeOptions?.onStatus?.('connected');
			expect(timers.active.size).toBe(0);
			failNext = true;
			realtimeCallback?.();

			await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(2), {
				timeout: 2500
			});
			await waitFor(() => expect(timers.active.size).toBe(1));
			expect(await screen.findByText('Messages may be out of date')).toBeInTheDocument();

			// The fallback poll respects the 900ms refresh throttle.
			await new Promise((resolve) => setTimeout(resolve, 950));
			timers.runAll();
			await waitFor(() => expect(mocks.getChatMessages).toHaveBeenCalledTimes(3));
			await waitFor(() =>
				expect(screen.queryByText('Messages may be out of date')).not.toBeInTheDocument()
			);
			expect(timers.active.size).toBe(0);
		} finally {
			timers.restore();
		}
	});
});
