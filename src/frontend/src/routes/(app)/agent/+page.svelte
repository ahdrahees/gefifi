<script lang="ts">
	import AgentWorkspace from '$lib/agent/AgentWorkspace.svelte';
	import { inlineAgentState } from '$lib/states/inlineAgent.svelte';
</script>

<svelte:head>
	<title>Ask Gefifi · Gefifi</title>
</svelte:head>

<AgentWorkspace sessionId={inlineAgentState.sessionId} />
