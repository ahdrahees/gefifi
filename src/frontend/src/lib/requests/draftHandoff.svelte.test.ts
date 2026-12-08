import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUEST_DRAFT_TTL_MS, saveRequestDraft, takeRequestDraft } from './draftHandoff';

const draft = {
	action: 'work_request' as const,
	payload: { title: 'Bathroom leak', location: 'HSR Layout' }
};

describe('request draft handoff', () => {
	beforeEach(() => {
		window.sessionStorage.clear();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('reads a saved draft exactly once', () => {
		saveRequestDraft('approval-1', draft);

		expect(takeRequestDraft('approval-1')).toEqual(draft);
		expect(takeRequestDraft('approval-1')).toBeNull();
	});

	it('rejects a draft older than the 30 minute window', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
		saveRequestDraft('approval-2', draft);

		vi.setSystemTime(new Date(Date.now() + REQUEST_DRAFT_TTL_MS + 1000));

		expect(takeRequestDraft('approval-2')).toBeNull();
	});

	it('ignores malformed storage and unknown approval ids', () => {
		window.sessionStorage.setItem('gefifi:request-draft:bad-json', '{not json');
		window.sessionStorage.setItem(
			'gefifi:request-draft:bad-shape',
			JSON.stringify({ savedAt: Date.now(), draft: { action: 'work_request', payload: null } })
		);

		expect(takeRequestDraft('bad-json')).toBeNull();
		expect(takeRequestDraft('bad-shape')).toBeNull();
		expect(takeRequestDraft('never-saved')).toBeNull();
	});

	it('refuses to save a draft that is not a request action', () => {
		saveRequestDraft('approval-3', {
			action: 'contract' as never,
			payload: { title: 'Nope' }
		});

		expect(takeRequestDraft('approval-3')).toBeNull();
	});
});
