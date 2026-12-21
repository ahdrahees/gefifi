import { describe, expect, it } from 'vitest';
import { agentContextJson, hasDisplayableAgentContext } from './types';

describe('agentContextJson', () => {
	it('keeps the request type and trims the title', () => {
		expect(
			agentContextJson({
				surface: 'request',
				entityType: 'request',
				entityId: 'wr-waterproofing',
				requestType: 'work',
				title: '  Bathroom waterproofing — 2BHK  '
			})
		).toEqual({
			surface: 'request',
			entityType: 'request',
			entityId: 'wr-waterproofing',
			requestType: 'work',
			title: 'Bathroom waterproofing — 2BHK'
		});
	});

	it('drops empty optional fields and defaults to home', () => {
		expect(agentContextJson({ surface: 'home', title: '   ' })).toEqual({ surface: 'home' });
		expect(agentContextJson({ surface: 'request', entityId: '   ' })).toEqual({
			surface: 'request'
		});
		expect(agentContextJson({ surface: 'request', entityId: '  wr-1  ' })).toEqual({
			surface: 'request',
			entityId: 'wr-1'
		});
		expect(agentContextJson(undefined)).toEqual({ surface: 'home' });
	});
});

describe('hasDisplayableAgentContext', () => {
	it('only shows context when a record or title exists', () => {
		expect(hasDisplayableAgentContext({ surface: 'home' })).toBe(false);
		expect(hasDisplayableAgentContext({ surface: 'request', entityId: '   ' })).toBe(false);
		expect(hasDisplayableAgentContext({ surface: 'request', entityId: 'wr-1' })).toBe(true);
		expect(hasDisplayableAgentContext({ surface: 'request', title: 'Bathroom' })).toBe(true);
	});
});
