/** Context shared with the global Ask Gefifi drawer. */

export type AgentSurface = 'home' | 'request' | 'contract' | 'chat' | 'opportunity' | 'profile';

export interface AgentContext {
	surface: AgentSurface;
	entityType?: 'request' | 'contract' | 'chat';
	entityId?: string;
	title?: string;
}

const surfaceLabels: Record<AgentSurface, string> = {
	home: 'Workspace',
	request: 'Request',
	contract: 'Contract',
	chat: 'Chat',
	opportunity: 'Opportunity',
	profile: 'Profile'
};

/** Short chip label, e.g. "Request · GEF-WR-1042". */
export function describeAgentContext(context: AgentContext): string {
	const base = context.title?.trim() || surfaceLabels[context.surface];
	if (!context.entityId) return base;
	const id = context.entityId.length > 12 ? `${context.entityId.slice(0, 8)}…` : context.entityId;
	return `${base} · ${id}`;
}
