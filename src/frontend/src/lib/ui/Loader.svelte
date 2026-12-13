<script lang="ts">
	type LoaderVariant = 'page' | 'section' | 'action' | 'progress';

	let {
		variant = 'section',
		label,
		detail,
		value,
		class: className = ''
	}: {
		variant?: LoaderVariant;
		label?: string;
		detail?: string;
		value?: number;
		class?: string;
	} = $props();

	const MARK_PATH =
		'M 243 19 Q 256 8 269 19 L 358 95 L 358 48 Q 358 34 372 34 L 400 34 Q 414 34 414 48 L 414 143 L 481 200 Q 488 206 488 215 L 488 223 Q 488 237 474 237 L 392 237 Q 385 237 380 233 L 264 134 Q 256 128 248 134 L 153 216 Q 148 220 148 228 L 148 394 A 24 24 0 0 0 172 418 L 368 418 A 29 29 0 0 0 368 360 L 268 360 Q 254 360 254 346 L 254 296 Q 254 282 268 282 L 474 282 Q 488 282 488 296 L 488 418 A 84 84 0 0 1 404 502 L 140 502 A 84 84 0 0 1 56 418 L 56 239 L 26 239 Q 12 239 12 226 Q 12 217 19 211 L 243 19 Z';

	const defaultLabels: Record<LoaderVariant, string> = {
		page: 'Loading…',
		section: 'Loading…',
		action: 'Working…',
		progress: 'Loading…'
	};

	const classes = $derived(['loader', `loader--${variant}`, className].filter(Boolean).join(' '));
	const resolvedLabel = $derived(label || defaultLabels[variant]);
	const clampedValue = $derived(
		value === undefined || !Number.isFinite(value) ? undefined : Math.min(100, Math.max(0, value))
	);
	const isDeterminate = $derived(clampedValue !== undefined);
	const percentLabel = $derived(
		clampedValue === undefined ? undefined : `${Math.round(clampedValue)}%`
	);
</script>

