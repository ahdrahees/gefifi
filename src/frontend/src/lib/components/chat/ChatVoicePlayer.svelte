<script lang="ts">
	import { tick } from 'svelte';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { PauseIcon, PlayIcon, WarningCircleIcon } from 'phosphor-svelte';
	import apiClient from '$lib/api';

	interface Props {
		src?: string;
		/** Chat id + raw stored voice path used to request a fresh signed URL. */
		chatId?: string;
		fallbackSrc?: string;
		duration?: number;
		label?: string;
	}

	let {
		src = '',
		chatId = '',
		fallbackSrc = '',
		duration = 0,
		label = 'Voice message'
	}: Props = $props();

	let audioEl: HTMLAudioElement | undefined = $state();
	let playing = $state(false);
	let current = $state(0);
	let loadedDuration = $state(0);
	let failed = $state(false);
	let currentSrc = $state('');
	let renewing = $state(false);
	let renewalAttempts = $state(0);

	const total = $derived(duration > 0 ? duration : loadedDuration);
	const progress = $derived(total > 0 ? Math.min(100, (current / total) * 100) : 0);

	$effect(() => {
		if (src && src !== currentSrc) {
			currentSrc = src;
			failed = false;
			current = 0;
			renewalAttempts = 0;
		}
	});

	function formatClock(seconds: number): string {
		if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
		const minutes = Math.floor(seconds / 60);
		const rest = Math.floor(seconds % 60);
		return `${minutes}:${String(rest).padStart(2, '0')}`;
	}

	async function renewSource(playAfter: boolean): Promise<boolean> {
		if (renewing || !chatId || !fallbackSrc) return false;
		renewing = true;

		try {
			const { url: fresh } = await apiClient.signChatVoiceUrl(chatId, fallbackSrc);
			if (!fresh) return false;

			currentSrc = fresh;
			failed = false;
			await tick();
			audioEl?.load();

			if (playAfter) {
				await audioEl?.play();
			}
			return true;
		} catch {
			return false;
		} finally {
			renewing = false;
		}
	}

	async function toggle(): Promise<void> {
		if (!audioEl) return;

		if (failed) {
			const renewed = await renewSource(true);
			if (!renewed) failed = true;
			return;
		}

		try {
			if (audioEl.paused) await audioEl.play();
			else audioEl.pause();
		} catch {
			const renewed = await renewSource(true);
			failed = !renewed;
			playing = false;
		}
	}

	function onLoaded(): void {
		if (!audioEl) return;
		if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
			loadedDuration = audioEl.duration;
		}
	}

	async function retryPlayback(): Promise<void> {
		renewalAttempts = 0;
		const renewed = await renewSource(true);
		failed = !renewed;
	}

	async function handleError(): Promise<void> {
		failed = true;
		playing = false;

		// Never loop forever on a missing or unreadable file. Two automatic
		// attempts cover an expired link; after that the user gets Retry.
		if (renewalAttempts >= 2) return;
		renewalAttempts += 1;
		const renewed = await renewSource(false);
		failed = !renewed;
	}
</script>

{#if !currentSrc || failed}
	<div class="caption flex flex-wrap items-center gap-2 opacity-80" role="status">
		<WarningCircleIcon size={14} aria-hidden="true" />
		<span>Audio unavailable</span>
		{#if chatId && fallbackSrc}
			<Button
				variant="ghost"
				size="xs"
				class="h-auto px-1 py-0 underline"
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
			class="size-8 shrink-0 rounded-full border border-current/20 p-0 hover:bg-current/10"
			aria-label={playing ? `Pause ${label}` : `Play ${label}`}
			onclick={() => void toggle()}
		>
			{#if playing}
				<PauseIcon weight="fill" size={16} aria-hidden="true" />
			{:else}
				<PlayIcon weight="fill" size={16} aria-hidden="true" />
			{/if}
		</Button>

		<div class="min-w-0 flex-1">
			<div class="h-1.5 w-full overflow-hidden rounded-full bg-current/20" aria-hidden="true">
				<div class="h-full rounded-full bg-current" style={`width: ${progress}%`}></div>
			</div>
			<div class="data-value mt-1 flex items-center justify-between gap-2 text-[10px] opacity-70">
				<span>{formatClock(playing || current > 0 ? current : 0)}</span>
				<span>{formatClock(total)}</span>
			</div>
		</div>

		<audio
			bind:this={audioEl}
			src={currentSrc}
			preload="metadata"
			class="hidden"
			ontimeupdate={() => {
				current = audioEl?.currentTime ?? 0;
			}}
			onloadedmetadata={onLoaded}
			onplay={() => {
				playing = true;
				renewalAttempts = 0;
			}}
			onpause={() => {
				playing = false;
			}}
			onended={() => {
				playing = false;
				current = 0;
			}}
			onerror={() => void handleError()}
		></audio>
	</div>
{/if}
