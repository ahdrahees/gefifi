<script lang="ts">
	import AgentWorkspace from '$lib/agent/AgentWorkspace.svelte';
	import { inlineAgentState } from '$lib/states/inlineAgent.svelte';
</script>

<AgentWorkspace sessionId={inlineAgentState.sessionId} />
