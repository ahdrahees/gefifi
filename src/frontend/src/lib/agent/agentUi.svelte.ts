import type { AgentContext } from '$lib/agent/types';

/**
 * UI state for the global Ask Gefifi surface. The conversation itself lives in
 * the existing agent stores; this only tracks which record the user is viewing
 * and whether the drawer is open.
 */
export const agentUi = $state({
	open: false,
	context: { surface: 'home' } as AgentContext,
	prefill: ''
});

export function openAgent(context?: AgentContext, prefill = ''): void {
	if (context) agentUi.context = context;
	agentUi.prefill = prefill;
	agentUi.open = true;
}

export function closeAgent(): void {
	agentUi.open = false;
	agentUi.prefill = '';
}

export function toggleAgent(): void {
	if (agentUi.open) closeAgent();
	else agentUi.open = true;
}

/** Keep the drawer context in sync with the route without interrupting a chat. */
export function setAgentContext(context: AgentContext): void {
	agentUi.context = context;
}

export function resetAgentUi(): void {
	agentUi.open = false;
	agentUi.context = { surface: 'home' };
	agentUi.prefill = '';
}
