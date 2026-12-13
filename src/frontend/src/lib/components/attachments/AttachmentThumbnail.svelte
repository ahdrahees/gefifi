<script lang="ts">
	import { FileDocIcon, FileIcon, FilePdfIcon, FileTextIcon, FileXlsIcon } from 'phosphor-svelte';

	let { file, class: className = '' }: { file: File; class?: string } = $props();

	let previewUrl = $state('');
	const isImage = $derived(file.type.startsWith('image/'));
	const extension = $derived(file.name.split('.').pop()?.toLowerCase() ?? '');

	$effect(() => {
		if (!isImage) {
			previewUrl = '';
			return;
		}

		const url = URL.createObjectURL(file);
		previewUrl = url;
		return () => URL.revokeObjectURL(url);
	});
</script>

{#if isImage && previewUrl}
	<img src={previewUrl} alt="" class={`size-full object-cover ${className}`} loading="lazy" />
{:else if extension === 'pdf'}
	<FilePdfIcon size={16} class={`text-muted-foreground ${className}`} aria-hidden="true" />
{:else if ['doc', 'docx', 'txt', 'rtf', 'odt'].includes(extension)}
	<FileDocIcon size={16} class={`text-muted-foreground ${className}`} aria-hidden="true" />
{:else if ['xls', 'xlsx', 'csv', 'ods'].includes(extension)}
	<FileXlsIcon size={16} class={`text-muted-foreground ${className}`} aria-hidden="true" />
{:else if ['dwg', 'dxf'].includes(extension)}
	<FileTextIcon size={16} class={`text-muted-foreground ${className}`} aria-hidden="true" />
{:else}
	<FileIcon size={16} class={`text-muted-foreground ${className}`} aria-hidden="true" />
{/if}
