import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	runSSE: vi.fn(),
	createSessionWithId: vi.fn(),
	getSession: vi.fn(),
	listSessions: vi.fn(),
	listArtifacts: vi.fn(),
	loadArtifact: vi.fn()
}));

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/agents.api', () => ({ default: mocks }));
vi.mock('$lib/states/agent.svelte', () => ({
	agentLoaders: { generating: {}, isSessionsListLoadedAlready: false },
	agentSessionState: { add: vi.fn(), replaceAll: vi.fn() },
	sessionEventsState: {},
	artifactsState: {},
	updateArtifactState: vi.fn(),
	updateSessionEventsState: vi.fn()
}));
vi.mock('$lib/states/inlineAgent.svelte', () => ({
	inlineAgentState: { sessionId: null }
}));

import { newInlineChat, sendChat } from './agentChat';
import type { AgentContext } from '$lib/agent/types';

const context: AgentContext = {
	surface: 'request',
	entityType: 'request',
	entityId: 'wr-waterproofing',
	requestType: 'work',
	title: 'Bathroom waterproofing — 2BHK'
};

const contextPayload = {
	surface: 'request',
	entityType: 'request',
	entityId: 'wr-waterproofing',
	requestType: 'work',
	title: 'Bathroom waterproofing — 2BHK'
};

describe('agentChat per-turn page context', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.runSSE.mockImplementation(async function* () {});
		mocks.getSession.mockResolvedValue({ events: [] });
		mocks.listSessions.mockResolvedValue([]);
		mocks.listArtifacts.mockResolvedValue([]);
		mocks.createSessionWithId.mockResolvedValue({ id: 'session-1', state: {} });
	});

	it('sends the current page context with a message in an existing session', async () => {
		await sendChat('session-1', 'user-1', 'Are there any quotes for this request?', [], context);

		expect(mocks.runSSE).toHaveBeenCalledTimes(1);
		const [args, stateDelta] = mocks.runSSE.mock.calls[0];
		expect(args).toMatchObject({
			appName: 'build_assist_agent',
			userId: 'user-1',
			sessionId: 'session-1',
			streaming: true
		});
		expect(stateDelta).toEqual({ 'temp:page_context': contextPayload });
	});

	it('stores context and sends it on the first message of a new inline chat', async () => {
		await newInlineChat('user-1', 'Are there any quotes for this request?', [], context);

		const createArgs = mocks.createSessionWithId.mock.calls[0];
		expect(createArgs[3]).toEqual({
			sessionMetadata: { title: 'Are there any quotes for this request?' },
			agentContext: contextPayload
		});
		expect(mocks.runSSE).toHaveBeenCalledTimes(1);
		expect(mocks.runSSE.mock.calls[0][1]).toEqual({ 'temp:page_context': contextPayload });
	});

	it('sends a generic home context when no page context is provided', async () => {
		await sendChat('session-1', 'user-1', 'Hello', []);

		expect(mocks.runSSE.mock.calls[0][1]).toEqual({
			'temp:page_context': { surface: 'home' }
		});
	});
});
