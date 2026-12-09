<script lang="ts">
	import { page } from '$app/state';
	import AgentWorkspace from '$lib/agent/AgentWorkspace.svelte';

	const sessionId = $derived(page.params.sessionId ?? null);
</script>

<AgentWorkspace {sessionId} />
