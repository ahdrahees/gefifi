<script module lang="ts">
	// Voice notes are exclusive: starting one pauses whichever is playing.
	let activePlayback: { pause: () => void } | null = null;
</script>

<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { CircleNotchIcon, PauseIcon, PlayIcon, WarningCircleIcon } from 'phosphor-svelte';
	import apiClient from '$lib/api';
	import { themeState } from '$lib/theme/theme.svelte';
	import type WaveSurfer from 'wavesurfer.js';

	interface Props {
		src?: string;
		/** Chat id + raw stored voice path used to request a fresh signed URL. */
		chatId?: string;
		fallbackSrc?: string;
		duration?: number;
		label?: string;
		/** Message time and delivery state, rendered beside the duration. */
		footer?: Snippet;
	}

	let {
		src = '',
		chatId = '',
		fallbackSrc = '',
		duration = 0,
		label = 'Voice message',
		footer
	}: Props = $props();

	const BAR_COUNT = 40;
	const BAR_WIDTH = 4;
	const BAR_GAP = 2;
	const BAR_RADIUS = BAR_WIDTH / 2;
	// WaveSurfer draws silence as a single device pixel; give quiet parts a
	// visible bar so the waveform still reads as a track.
	const MIN_BAR_HEIGHT = 4;
	const WAVE_HEIGHT = 32;

	let containerEl: HTMLDivElement | undefined = $state();
	let player: WaveSurfer | null = null;
	let playing = $state(false);
	let loading = $state(false);
	let ready = $state(false);
	let current = $state(0);
	let decodedDuration = $state(0);
	let failed = $state(false);
	let renewing = $state(false);
	let renewalAttempts = 0;
	// ChatMessageItem keys this component by source, so mount starts from the
	// provided URL and only the renewal path replaces it.
	let renewedSrc = $state('');
	let loadToken = 0;
	let trackWidth = $state(0);

	const currentSrc = $derived(renewedSrc || src);
	// The stored duration can be inflated by an old recorder pause; WaveSurfer
	// reports the decoded audio duration, which is the truth once loaded.
	const total = $derived(decodedDuration > 0 ? decodedDuration : duration > 0 ? duration : 0);
	const displayCurrent = $derived(total > 0 ? Math.min(current, total) : current);
	const canRenew = $derived(Boolean(chatId && fallbackSrc));
	const placeholderCount = $derived(
		trackWidth > 0
			? Math.max(12, Math.floor((trackWidth + BAR_GAP) / (BAR_WIDTH + BAR_GAP)))
			: BAR_COUNT
	);

	/**
	 * Placeholder bars keep the card from jumping while the audio loads. They
	 * use the same geometry as the decoded waveform (width, gap and rounding),
	 * so the first play only swaps the heights.
	 */
	const placeholderBars = $derived.by(() => {
		const count = placeholderCount;
		const seed = `${fallbackSrc || src || label}:${duration}`;
		let hash = 2166136261;
		for (let index = 0; index < seed.length; index += 1) {
			hash ^= seed.charCodeAt(index);
			hash = Math.imul(hash, 16777619);
		}
		const values: number[] = [];
		for (let index = 0; index < count; index += 1) {
			hash = Math.imul(hash ^ (index + 1), 16777619);
			const random = ((hash >>> 0) % 1000) / 1000;
			const envelope =
				Math.sin((index / Math.max(1, count - 1)) * Math.PI) * 0.18 +
				Math.sin(index * 0.72 + 1.6) * 0.12;
			values.push(Math.min(100, Math.max(18, Math.round(38 + random * 34 + envelope * 100))));
		}
		return values;
	});

	function formatClock(seconds: number): string {
		if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
		const minutes = Math.floor(seconds / 60);
		const rest = Math.floor(seconds % 60);
		return `${minutes}:${String(rest).padStart(2, '0')}`;
	}

	/** Resolve any CSS colour (oklch, var(), currentColor) to numeric channels. */
	function parseColor(color: string): { r: number; g: number; b: number; a: number } | null {
		const context = document.createElement('canvas').getContext('2d');
		if (!context) return null;

		context.fillStyle = '#000';
		context.fillStyle = color;
		const normalized = context.fillStyle;

		const hex = normalized.match(/^#([0-9a-f]{6})$/i);
		if (hex) {
			const value = Number.parseInt(hex[1], 16);
			return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255, a: 1 };
		}

		const rgb = normalized.match(/^rgba?\(([^)]+)\)$/i);
		if (!rgb) return null;
		const [r, g, b, a = 1] = rgb[1].split(',').map((part) => Number.parseFloat(part));
		return { r, g, b, a };
	}

	function cssColor({ r, g, b, a }: { r: number; g: number; b: number; a: number }): string {
		const channels = `${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}`;
		return a >= 1 ? `rgb(${channels})` : `rgba(${channels}, ${a})`;
	}

	/** Walk up to the bubble fill so the muted waveform blends into its bubble. */
	function bubbleBackground(start: HTMLElement): { r: number; g: number; b: number } {
		let node: HTMLElement | null = start;
		while (node) {
			const parsed = parseColor(getComputedStyle(node).backgroundColor);
			if (parsed && parsed.a >= 0.5) return parsed;
			node = node.parentElement;
		}
		return { r: 255, g: 255, b: 255 };
	}

	/**
	 * WaveSurfer paints the progress layer through the wave layer's alpha mask,
	 * so a translucent wave colour would also flatten the played bars. Blend the
	 * muted tone into the bubble fill instead and keep the played tone solid.
	 */
	function palette(el: HTMLElement): { waveColor: string; progressColor: string } {
		const accent = parseColor(getComputedStyle(el).color) ?? { r: 0, g: 0, b: 0, a: 1 };
		const background = bubbleBackground(el);
		const muted = 0.32;

		return {
			waveColor: cssColor({
				r: accent.r * muted + background.r * (1 - muted),
				g: accent.g * muted + background.g * (1 - muted),
				b: accent.b * muted + background.b * (1 - muted),
				a: 1
			}),
			progressColor: cssColor(accent)
		};
	}

	/**
	 * Custom bar renderer so silent stretches keep a minimum height instead of
	 * collapsing to a hairline. Geometry matches the placeholder bars.
	 */
	function renderBars(
		channels: Array<Float32Array | number[]>,
		ctx: CanvasRenderingContext2D
	): void {
		const channel = channels[0];
		if (!channel || channel.length === 0) return;

		const { width, height } = ctx.canvas;
		const dpr = Math.max(1, window.devicePixelRatio || 1);
		const barWidth = BAR_WIDTH * dpr;
		const step = barWidth + BAR_GAP * dpr;
		const count = Math.max(1, Math.floor(width / step));
		const samplesPerBar = Math.max(1, Math.floor(channel.length / count));
		const half = height / 2;
		const minBar = MIN_BAR_HEIGHT * dpr;
		const radius = BAR_RADIUS * dpr;

		let loudest = 0;
		for (let index = 0; index < channel.length; index += 1) {
			const value = Math.abs(channel[index]);
			if (value > loudest) loudest = value;
		}
		const scale = loudest > 0 ? (half - 1) / loudest : 0;

		ctx.beginPath();
		for (let bar = 0; bar < count; bar += 1) {
			const start = bar * samplesPerBar;
			const end = Math.min(channel.length, start + samplesPerBar);
			let peak = 0;
			for (let index = start; index < end; index += 1) {
				const value = Math.abs(channel[index]);
				if (value > peak) peak = value;
			}

			const barHeight = Math.max(minBar, peak * scale * 2);
			const x = bar * step;
			const y = Math.round(half - barHeight / 2);
			if (typeof ctx.roundRect === 'function') {
				ctx.roundRect(x, y, barWidth, barHeight, radius);
			} else {
				ctx.rect(x, y, barWidth, barHeight);
			}
		}
		ctx.fill();
	}

	function destroyPlayer(): void {
		const instance = player;
		player = null;
		ready = false;
		playing = false;
		current = 0;
		if (!instance) return;
		if (activePlayback === instance) activePlayback = null;
		try {
			instance.unAll();
			instance.destroy();
		} catch {
			// A failed instance may already have torn itself down.
		}
	}

	function claimPlayback(instance: WaveSurfer): void {
		if (activePlayback && activePlayback !== instance) {
			activePlayback.pause();
		}
		activePlayback = instance;
	}

	async function createPlayer(
		url: string,
		backend: 'WebAudio' | 'MediaElement'
	): Promise<WaveSurfer | null> {
		if (!containerEl) return null;

		const { default: WaveSurferCtor } = await import('wavesurfer.js');
		const instance = WaveSurferCtor.create({
			container: containerEl,
			height: WAVE_HEIGHT,
			barWidth: BAR_WIDTH,
			barGap: BAR_GAP,
			renderFunction: renderBars,
			...palette(containerEl),
			cursorWidth: 0,
			normalize: true,
			fillParent: true,
			interact: true,
			dragToSeek: false,
			backend
		});

		try {
			await instance.load(url);
			return instance;
		} catch (error) {
			instance.unAll();
			instance.destroy();
			throw error;
		}
	}

	function bindEvents(instance: WaveSurfer): void {
		instance.on('play', () => {
			claimPlayback(instance);
			playing = true;
			renewalAttempts = 0;
		});
		instance.on('pause', () => {
			playing = false;
		});
		instance.on('finish', () => {
			playing = false;
			current = 0;
		});
		instance.on('timeupdate', (time) => {
			current = total > 0 ? Math.min(time, total) : time;
		});
		instance.on('error', () => void handleError());
	}

	async function ensurePlayer(): Promise<boolean> {
		if (player) return true;
		if (!currentSrc) {
			failed = true;
			return false;
		}

		const token = ++loadToken;
		loading = true;
		failed = false;

		try {
			// The WebAudio backend decodes the file, so MediaRecorder WebM files
			// report their real duration and play to the end. Some legacy files
			// only decode through the native media element.
			let instance: WaveSurfer | null = null;
			try {
				instance = await createPlayer(currentSrc, 'WebAudio');
			} catch {
				instance = null;
			}

			if (token !== loadToken) {
				instance?.unAll();
				instance?.destroy();
				return false;
			}

			if (!instance) instance = await createPlayer(currentSrc, 'MediaElement');
			if (token !== loadToken) {
				instance?.unAll();
				instance?.destroy();
				return false;
			}
			if (!instance) throw new Error('Voice audio could not be decoded.');

			player = instance;
			bindEvents(instance);
			decodedDuration = instance.getDuration() || 0;
			ready = true;
			return true;
		} catch {
			if (token === loadToken) {
				failed = true;
				renewalAttempts = 0;
			}
			return false;
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	async function startPlayback(): Promise<void> {
		const available = await ensurePlayer();
		if (!available || !player) return;
		// Stop the previous note before this one becomes audible.
		claimPlayback(player);
		try {
			await player.play();
		} catch {
			// Autoplay can be blocked once the click gesture has expired; the
			// play button remains available for a second, direct tap.
			playing = false;
		}
	}

	async function handleError(): Promise<void> {
		destroyPlayer();
		failed = true;
		loading = false;

		// Never loop forever on a missing or unreadable file. Two automatic
		// attempts cover an expired link; after that the user gets Retry.
		if (renewalAttempts >= 2) return;
		renewalAttempts += 1;
		const renewed = await renewSource(false);
		if (!renewed) failed = true;
	}

	async function renewSource(playAfter: boolean): Promise<boolean> {
		if (renewing || !canRenew) return false;
		renewing = true;

		try {
			const { url: fresh } = await apiClient.signChatVoiceUrl(chatId, fallbackSrc);
			if (!fresh) return false;

			destroyPlayer();
			loadToken += 1;
			renewedSrc = fresh;
			decodedDuration = 0;
			failed = false;

			if (playAfter) await startPlayback();
			return true;
		} catch {
			return false;
		} finally {
			renewing = false;
		}
	}

	async function toggle(): Promise<void> {
		if (failed) {
			const renewed = await renewSource(true);
			failed = !renewed || !player;
			return;
		}

		if (player) {
			if (playing) player.pause();
			else await startPlayback();
			return;
		}

		await startPlayback();
	}

	async function retryPlayback(): Promise<void> {
		renewalAttempts = 0;
		const renewed = await renewSource(true);
		// A fresh link is not enough: the audio still has to decode and play.
		failed = !renewed || !player;
	}

	onDestroy(() => {
		loadToken += 1;
		destroyPlayer();
	});

	// The placeholder bars mirror WaveSurfer's geometry, so they need the
	// rendered track width before the decoded waveform exists.
	$effect(() => {
		const el = containerEl;
		if (!el) return;
		trackWidth = el.clientWidth;
		const observer = new ResizeObserver(([entry]) => {
			trackWidth = entry.contentRect.width;
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	// The canvas colours are resolved once, so a theme switch has to repaint them.
	$effect(() => {
		void themeState.resolved;
		const instance = player;
		if (!instance || !containerEl) return;
		instance.setOptions(palette(containerEl));
	});
</script>

{#if !currentSrc || failed}
	<div class="flex min-w-0 items-center gap-2 py-0.5" role="status">
		<WarningCircleIcon size={16} class="shrink-0 opacity-70" aria-hidden="true" />
		<span class="caption min-w-0 flex-1">Voice message unavailable</span>
		{#if canRenew}
			<Button
				variant="link"
				size="xs"
				class="h-auto shrink-0 p-0 text-current underline"
				onclick={() => void retryPlayback()}
				loading={renewing}
				loadingText="Retrying"
			>
				Retry
			</Button>
		{/if}
	</div>
{:else}
	<div class="flex min-w-0 items-center gap-2.5">
		<Button
			variant="ghost"
			size="icon-sm"
			class="size-9 shrink-0 rounded-full border border-current/25 bg-current/10 p-0 text-current hover:bg-current/20"
			aria-label={playing ? `Pause ${label}` : `Play ${label}`}
			aria-busy={loading}
			disabled={loading}
			onclick={() => void toggle()}
		>
			{#if loading}
				<CircleNotchIcon size={16} class="animate-spin" aria-hidden="true" />
			{:else if playing}
				<PauseIcon weight="fill" size={16} aria-hidden="true" />
			{:else}
				<PlayIcon weight="fill" size={16} aria-hidden="true" />
			{/if}
		</Button>

		<div class="relative h-8 min-w-0 flex-1">
			<div bind:this={containerEl} class="h-8 w-full" aria-hidden="true"></div>
			{#if !ready}
				<div
					class="pointer-events-none absolute inset-0 flex items-center"
					style={`gap: ${BAR_GAP}px`}
					aria-hidden="true"
				>
					{#each placeholderBars as height, index (index)}
						<span
							class="shrink-0 rounded-[2px] bg-current opacity-[0.32]"
							style={`width: ${BAR_WIDTH}px; height: ${height}%`}
						></span>
					{/each}
				</div>
			{/if}
		</div>
	</div>
{/if}

<div class="mt-1 flex min-w-0 items-center gap-2">
	{#if currentSrc && !failed}
		<span class="data-value shrink-0 text-[10px] tabular-nums opacity-70">
			{formatClock(displayCurrent)}/{formatClock(total)}
		</span>
	{/if}
	{#if footer}
		<div class="ms-auto min-w-0">
			{@render footer()}
		</div>
	{/if}
</div>
