<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import { authTransition } from '$lib/states/auth-transition.svelte';
	import Loader from '$lib/ui/Loader.svelte';

	const fadeDuration = $derived(prefersReducedMotion.current ? 0 : 180);
</script>

{#if authTransition.active}
	<div class="auth-loading-overlay" transition:fade={{ duration: fadeDuration }}>
		<div class="auth-loading-card">
			<Loader variant="page" label={authTransition.label} detail={authTransition.detail} />
		</div>
	</div>
{/if}

<style>
	.auth-loading-overlay {
		position: fixed;
		inset: 0;
		z-index: 9000;
		display: grid;
		place-items: center;
		padding: 1.5rem;
		background: color-mix(in oklab, var(--color-canvas) 82%, transparent);
		-webkit-backdrop-filter: blur(8px);
		backdrop-filter: blur(8px);
		overscroll-behavior: contain;
		cursor: progress;
	}

	.auth-loading-card {
		display: grid;
		width: min(22rem, 100%);
		min-height: 19rem;
		place-items: center;
		padding: 2.25rem 1.5rem;
		overflow: hidden;
		border: 1px solid var(--color-hairline);
		border-radius: 0.75rem;
		background-color: var(--color-surface);
		background-image:
			radial-gradient(
				ellipse 60% 55% at 50% 40%,
				color-mix(in oklab, var(--color-brand) 12%, transparent),
				transparent 70%
			),
			linear-gradient(
				to right,
				color-mix(in oklab, var(--color-hairline) 55%, transparent) 1px,
				transparent 1px
			),
			linear-gradient(
				to bottom,
				color-mix(in oklab, var(--color-hairline) 55%, transparent) 1px,
				transparent 1px
			);
		background-size:
			100% 100%,
			24px 24px,
			24px 24px;
		box-shadow: var(--shadow-level-5);
	}
</style>
