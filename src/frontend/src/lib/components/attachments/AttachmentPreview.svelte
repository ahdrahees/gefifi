<script lang="ts">
	import {
		FileUploadContext,
		FileUploadItem,
		FileUploadItemDeleteTrigger,
		FileUploadItemGroup,
		FileUploadItemName,
		FileUploadItems
	} from '@moduix/svelte-tailwind/file-upload';
	import { XIcon } from 'phosphor-svelte';
	import { formatFileSize } from '$lib/format';
	import AttachmentThumbnail from './AttachmentThumbnail.svelte';

	export type AttachmentPreviewVariant = 'chips' | 'cards' | 'rows';

	let {
		variant = 'chips',
		class: className = ''
	}: { variant?: AttachmentPreviewVariant; class?: string } = $props();

	const groupClass = $derived.by(() => {
		if (variant === 'rows')
			return `flex w-full flex-col items-stretch gap-1.5 empty:hidden ${className}`;
		if (variant === 'cards')
			return `flex w-full flex-wrap items-start gap-2 empty:hidden ${className}`;
		return `flex w-full flex-wrap items-start gap-1.5 empty:hidden ${className}`;
	});

	const itemClass = $derived(
		variant === 'rows'
			? 'border-hairline bg-surface flex w-full min-w-0 grow basis-full items-center gap-2.5 rounded-md border p-2'
			: 'border-hairline bg-surface-subtle flex max-w-full min-w-0 grow-0 basis-auto items-center gap-2 rounded-md border px-1 py-1'
	);

	const thumbClass = $derived(
		variant === 'rows'
			? 'border-hairline bg-surface-subtle flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-sm border'
			: 'border-hairline bg-surface flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-sm border'
	);
</script>

<FileUploadItemGroup class={groupClass}>
	{#if variant === 'cards'}
		<FileUploadItems />
	{:else}
		<FileUploadContext>
			{#snippet render(context)}
				{#each context().acceptedFiles as file (file.name + file.size + file.lastModified)}
					<FileUploadItem {file} class={itemClass}>
						<div class={thumbClass}>
							<AttachmentThumbnail {file} />
						</div>

						<div class="flex min-w-0 flex-1 flex-col">
							<FileUploadItemName class="body-sm-strong text-ink truncate" />
							<p class="data-value text-muted-foreground text-[10px]">
								{formatFileSize(file.size)}
							</p>
						</div>

						<FileUploadItemDeleteTrigger class="size-6 shrink-0" aria-label={`Remove ${file.name}`}>
							<XIcon size={12} aria-hidden="true" />
						</FileUploadItemDeleteTrigger>
					</FileUploadItem>
				{/each}
			{/snippet}
		</FileUploadContext>
	{/if}
</FileUploadItemGroup>
