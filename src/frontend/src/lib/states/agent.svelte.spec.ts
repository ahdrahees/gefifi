import { beforeEach, describe, expect, it } from 'vitest';
import type { AgentEvent } from '$lib/types/agent-api';
import { sessionEventsState, updateSessionEventsState } from './agent.svelte';

const approvalEvent = {
	id: 'event-approval',
	invocationId: 'inv-1',
	author: 'customer_agent',
	content: {
		parts: [
			{
				functionResponse: {
					id: 'call-1',
					name: 'create_expert_request',
					response: { approval: { id: 'approval-1', title: 'Create work request' } }
				}
			}
		]
	}
};

describe('agent event merge', () => {
	beforeEach(() => {
		sessionEventsState['session-1'] = [];
	});

	it('keeps the approval function response when the final text arrives', () => {
		updateSessionEventsState('session-1', approvalEvent as unknown as AgentEvent);
		updateSessionEventsState('session-1', {
			id: 'event-text',
			invocationId: 'inv-1',
			author: 'customer_agent',
			partial: false,
			content: { parts: [{ text: 'Review the card and press Confirm.' }] }
		} as unknown as AgentEvent);

		const events = sessionEventsState['session-1'];
		expect(events).toHaveLength(2);
		expect(events[0].content?.parts?.some((part) => part.functionResponse)).toBe(true);
		expect(
			events[1].content?.parts?.some((part) => part.text === 'Review the card and press Confirm.')
		).toBe(true);
	});

	it('keeps an id-less approval and an id-less final text as separate events', () => {
		updateSessionEventsState('session-1', {
			...approvalEvent,
			id: undefined
		} as unknown as AgentEvent);
		updateSessionEventsState('session-1', {
			invocationId: 'inv-1',
			author: 'customer_agent',
			partial: false,
			content: { parts: [{ text: 'Review the card and press Confirm.' }] }
		} as unknown as AgentEvent);

		const events = sessionEventsState['session-1'];
		expect(events).toHaveLength(2);
		expect(events[0].content?.parts?.some((part) => part.functionResponse)).toBe(true);
		expect(events[1].content?.parts?.some((part) => part.text)).toBe(true);
	});

	it('merges an id-less final text into its id-less partial placeholder', () => {
		updateSessionEventsState('session-1', {
			invocationId: 'inv-1',
			author: 'customer_agent',
			partial: true,
			content: { parts: [{ text: 'Review' }] }
		} as unknown as AgentEvent);
		updateSessionEventsState('session-1', {
			invocationId: 'inv-1',
			author: 'customer_agent',
			partial: false,
			content: { parts: [{ text: 'Review the card.' }] }
		} as unknown as AgentEvent);

		const events = sessionEventsState['session-1'];
		expect(events).toHaveLength(1);
		expect(events[0].content?.parts?.[0]?.text).toBe('Review the card.');
	});

	it('does not lose the approval response when streaming partial text', () => {
		updateSessionEventsState('session-1', approvalEvent as unknown as AgentEvent);
		updateSessionEventsState('session-1', {
			id: 'event-text',
			invocationId: 'inv-1',
			author: 'customer_agent',
			partial: true,
			content: { parts: [{ text: 'Review' }] }
		} as unknown as AgentEvent);
		updateSessionEventsState('session-1', {
			id: 'event-text',
			invocationId: 'inv-1',
			author: 'customer_agent',
			partial: false,
			content: { parts: [{ text: 'Review the card.' }] }
		} as unknown as AgentEvent);

		const events = sessionEventsState['session-1'];
		expect(events).toHaveLength(2);
		expect(events[0].content?.parts?.some((part) => part.functionResponse)).toBe(true);
		expect(events[1].content?.parts?.filter((part) => part.text).map((part) => part.text)).toEqual([
			'Review the card.'
		]);
	});
});
