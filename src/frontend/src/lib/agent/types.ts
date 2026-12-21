/** Context shared with the global Ask Gefifi drawer. */

import type { JsonObject } from '$lib/types/json';

export type AgentSurface = 'home' | 'request' | 'contract' | 'chat' | 'opportunity' | 'profile';
export type AgentRequestType = 'work' | 'material';

export interface AgentContext {
	surface: AgentSurface;
	entityType?: 'request' | 'contract' | 'chat';
	entityId?: string;
	requestType?: AgentRequestType;
	title?: string;
}

/** Serialize the context for ADK state, dropping empty optional fields. */
export function agentContextJson(context?: AgentContext): JsonObject {
	if (!context) return { surface: 'home' };
	const entityId = context.entityId?.trim();
	const title = context.title?.trim();
	return {
		surface: context.surface,
		...(context.entityType ? { entityType: context.entityType } : {}),
		...(entityId ? { entityId } : {}),
		...(context.requestType ? { requestType: context.requestType } : {}),
		...(title ? { title } : {})
	};
}

/** Whether the context is concrete enough to show in the UI. */
export function hasDisplayableAgentContext(context?: AgentContext): boolean {
	return Boolean(context && (context.entityId?.trim() || context.title?.trim()));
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
	const entityId = context.entityId?.trim();
	if (!entityId) return base;
	const id = entityId.length > 12 ? `${entityId.slice(0, 8)}…` : entityId;
	return `${base} · ${id}`;
}
