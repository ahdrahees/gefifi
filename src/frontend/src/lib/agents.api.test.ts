import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAuthState = vi.hoisted(() => vi.fn(() => ({ token: 'test-token' })));

vi.mock('$lib/states/auth.svelte', () => ({ getAuthState }));
vi.mock('$lib/config', () => ({
	AGENT_API_URL: 'http://agent.test',
	CUSTOMER_AGENT_NAME: 'build_assist_agent'
}));
vi.mock('$lib/api', () => ({
	ApiError: class ApiError extends Error {
		status: number;
		constructor(message: string, status: number) {
			super(message);
			this.status = status;
		}
	}
}));

import agentApiClient from './agents.api';

describe('agentApiClient.runSSE', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		getAuthState.mockReturnValue({ token: 'test-token' });
	});

	it('merges per-turn page context with the ephemeral auth token', async () => {
		const encoder = new TextEncoder();
		const body = new ReadableStream({
			start(controller) {
				controller.enqueue(encoder.encode('data: {"id":"event-1"}\n\n'));
				controller.enqueue(encoder.encode('data: [DONE]\n\n'));
				controller.close();
			}
		});
		const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, body });
		vi.stubGlobal('fetch', fetchMock);

		const pageContext = {
			surface: 'request',
			entityType: 'request',
			entityId: 'wr-waterproofing',
			requestType: 'work'
		};
		const events = [];
		for await (const event of agentApiClient.runSSE(
			{
				appName: 'build_assist_agent',
				userId: 'u1',
				sessionId: 's1',
				newMessage: { role: 'user', parts: [{ text: 'Quote this request' }] },
				streaming: true
			},
			{ 'temp:page_context': pageContext }
		)) {
			events.push(event);
		}

		expect(events).toEqual([{ id: 'event-1' }]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://agent.test/run_sse');
		const sent = JSON.parse(init.body as string);
		expect(sent.state_delta).toEqual({
			'temp:page_context': pageContext,
			'temp:auth_token': 'test-token'
		});
		expect(sent.appName).toBe('build_assist_agent');
	});
});
