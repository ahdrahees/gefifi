import { render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AgentDrawer from './AgentDrawer.svelte';
import AgentThread from './AgentThread.svelte';
import AgentWorkspace from './AgentWorkspace.svelte';
import AppCommandPalette from '$lib/shell/AppCommandPalette.svelte';
import type { AgentEvent, ArtifactPart } from '$lib/types/agent-api';
import { authState } from '$lib/states/auth.svelte';
import { agentUi } from './agentUi.svelte';
import { inlineAgentState } from '$lib/states/inlineAgent.svelte';
import { shellUi } from '$lib/shell/command.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({
	get page() {
		return { url: { pathname: '/agent' }, params: {} };
	}
}));
vi.mock('$lib/api', () => ({
	default: {
		getAgentApproval: vi.fn().mockRejectedValue(new Error('not found'))
	},
	ApiError: class ApiError extends Error {
		status = 404;
		data = undefined;
	}
}));

const events: AgentEvent[] = [
	{
		id: 'user-1',
		author: 'user',
		content: { role: 'user', parts: [{ text: 'Draft a waterproofing request.' }] }
	},
	{
		id: 'agent-1',
		author: 'customer_agent',
		content: {
			role: 'model',
			parts: [{ text: 'I can draft that. **Confirm** the scope first.' }]
		}
	}
];

const artifacts: Record<string, ArtifactPart> = {};

describe('agent surfaces', () => {
	beforeEach(() => {
		authState.user = null;
		authState.isLoading = false;
		agentUi.open = false;
		agentUi.context = { surface: 'home' };
		inlineAgentState.sessionId = null;
		shellUi.commandOpen = false;
	});

	it('renders user and assistant turn content', () => {
		render(AgentThread, { props: { events, artifacts } });

		expect(screen.getByText('Draft a waterproofing request.')).toBeInTheDocument();
		expect(screen.getByText(/Confirm/)).toBeInTheDocument();
	});

	it('renders the agent workspace welcome without a session', () => {
		render(AgentWorkspace, { props: { sessionId: null } });

		expect(screen.getByRole('heading', { name: 'Ask Gefifi' })).toBeInTheDocument();
		expect(screen.getByText('What are we building?')).toBeInTheDocument();
		expect(screen.getByLabelText('Message to Gefifi')).toBeInTheDocument();
	});

	it('opens the global agent drawer with the current context', async () => {
		agentUi.open = true;
		agentUi.context = { surface: 'request', entityType: 'request', entityId: 'wr-1042' };
		const { unmount } = render(AgentDrawer);

		expect(await screen.findByText('Ask Gefifi')).toBeInTheDocument();
		expect(screen.getByText(/Request · wr-1042/)).toBeInTheDocument();
		unmount();
	});

	it('hides the drawer context chip when no record or title is available', () => {
		agentUi.open = true;
		agentUi.context = { surface: 'home' };
		render(AgentDrawer);

		expect(screen.queryByText('Workspace')).not.toBeInTheDocument();
	});

	it('lists commands in the command palette', async () => {
		shellUi.commandOpen = true;
		render(AppCommandPalette);

		expect(await screen.findByPlaceholderText('Search or ask Gefifi')).toBeInTheDocument();
		expect(await screen.findByText('Home')).toBeInTheDocument();
	});
});
