<script lang="ts">
	import { themeState } from '$lib/theme/theme.svelte';

	let {
		size = 28,
		wordmark = false,
		class: className = ''
	} = $props<{
		size?: number;
		wordmark?: boolean;
		class?: string;
	}>();

	const logoSrc = $derived(themeState.resolved === 'dark' ? '/logo-dark.svg' : '/logo.svg');
</script>

<span class={`inline-flex min-w-0 items-center gap-2 ${className}`}>
	<span class="logo-frame" style={`--logo-size: ${size}px`}>
		<img class="logo-image" src={logoSrc} alt="" width={size} height={size} decoding="async" />
	</span>
	{#if wordmark}
		<span class="text-ink truncate text-[15px] font-semibold tracking-[-0.02em]">Gefifi</span>
	{/if}
</span>

<style>
	.logo-frame {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--logo-size);
		height: var(--logo-size);
		overflow: hidden;
	}

	.logo-image {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
</style>
