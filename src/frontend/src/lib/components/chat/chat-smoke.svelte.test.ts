import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
		getChatMessages: vi.fn(async () => ({
			messages,
			totalCount: messages.length,
			hasMore: false
		})),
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
		callback(null);
		return () => {};
	}
}));

vi.mock('$lib/services/realtimeChat', () => ({
	realtimeChatService: {
		subscribeToMessages: vi.fn(() => () => {}),
		subscribeToUserChats: vi.fn(() => () => {})
	}
}));

vi.mock('$lib/agent/agentUi.svelte', () => ({
	openAgent: vi.fn()
}));

beforeEach(() => {
	vi.clearAllMocks();
	Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
		configurable: true,
		value: vi.fn()
	});
});

afterEach(() => {
	cleanup();
});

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
		expect(screen.getByText(/145,000/)).toBeInTheDocument();
		expect(screen.getByText('Work request')).toBeInTheDocument();
		expect(container.firstElementChild?.className).toContain('justify-start');
	});
});
