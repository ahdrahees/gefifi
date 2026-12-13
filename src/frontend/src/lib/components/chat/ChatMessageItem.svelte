<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Pathname } from '$app/types';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Card, CardBody } from '@moduix/svelte-tailwind/card';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import {
		ArrowSquareOutIcon,
		FileDocIcon,
		FileIcon,
		FilePdfIcon,
		FileTextIcon,
		FileXlsIcon,
		ImageSquareIcon,
		InfoIcon
	} from 'phosphor-svelte';
	import { formatDate, formatFileSize, formatMoney, formatTime } from '$lib/format';
	import {
		fileKind,
		isViewableFile,
		safeUrl,
		type ChatMessageView
	} from '$lib/components/chat/chatView';
	import ChatVoicePlayer from './ChatVoicePlayer.svelte';

	interface Props {
		message: ChatMessageView;
		currentUserId: string;
		otherName: string;
		chatId?: string;
		requestTypeHint?: 'work' | 'material' | null;
		onretry?: (messageId: string) => void;
		ondiscard?: (messageId: string) => void;
	}

	let {
		message,
		currentUserId,
		otherName,
		chatId = '',
		requestTypeHint = null,
		onretry,
		ondiscard
	}: Props = $props();

	const isOwn = $derived(message.senderId === currentUserId);
	const isSystem = $derived(message.senderId === 'system');
	const retryTone = $derived(isOwn ? 'text-current' : 'text-danger-ink');
	const discardTone = $derived(isOwn ? 'text-current' : 'text-muted-foreground');
	const bubbleClass = $derived(
		message.audioType === 'voice'
			? 'w-[24rem] max-w-[92%] rounded-lg px-3 py-1.5'
			: 'max-w-[85%] min-w-24 rounded-lg px-3 py-2 sm:max-w-[70%]'
	);
	const bubbleTone = $derived(
		message.deliveryState === 'failed'
			? 'border border-danger-border'
			: isOwn
				? ''
				: 'border border-hairline'
	);

	function attachmentIcon(fileName: string) {
		const kind = fileKind(fileName);
		if (kind === 'pdf') return FilePdfIcon;
		if (kind === 'document') return FileDocIcon;
		if (kind === 'sheet') return FileXlsIcon;
		if (kind === 'cad') return FileTextIcon;
		if (kind === 'image') return ImageSquareIcon;
		return FileIcon;
	}

	const requestHref = $derived.by((): Pathname | null => {
		if (message.ExpertRequestId) {
			return `/requests/${message.ExpertRequestId}?type=work` as Pathname;
		}
		if (message.MaterialRequestId) {
			return `/requests/${message.MaterialRequestId}?type=material` as Pathname;
		}
		return null;
	});

	const contractHref = $derived<Pathname | null>(
		message.contractId ? (`/contracts/${message.contractId}` as Pathname) : null
	);

	const quoteHref = $derived.by((): Pathname | null => {
		if (!message.requestId) return null;
		const type = message.requestType ?? requestTypeHint ?? 'work';
		return `/requests/${message.requestId}?type=${type}&tab=quotes` as Pathname;
	});
	const quoteRequestType = $derived(message.requestType ?? requestTypeHint ?? 'work');

	const systemHref = $derived.by((): Pathname | null => {
		if (message.contractId) return `/contracts/${message.contractId}` as Pathname;
		if (message.quoteRequestId) {
			const type = requestTypeHint ? `type=${requestTypeHint}&` : '';
			return `/requests/${message.quoteRequestId}?${type}tab=quotes` as Pathname;
		}
		if (message.ExpertRequestId) {
			return `/requests/${message.ExpertRequestId}?type=work` as Pathname;
		}
		if (message.MaterialRequestId) {
			return `/requests/${message.MaterialRequestId}?type=material` as Pathname;
		}
		return null;
	});

	// A stored private path is not playable. Use the signed URL when the API
	// provided one, and only fall back to the local blob for an optimistic send.
	const audioPlaybackSrc = $derived.by(() => {
		const signed = safeUrl(message.signedAudioUrl);
		if (signed) return signed;
		const raw = message.audioUrl ?? '';
		return raw.startsWith('blob:') ? (safeUrl(raw) ?? '') : '';
	});
</script>