{#if variant === 'page'}
	<div class={classes} role="status" aria-live="polite">
		<svg class="mark mark--page" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
			<path class="mark-fill" d={MARK_PATH} />
			<path class="mark-draw" pathLength="1" d={MARK_PATH} />
		</svg>
		<p class="wordmark">Gefifi</p>
		<p class="label">{resolvedLabel}</p>
		<div class="bar bar--page" aria-hidden="true"><span></span></div>
		{#if detail}
			<p class="detail">{detail}</p>
		{/if}
	</div>
{:else if variant === 'section'}
	<div class={classes} role="status" aria-live="polite">
		<div class="section-row">
			<svg class="mark mark--section" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
				<path class="mark-fill" d={MARK_PATH} />
			</svg>
			<div class="section-text">
				<p class="section-label">{resolvedLabel}</p>
				{#if detail}
					<p class="section-detail">{detail}</p>
				{/if}
			</div>
		</div>
		<div class="bar bar--section" aria-hidden="true"><span></span></div>
	</div>
{:else if variant === 'action'}
	<div class={classes} role="status" aria-live="polite">
		<span class="spinner" aria-hidden="true"></span>
		<span class="action-label">{resolvedLabel}</span>
	</div>
{:else}
	<div
		class={classes}
		role="progressbar"
		aria-label={resolvedLabel}
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={clampedValue}
	>
		<div class="progress-row">
			<span class="progress-label">{resolvedLabel}</span>
			{#if percentLabel}
				<span class="progress-percent">{percentLabel}</span>
			{/if}
		</div>
		<div
			class={['bar bar--progress', { 'bar--determinate': isDeterminate }]}
			style={isDeterminate ? `--loader-progress: ${clampedValue}%` : undefined}
			aria-hidden="true"
		>
			<span></span>
		</div>
	</div>
{/if}

<style>
	.loader {
		font-family: var(--font-sans);
		color: var(--color-ink);
	}

	/* --- Shared mark and bar --- */
	.mark {
		display: block;
		flex: none;
	}

	.mark--page {
		width: 58px;
		height: 58px;
	}

	.mark--section {
		width: 26px;
		height: 26px;
	}

	.mark-fill {
		fill: var(--color-brand);
	}

	.mark-draw {
		fill: none;
		stroke: var(--color-brand);
		stroke-width: 14;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
	}

	.bar {
		overflow: hidden;
		border-radius: 999px;
		background: var(--color-surface-subtle);
	}

	.bar span {
		display: block;
		width: 42%;
		height: 100%;
		border-radius: 999px;
		background: var(--color-brand);
		animation: loader-slide 1.7s ease-in-out infinite;
	}

	.bar--determinate span {
		width: var(--loader-progress, 0%);
		animation: none;
	}

	/* --- Page --- */
	.loader--page {
		display: grid;
		justify-items: center;
		gap: 4px;
		text-align: center;
	}

	.loader--page .mark-fill {
		opacity: 0;
		animation: loader-fill-in 0.3s ease 1.3s forwards;
	}

	.loader--page .mark-draw {
		animation: loader-draw 1.5s cubic-bezier(0.65, 0, 0.35, 1) forwards;
	}

	.wordmark {
		margin: 4px 0 0;
		font-size: 18px;
		font-weight: 600;
		line-height: 24px;
		letter-spacing: -0.02em;
		opacity: 0;
		animation: loader-rise 0.45s ease 1.25s forwards;
	}

	.label {
		margin: 0;
		font-size: 13px;
		line-height: 18px;
		color: var(--color-ink-muted);
		opacity: 0;
		animation: loader-rise 0.45s ease 1.45s forwards;
	}

	.bar--page {
		width: 160px;
		height: 3px;
		margin-top: 8px;
		opacity: 0;
		animation: loader-fill-in 0.4s ease 1.55s forwards;
	}

	.detail {
		max-width: 32ch;
		margin: 0;
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 15px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-ink-muted);
		opacity: 0;
		animation: loader-fill-in 0.4s ease 1.7s forwards;
	}

	/* --- Section --- */
	.loader--section {
		display: grid;
		gap: 8px;
		width: 100%;
		max-width: 18rem;
	}

	.section-row {
		display: flex;
		align-items: center;
		gap: 9px;
		min-width: 0;
	}

	.section-text {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	.section-label {
		margin: 0;
		font-size: 13px;
		font-weight: 500;
		line-height: 18px;
	}

	.section-detail {
		margin: 0;
		font-size: 11px;
		line-height: 15px;
		color: var(--color-ink-muted);
	}

	.bar--section {
		width: 100%;
		height: 2px;
	}

	/* --- Action --- */
	.loader--action {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		line-height: 16px;
		color: inherit;
	}

	.spinner {
		width: 12px;
		height: 12px;
		flex: none;
		border: 1.5px solid color-mix(in oklab, currentColor 30%, transparent);
		border-top-color: currentColor;
		border-radius: 50%;
		animation: loader-spin 0.7s linear infinite;
	}

	.action-label {
		font-weight: 500;
	}

	/* --- Progress --- */
	.loader--progress {
		display: grid;
		gap: 8px;
		width: 100%;
	}

	.progress-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.progress-label {
		font-size: 12px;
		line-height: 16px;
		color: var(--color-ink);
	}

	.progress-percent {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 11px;
		line-height: 16px;
		font-variant-numeric: tabular-nums;
		color: var(--color-ink-muted);
	}

	.bar--progress {
		width: 100%;
		height: 3px;
	}

	@keyframes loader-draw {
		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes loader-fill-in {
		to {
			opacity: 1;
		}
	}

	@keyframes loader-rise {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes loader-slide {
		0% {
			transform: translateX(-110%);
		}
		100% {
			transform: translateX(360%);
		}
	}

	@keyframes loader-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.mark-draw {
			stroke-dashoffset: 0;
			animation: none;
		}

		.loader--page .mark-fill,
		.wordmark,
		.label,
		.bar--page,
		.detail {
			opacity: 1;
			animation: none;
		}

		.bar span {
			animation: none;
		}

		.bar:not(.bar--determinate) span {
			width: 100%;
		}

		.spinner {
			animation: none;
		}
	}
</style>
