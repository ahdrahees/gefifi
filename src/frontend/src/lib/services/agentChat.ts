import { goto } from '$app/navigation';
import agentApiClient from '$lib/agents.api';
import { CUSTOMER_AGENT_NAME } from '$lib/config';
import {
	agentLoaders,
	agentSessionState,
	sessionEventsState,
	updateArtifactState,
	updateSessionEventsState
} from '$lib/states/agent.svelte';
import { inlineAgentState } from '$lib/states/inlineAgent.svelte';
import type { AgentContext } from '$lib/agent/types';
import type { JsonObject } from '$lib/types/json';
import type {
	AgentContentInput,
	AgentContentPart,
	AgentContentPartInput,
	RunAgentRequest
} from '$lib/types/agent-api';
import { fileToInlineData, generateSessionId } from '$lib/utils/agentUtils';

/** Drop undefined fields so the context is a valid persisted JSON object. */
function contextJson(context?: AgentContext): JsonObject {
	if (!context) return { surface: 'home' };
	return {
		surface: context.surface,
		...(context.entityType ? { entityType: context.entityType } : {}),
		...(context.entityId ? { entityId: context.entityId } : {}),
		...(context.title ? { title: context.title } : {})
	};
}

export async function newChat(
	userId: string,
	message: string,
	files: File[],
	context?: AgentContext
) {
	// Create new session
	const newSessionId = generateSessionId();

	const state = {
		sessionMetadata: { title: message.slice(0, 200) }, // 200 characters
		agentContext: contextJson(context)
	};
	const response = await agentApiClient.createSessionWithId(
		CUSTOMER_AGENT_NAME,
		newSessionId,
		userId,
		state
	);

	agentSessionState.add(response); // adding to state for updating sidebar

	// Initialize the events state to empty to avoid race condition with auto-fetch in +page.svelte
	sessionEventsState[newSessionId] = [];

	// Navigate to new chat page first, then send message
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- dynamic session route
	await goto(`/agent/${newSessionId}`);

	// Delegate message sending to sendChat
	await sendChat(newSessionId, userId, message, files);
	return newSessionId;
}

export async function sendChat(sessionId: string, userId: string, message: string, files: File[]) {
	// for new message in run api call
	const partsInput: AgentContentPartInput[] = [{ text: message }];

	// for UI state update
	const partsUI: AgentContentPart[] = [{ text: message }];

	if (files.length === 1) {
		const part = await fileToInlineData(files[0]);
		// Give the agent the exact filename in the message text. The artifact
		// list can be empty in the session, and a guessed name (image.png /
		// unknown) breaks approval-card attachment uploads.
		partsInput.push(part, { text: `[Uploaded Artifact: "${part.inlineData.displayName}"]` });

		// for UI state update
		partsUI.push({ text: `[Uploaded Artifact: "${part.inlineData.displayName}"]` });

		// update artifact state
		updateArtifactState(sessionId, part.inlineData.displayName, part);
	} else if (files.length > 1) {
		// Convert multiple files to inline data
		const fileParts = await Promise.all(files.map(fileToInlineData));
		const artifactLabels = fileParts.map((part) => ({
			text: `[Uploaded Artifact: "${part.inlineData.displayName}"]`
		}));
		partsInput.push(...fileParts, ...artifactLabels);

		// for UI state update
		partsUI.push(
			...fileParts.map((part) => {
				// update artifact state
				updateArtifactState(sessionId, part.inlineData.displayName, part);
				return { text: `[Uploaded Artifact: "${part.inlineData.displayName}"]` };
			})
		);
	}

	// update session events state. user message
	updateSessionEventsState(sessionId, {
		author: 'user',
		content: { role: 'user', parts: partsUI }
	});

	const newMessage: AgentContentInput = { role: 'user', parts: partsInput };
	const args: RunAgentRequest = {
		appName: CUSTOMER_AGENT_NAME,
		userId,
		sessionId,
		newMessage,
		streaming: true
	};
	// api call run agent
	try {
		agentLoaders.generating[sessionId] = true;
		const stream = agentApiClient.runSSE(args);
		for await (const chunk of stream) {
			updateSessionEventsState(sessionId, chunk);
		}
	} finally {
		agentLoaders.generating[sessionId] = false;
		// Reconcile with the server after every turn. The SSE merge can miss
		// the final event in some races, and the session sidebar needs the new
		// title/lastUpdateTime. This keeps the UI truthful without a manual reload.
		try {
			await fetchSession(userId, sessionId);
			await fetchAllSessions(userId);
		} catch (error) {
			console.warn('Failed to reconcile agent session after response:', error);
		}
	}
}

export async function fetchAllSessions(userId: string) {
	const sessions = await agentApiClient.listSessions(CUSTOMER_AGENT_NAME, userId);
	// Sort oldest to newest so FastHistory's iterator (back-to-front) shows newest first
	sessions.sort((a, b) => (a.lastUpdateTime || 0) - (b.lastUpdateTime || 0));
	agentSessionState.replaceAll(sessions);
	agentLoaders.isSessionsListLoadedAlready = true;
}

export async function loadSessionArtifacts(userId: string, sessionId: string) {
	try {
		const artifactNames = await agentApiClient.listArtifacts(
			CUSTOMER_AGENT_NAME,
			userId,
			sessionId
		);
		await Promise.all(
			artifactNames.map(async (name) => {
				const artifactPart = await agentApiClient.loadArtifact(
					CUSTOMER_AGENT_NAME,
					userId,
					sessionId,
					name
				);
				if (artifactPart) {
					updateArtifactState(sessionId, name, artifactPart);
				}
			})
		);
	} catch (error) {
		console.error('Error loading session artifacts:', error);
	}
}

export async function fetchSession(userId: string, sessionId: string) {
	const session = await agentApiClient.getSession(CUSTOMER_AGENT_NAME, userId, sessionId);
	if (session.events) {
		sessionEventsState[sessionId] = session.events; // reset events state
	}
	await loadSessionArtifacts(userId, sessionId);
}

export async function newInlineChat(
	userId: string,
	message: string,
	files: File[],
	context?: AgentContext
) {
	// Create new session
	const newSessionId = generateSessionId();

	const state = {
		sessionMetadata: { title: message.slice(0, 200) }, // 200 characters
		agentContext: contextJson(context)
	};
	const response = await agentApiClient.createSessionWithId(
		CUSTOMER_AGENT_NAME,
		newSessionId,
		userId,
		state
	);

	agentSessionState.add(response); // adding to state for updating sidebar

	// Initialize the events state to empty to avoid race condition
	sessionEventsState[newSessionId] = [];

	// Set inline agent session ID
	inlineAgentState.sessionId = newSessionId;

	// Send message
	await sendChat(newSessionId, userId, message, files);
	return newSessionId;
}
