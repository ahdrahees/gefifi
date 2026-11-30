import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AgentMobileNav from './AgentMobileNav.svelte';
import { inlineAgentState } from '$lib/states/inlineAgent.svelte';

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	pathname: '/agent/96036a30-3a72-4a71-a514-4de667e1d54f'
}));

vi.mock('$app/navigation', () => ({
	goto: mocks.goto
}));

vi.mock('$app/state', () => ({
	get page() {
		return { url: { pathname: mocks.pathname }, params: {} };
	}
}));

describe('AgentMobileNav', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.goto.mockResolvedValue(undefined);
		mocks.pathname = '/agent/96036a30-3a72-4a71-a514-4de667e1d54f';
		inlineAgentState.sessionId = '96036a30-3a72-4a71-a514-4de667e1d54f';
	});

	it('clears the shared inline session before navigating to a new chat', async () => {
		let sessionIdWhenNavigating: string | null = 'not-called';

		mocks.goto.mockImplementation(async () => {
			sessionIdWhenNavigating = inlineAgentState.sessionId;
		});

		render(AgentMobileNav, { isSidebarOpen: false, onToggleSidebar: vi.fn() });

		await fireEvent.click(screen.getByRole('button', { name: 'New Chat' }));

		// /agent redirects back to inlineAgentState.sessionId, so leaving it set
		// (or clearing it after goto) made the mobile plus button look like a no-op.
		expect(sessionIdWhenNavigating).toBeNull();
		expect(inlineAgentState.sessionId).toBeNull();
		expect(mocks.goto).toHaveBeenCalledWith('/agent');
	});

	it('does nothing when already on the new-chat page', async () => {
		mocks.pathname = '/agent';
		inlineAgentState.sessionId = null;

		render(AgentMobileNav, { isSidebarOpen: false, onToggleSidebar: vi.fn() });

		await fireEvent.click(screen.getByRole('button', { name: 'New Chat' }));

		expect(mocks.goto).not.toHaveBeenCalled();
	});
});