{#snippet messageFooter()}
	<div class="flex flex-wrap items-center justify-end gap-2">
		{#if message.deliveryState === 'sending'}
			<span class="caption flex items-center gap-1 opacity-70">
				<Spinner size="xs" decorative />
				Sending
			</span>
		{:else if message.deliveryState === 'failed'}
			<span
				class="caption flex flex-wrap items-center gap-1"
				class:text-danger-ink={!isOwn}
				class:opacity-80={isOwn}
			>
				Not sent
				<Button
					variant="link"
					size="xs"
					class={`h-auto p-0 underline ${retryTone}`}
					onclick={() => onretry?.(message.id)}
				>
					Retry
				</Button>
				<Button
					variant="link"
					size="xs"
					class={`h-auto p-0 underline ${discardTone}`}
					onclick={() => ondiscard?.(message.id)}
				>
					Discard
				</Button>
			</span>
		{/if}
		<span class="data-value text-[10px] opacity-70">{formatTime(message.timestamp)}</span>
	</div>
{/snippet}

{#if isSystem}
	<div class="flex justify-center px-2 py-1">
		{#if systemHref}
			<a
				href={resolve(systemHref as '/requests')}
				class="border-hairline bg-surface-subtle text-muted-foreground focus-visible:outline-ring hover:text-ink inline-flex max-w-[85%] items-center gap-2 rounded-full border px-3 py-1.5 transition-colors focus-visible:outline-2"
			>
				<InfoIcon size={14} class="shrink-0" aria-hidden="true" />
				<span class="caption min-w-0 whitespace-normal">{message.content}</span>
				<ArrowSquareOutIcon size={12} class="shrink-0" aria-hidden="true" />
			</a>
		{:else}
			<div
				class="border-hairline bg-surface-subtle text-muted-foreground flex max-w-[85%] items-center gap-2 rounded-full border px-3 py-1.5"
			>
				<InfoIcon size={14} class="shrink-0" aria-hidden="true" />
				<span class="caption min-w-0 whitespace-normal">{message.content}</span>
			</div>
		{/if}
	</div>
{:else if message.messageType === 'quote'}
	<div class="flex" class:justify-end={isOwn} class:justify-start={!isOwn}>
		<Card size="sm" class="max-w-[85%] sm:max-w-[70%]">
			<CardBody class="space-y-2">
				<div class="flex flex-wrap items-center gap-2">
					<span class="eyebrow-mono">Quote</span>
					<Badge size="sm" variant="outline">
						{quoteRequestType === 'material' ? 'Material request' : 'Work request'}
					</Badge>
				</div>

				{#if message.quoteTitle}
					<p class="body-sm-strong text-ink break-words">{message.quoteTitle}</p>
				{:else if message.content}
					<p class="body-sm text-ink break-words whitespace-pre-wrap">{message.content}</p>
				{/if}

				{#if typeof message.quoteAmount === 'number'}
					<p class="data-value-lg text-ink">
						{formatMoney(message.quoteAmount, message.quoteCurrency)}
					</p>
				{/if}

				{#if message.quoteValidity}
					<p class="caption text-muted-foreground">
						Valid until <span class="data-value">{formatDate(message.quoteValidity)}</span>
					</p>
				{/if}

				{#if message.attachments && message.attachments.length > 0}
					<ul class="space-y-1">
						{#each message.attachments as attachment (attachment.filePath)}
							{@const Icon = attachmentIcon(attachment.fileName)}
							<li>
								<a
									href={safeUrl(attachment.filePath) ?? undefined}
									target="_blank"
									rel="noopener noreferrer external"
									class="border-hairline bg-surface hover:bg-surface-subtle flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors"
								>
									<Icon size={16} class="text-muted-foreground shrink-0" aria-hidden="true" />
									<span class="body-sm min-w-0 flex-1 truncate">{attachment.fileName}</span>
									<span class="data-value text-muted-foreground shrink-0">
										{formatFileSize(attachment.size)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}

				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="data-value text-muted-foreground">{formatTime(message.timestamp)}</span>
					{#if quoteHref}
						<Button size="xs" variant="outline" class="btn-secondary">
							{#snippet asChild(props)}
								<a {...props()} href={resolve(quoteHref as '/requests')}>
									Open request
									<ArrowSquareOutIcon aria-hidden="true" />
								</a>
							{/snippet}
						</Button>
					{/if}
				</div>
			</CardBody>
		</Card>
	</div>
{:else if contractHref}
	<div class="flex" class:justify-end={isOwn} class:justify-start={!isOwn}>
		<Card size="sm" class="max-w-[85%] sm:max-w-[70%]">
			<CardBody class="space-y-2">
				<div class="flex flex-wrap items-center gap-2">
					<span class="eyebrow-mono">Contract</span>
					<Badge size="sm" variant="outline">Shared in chat</Badge>
				</div>

				{#if message.content}
					<p class="body-sm text-ink break-words whitespace-pre-wrap">{message.content}</p>
				{/if}

				{#if message.attachments && message.attachments.length > 0}
					<ul class="space-y-1">
						{#each message.attachments as attachment (attachment.filePath)}
							{@const Icon = attachmentIcon(attachment.fileName)}
							<li>
								<a
									href={safeUrl(attachment.filePath) ?? undefined}
									target="_blank"
									rel="noopener noreferrer external"
									class="border-hairline bg-surface hover:bg-surface-subtle flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors"
								>
									<Icon size={16} class="text-muted-foreground shrink-0" aria-hidden="true" />
									<span class="body-sm min-w-0 flex-1 truncate">{attachment.fileName}</span>
									<span class="data-value text-muted-foreground shrink-0">
										{formatFileSize(attachment.size)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}

				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="data-value text-muted-foreground">{formatTime(message.timestamp)}</span>
					<Button size="xs" variant="outline" class="btn-secondary">
						{#snippet asChild(props)}
							<a {...props()} href={resolve(contractHref as '/requests')}>
								View contract
								<ArrowSquareOutIcon aria-hidden="true" />
							</a>
						{/snippet}
					</Button>
				</div>
			</CardBody>
		</Card>
	</div>
{:else}
	<div class="flex items-end gap-2" class:justify-end={isOwn}>
		{#if !isOwn}
			<span
				class="bg-surface-subtle text-muted-foreground border-hairline flex size-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-medium"
			>
				{otherName
					.split(/\s+/)
					.filter(Boolean)
					.slice(0, 2)
					.map((part) => part[0])
					.join('')
					.toUpperCase() || '?'}
			</span>
		{/if}

		<div
			class={[bubbleClass, bubbleTone].filter(Boolean).join(' ')}
			class:rounded-br-sm={isOwn}
			class:bg-bubble-own={isOwn}
			class:text-bubble-own-foreground={isOwn}
			class:rounded-bl-sm={!isOwn}
			class:bg-surface-subtle={!isOwn}
		>
			{#if message.audioType === 'voice'}
				{#key audioPlaybackSrc || message.audioUrl}
					<ChatVoicePlayer
						src={audioPlaybackSrc}
						chatId={message.audioUrl?.startsWith('blob:') ? '' : chatId}
						fallbackSrc={safeUrl(message.audioUrl) ?? ''}
						duration={message.audioDuration ?? 0}
						label={`Voice message from ${isOwn ? 'you' : otherName}`}
					>
						{#snippet footer()}
							{@render messageFooter()}
						{/snippet}
					</ChatVoicePlayer>
				{/key}
			{:else}
				{#if message.images && message.images.length > 0}
					<div class="mb-2 grid gap-1.5" class:grid-cols-2={message.images.length > 1}>
						{#each message.images as imageSrc, index (imageSrc)}
							{@const safeImageSrc = safeUrl(imageSrc)}
							{#if safeImageSrc}
								<a
									href={safeImageSrc}
									target="_blank"
									rel="noopener noreferrer external"
									class="block overflow-hidden rounded-md border border-current/15"
									aria-label={`Open image ${index + 1} from ${isOwn ? 'your message' : otherName}`}
								>
									<img
										src={safeImageSrc}
										alt={`Chat image ${index + 1}`}
										class="max-h-64 w-full object-cover"
										loading="lazy"
									/>
								</a>
							{/if}
						{/each}
					</div>
				{/if}

				{#if message.localFiles && message.localFiles.length > 0}
					<ul class="mb-2 space-y-1">
						{#each message.localFiles as file (file.name)}
							<li class="flex items-center gap-2 rounded-md border border-current/15 px-2 py-1.5">
								<FileIcon size={14} class="shrink-0 opacity-70" aria-hidden="true" />
								<span class="caption min-w-0 flex-1 truncate">{file.name}</span>
								<span class="data-value shrink-0 opacity-70">{formatFileSize(file.size)}</span>
							</li>
						{/each}
					</ul>
				{/if}

				{#if message.attachments && message.attachments.length > 0}
					<ul class="mb-2 space-y-1">
						{#each message.attachments as attachment (attachment.filePath)}
							{@const Icon = attachmentIcon(attachment.fileName)}
							<li>
								<a
									href={safeUrl(attachment.filePath) ?? undefined}
									target="_blank"
									rel="noopener noreferrer external"
									download={isViewableFile(attachment.fileName) ? undefined : attachment.fileName}
									class="flex items-center gap-2 rounded-md border border-current/15 px-2 py-1.5 transition-colors hover:bg-current/5"
								>
									<Icon size={16} class="shrink-0 opacity-70" aria-hidden="true" />
									<span class="body-sm min-w-0 flex-1 truncate">{attachment.fileName}</span>
									<span class="data-value shrink-0 opacity-70">
										{formatFileSize(attachment.size)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}

				{#if message.content && message.content.trim()}
					<p class="body-sm break-words whitespace-pre-wrap">{message.content}</p>
				{/if}
			{/if}

			{#if requestHref && !contractHref}
				<div class="mt-2">
					<a
						href={resolve(requestHref as '/requests')}
						class="caption inline-flex items-center gap-1 rounded-sm border border-current/20 px-1.5 py-0.5 opacity-80 transition-opacity hover:opacity-100"
					>
						<FileTextIcon size={12} aria-hidden="true" />
						View request
					</a>
				</div>
			{/if}

			{#if message.audioType !== 'voice'}
				<div class="mt-1.5">
					{@render messageFooter()}
				</div>
			{/if}

			{#if message.deliveryState === 'failed' && message.deliveryError}
				<p class="caption mt-1 text-end" class:text-danger-ink={!isOwn} class:opacity-75={isOwn}>
					{message.deliveryError}
				</p>
			{/if}
		</div>
	</div>
{/if}
