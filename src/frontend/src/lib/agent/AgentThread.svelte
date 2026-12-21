<script lang="ts">
	import type {
		AgentApproval,
		AgentContent,
		AgentContentPart,
		AgentEvent,
		ArtifactPart
	} from '$lib/types/agent-api';
	import { marked } from 'marked';
	import DOMPurify from 'dompurify';
	import { SvelteMap } from 'svelte/reactivity';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Collapsible,
		CollapsibleContent,
		CollapsibleIndicator,
		CollapsibleTrigger
	} from '@moduix/svelte-tailwind/collapsible';
	import { DownloadSimpleIcon, FileTextIcon } from 'phosphor-svelte';
	import { formatStatus } from '$lib/format';
	import { buildChatDirectory, describeToolCall } from '$lib/components/agent/toolLabels';
	import AgentApprovalCard from './AgentApprovalCard.svelte';

	interface Props {
		events: AgentEvent[];
		artifacts: Record<string, ArtifactPart>;
		isGenerating?: boolean;
	}

	let { events, artifacts, isGenerating = false }: Props = $props();

	marked.use({ breaks: true, gfm: true });

	// Artifact Helper
	// Pattern: [Uploaded Artifact: "filename"]
	const ARTIFACT_REGEX = /\[Uploaded Artifact: "([^"]+)"\]/g;

	const assistantMarkdownClass =
		'prose prose-sm dark:prose-invert max-w-none [overflow-wrap:anywhere] [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:ps-4 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:ps-4 [&_li]:my-0.5 [&_h1]:my-2 [&_h1]:text-[20px] [&_h1]:leading-7 [&_h1]:font-semibold [&_h2]:my-2 [&_h2]:text-[16px] [&_h2]:font-semibold [&_h3]:my-1 [&_h3]:text-sm [&_h3]:font-semibold [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-surface-subtle [&_pre]:p-2 [&_pre]:text-[12px] [&_pre]:max-w-full [&_pre]:[overflow-wrap:normal] [&_code]:font-mono [&_code]:text-[12px] [&_a]:text-brand [&_a]:underline [&_blockquote]:my-1 [&_blockquote]:border-s-2 [&_blockquote]:border-hairline-strong [&_blockquote]:ps-2 [&_blockquote]:text-muted-foreground [&_table]:my-2 [&_table]:block [&_table]:w-full [&_table]:max-w-full [&_table]:overflow-x-auto [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-md [&_video]:h-auto [&_video]:max-w-full [&_svg]:max-w-full';

	// The user bubble is inverted per theme, so typography is applied without
	// the `prose` palette (which would force a dark body colour on light text).
	const userMarkdownClass =
		'max-w-none [overflow-wrap:anywhere] [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:ps-4 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:ps-4 [&_li]:my-0.5 [&_h1]:my-2 [&_h1]:text-[20px] [&_h1]:leading-7 [&_h1]:font-semibold [&_h2]:my-2 [&_h2]:text-[16px] [&_h2]:font-semibold [&_h3]:my-1 [&_h3]:text-sm [&_h3]:font-semibold [&_a]:underline [&_a]:underline-offset-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-action-hover [&_pre]:p-2 [&_pre]:text-[12px] [&_pre]:max-w-full [&_pre]:[overflow-wrap:normal] [&_code]:font-mono [&_code]:text-[12px] [&_blockquote]:my-1 [&_blockquote]:border-s-2 [&_blockquote]:border-current/30 [&_blockquote]:ps-2 [&_table]:my-2 [&_table]:block [&_table]:w-full [&_table]:max-w-full [&_table]:overflow-x-auto [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-md [&_video]:h-auto [&_video]:max-w-full [&_svg]:max-w-full';

	type ParsedPart = { type: 'text' | 'artifact'; value: string; artifact?: ArtifactPart };

	function parseMessageParts(text: string): ParsedPart[] {
		const parts: ParsedPart[] = [];
		let lastIndex = 0;
		let match: RegExpExecArray | null;

		ARTIFACT_REGEX.lastIndex = 0;
		while ((match = ARTIFACT_REGEX.exec(text)) !== null) {
			if (match.index > lastIndex) {
				const textPart = text.substring(lastIndex, match.index).trim();
				if (textPart) parts.push({ type: 'text', value: textPart });
			}

			const artifactName = match[1];
			parts.push({
				type: 'artifact',
				value: artifactName,
				artifact: artifacts[artifactName]
			});

			lastIndex = match.index + match[0].length;
		}

		if (lastIndex < text.length) {
			const textPart = text.substring(lastIndex).trim();
			if (textPart) parts.push({ type: 'text', value: textPart });
		}

		return parts;
	}

	function isImageArtifact(name: string): boolean {
		const ext = name.split('.').pop()?.toLowerCase() || '';
		return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext);
	}

	function getArtifactUrl(artifact: ArtifactPart | undefined): string | null {
		if (artifact?.inlineData?.data) {
			// Convert URL-safe base64 (base64url) to standard base64 if needed
			let base64Data = artifact.inlineData.data.replace(/-/g, '+').replace(/_/g, '/');
			while (base64Data.length % 4) {
				base64Data += '=';
			}
			return `data:${artifact.inlineData.mimeType};base64,${base64Data}`;
		}
		return null;
	}

	function escapeHtml(value: string): string {
		return value
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

	function renderMarkdown(text: string): string {
		try {
			const html = marked.parse(text) as string;
			return DOMPurify.sanitize(html);
		} catch (error) {
			console.error('Markdown rendering error', error);
			// Never hand raw markup back to {@html}; show the source as text.
			return escapeHtml(text);
		}
	}

	function downloadArtifact(url: string, name: string) {
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = name;
		anchor.rel = 'noreferrer';
		anchor.click();
	}

	function getApproval(part: AgentContentPart): AgentApproval | null {
		const response = part.functionResponse?.response;
		const wrapped = response as Record<string, unknown> | undefined;
		const result = wrapped?.result as Record<string, unknown> | undefined;
		const candidate = response?.approval ?? result?.approval;
		return candidate && typeof candidate === 'object' ? (candidate as AgentApproval) : null;
	}

	function processEventContent(content: AgentContent | null | undefined) {
		const allArtifacts: Array<{ value: string; artifact: ArtifactPart }> = [];
		const allText: string[] = [];
		const allApprovals: AgentApproval[] = [];

		if (content?.parts) {
			content.parts.forEach((part) => {
				// Reasoning/thought parts are never shown in the end-user thread.
				if (part.thought) return;

				const approval = getApproval(part);
				if (approval) {
					allApprovals.push(approval);
				}

				if (part.text) {
					parseMessageParts(part.text).forEach((parsed) => {
						if (parsed.type === 'artifact' && parsed.artifact) {
							allArtifacts.push({ value: parsed.value, artifact: parsed.artifact });
						} else {
							allText.push(parsed.value);
						}
					});
				}
			});
		}

		return { artifacts: allArtifacts, texts: allText, approvals: allApprovals };
	}

	function hasTextContent(event: AgentEvent): boolean {
		return !!event.content?.parts?.some(
			(part) => !part.thought && typeof part.text === 'string' && part.text.trim().length > 0
		);
	}

	function hasApprovalContent(event: AgentEvent): boolean {
		return !!event.content?.parts?.some((part) => getApproval(part) !== null);
	}

	function hasToolActivity(event: AgentEvent): boolean {
		return !!event.content?.parts?.some((part) => part.functionCall != null);
	}

	function shouldRenderEvent(event: AgentEvent): boolean {
		return hasTextContent(event) || hasApprovalContent(event) || hasToolActivity(event);
	}

	interface ToolCallInfo {
		callId: string | null;
		name: string;
		label: string;
		argsText: string | null;
	}

	function getToolCalls(
		event: AgentEvent,
		chatDirectory: Map<string, string[]>,
		responsesByCallId: Map<string, { response: Record<string, unknown> }>
	): ToolCallInfo[] {
		if (!event.content?.parts) return [];
		return event.content.parts
			.filter((part) => part.functionCall != null)
			.map((part) => {
				const call = part.functionCall!;
				const args =
					call.args && typeof call.args === 'object'
						? (call.args as Record<string, unknown>)
						: null;
				let argsText: string | null = null;
				try {
					argsText = args ? JSON.stringify(args) : null;
				} catch {
					argsText = null;
				}
				if (argsText && argsText.length > 1000) {
					argsText = argsText.slice(0, 1000) + '… (truncated)';
				}
				const response = (call.id && responsesByCallId.get(call.id)?.response) || null;
				return {
					callId: call.id ?? null,
					name: call.name,
					label: describeToolCall(call.name, args, response, chatDirectory),
					argsText
				};
			});
	}

	interface ToolResultInfo {
		status: string | null;
		summary: string | null;
	}

	function summarizeToolResult(response: Record<string, unknown>): ToolResultInfo {
		const status = typeof response.status === 'string' && response.status ? response.status : null;
		let message =
			(typeof response.error_message === 'string' && response.error_message) ||
			(typeof response.message === 'string' && response.message) ||
			null;
		// A plain "...retrieved/updated successfully" says nothing the success
		// badge doesn't already say — hide it to avoid stating success twice.
		if (message && status === 'success' && /successfully\.?\s*$/i.test(message)) {
			message = null;
		}
		return {
			status,
			summary: message && message.length > 300 ? message.slice(0, 300) + '… (truncated)' : message
		};
	}

	function toolStatusVariant(status: string | null | undefined): 'success' | 'warning' | 'outline' {
		if (status === 'success') return 'success';
		if (status === 'error' || status === 'failed' || status === 'failure') return 'warning';
		return 'outline';
	}

	// Index of functionResponse events by their call id, so each result
	// renders under its tool call instead of as a separate chat bubble.
	let toolResponsesByCallId = $derived.by(() => {
		const map = new SvelteMap<string, { response: Record<string, unknown> }>();
		for (const event of events) {
			for (const part of event.content?.parts ?? []) {
				const functionResponse = part.functionResponse;
				if (functionResponse?.id) {
					map.set(functionResponse.id, { response: functionResponse.response ?? {} });
				}
			}
		}
		return map;
	});

	let toolResultsByCallId = $derived.by(() => {
		const map = new SvelteMap<string, ToolResultInfo>();
		for (const [callId, { response }] of toolResponsesByCallId) {
			map.set(callId, summarizeToolResult(response));
		}
		return map;
	});

	let chatDirectory = $derived.by(() => buildChatDirectory(events));

	// The caret only blinks on the newest assistant answer, not on tool
	// chatter or approval cards that arrive afterwards.
	let lastAssistantTextIndex = $derived.by(() => {
		for (let index = events.length - 1; index >= 0; index -= 1) {
			const event = events[index];
			if (event.author !== 'user' && hasTextContent(event)) return index;
		}
		return -1;
	});
</script>

<div class="flex w-full min-w-0 flex-col gap-4 p-4">
	{#each events as event, eventIndex (event.id ?? eventIndex)}
		{#if shouldRenderEvent(event)}
			{@const isUser = event.author === 'user'}
			{@const {
				artifacts: messageArtifacts,
				texts: messageTexts,
				approvals: messageApprovals
			} = processEventContent(event.content)}
			{@const toolCalls = isUser ? [] : getToolCalls(event, chatDirectory, toolResponsesByCallId)}

			<div class="flex w-full min-w-0 {isUser ? 'justify-end' : 'justify-start'}">
				<div class="flex max-w-[85%] min-w-0 flex-col gap-2 sm:max-w-[75%]">
					{#each messageApprovals as approval (approval.id)}
						<AgentApprovalCard {approval} {artifacts} />
					{/each}

					{#each messageArtifacts as artifact, artifactIndex (artifactIndex)}
						{@const url = getArtifactUrl(artifact.artifact)}
						{#if isImageArtifact(artifact.value) && url}
							<img
								src={url}
								alt={artifact.value}
								class="border-hairline bg-surface-subtle max-h-[280px] max-w-[min(280px,100%)] rounded-lg border object-contain"
							/>
						{:else}
							<div
								class="border-hairline bg-surface flex min-w-0 items-center gap-2 rounded-md border px-2 py-2"
							>
								<FileTextIcon class="text-muted-foreground shrink-0" aria-hidden="true" />
								<p class="data-value min-w-0 flex-1 truncate">{artifact.value}</p>
								{#if url}
									<Button
										variant="link"
										size="xs"
										class="body-sm-strong shrink-0"
										onclick={() => downloadArtifact(url, artifact.value)}
									>
										<DownloadSimpleIcon aria-hidden="true" />
										Download
									</Button>
								{/if}
							</div>
						{/if}
					{/each}

					{#each messageTexts as text, textIndex (textIndex)}
						{#if isUser}
							<div class="bg-action text-action-foreground max-w-full min-w-0 rounded-lg px-3 py-2">
								<div class="body-sm {userMarkdownClass}">
									<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized by DOMPurify in renderMarkdown -->
									{@html renderMarkdown(text)}
								</div>
							</div>
						{:else}
							<div
								class="border-hairline bg-surface max-w-full min-w-0 rounded-lg border px-3 py-2"
							>
								<div class="body-sm text-ink {assistantMarkdownClass}">
									<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized by DOMPurify in renderMarkdown -->
									{@html renderMarkdown(text)}
									{#if isGenerating && eventIndex === lastAssistantTextIndex && textIndex === messageTexts.length - 1}
										<span
											class="bg-ink ms-1 inline-block h-4 w-1.5 animate-pulse rounded-[1px] align-middle"
											aria-hidden="true"
										></span>
									{/if}
								</div>
							</div>
						{/if}
					{/each}

					{#if toolCalls.length > 0}
						<Collapsible class="border-hairline bg-surface w-full min-w-0 rounded-md border">
							<CollapsibleTrigger class="px-2.5 py-1.5">
								<span class="body-sm-strong">Tool activity ({toolCalls.length})</span>
								<CollapsibleIndicator class="text-muted-foreground" />
							</CollapsibleTrigger>
							<CollapsibleContent>
								<div class="border-hairline flex flex-col gap-2 border-t p-2">
									{#each toolCalls as toolCall, toolIndex (toolCall.callId ?? `${toolCall.name}-${toolIndex}`)}
										{@const result = toolCall.callId
											? toolResultsByCallId.get(toolCall.callId)
											: undefined}
										<div
											class="border-hairline bg-surface-subtle max-w-full min-w-0 rounded-md border px-2 py-1.5"
										>
											<div class="flex flex-wrap items-center gap-2">
												<span class="body-sm text-ink min-w-0 flex-1 break-words">
													{toolCall.label}
												</span>
												<Badge
													size="sm"
													variant={toolStatusVariant(result?.status)}
													class="shrink-0"
												>
													{formatStatus(result?.status || 'pending')}
												</Badge>
											</div>
											{#if result?.summary}
												<p class="caption text-muted-foreground mt-1 break-words">
													{result.summary}
												</p>
											{/if}
											{#if toolCall.argsText}
												<Collapsible class="mt-1">
													<CollapsibleTrigger class="py-0">
														<span class="caption text-muted-foreground">Arguments</span>
														<CollapsibleIndicator class="text-muted-foreground" />
													</CollapsibleTrigger>
													<CollapsibleContent>
														<pre
															class="data-value bg-surface mt-1 max-h-32 max-w-full overflow-auto rounded-sm p-2 break-all whitespace-pre-wrap">{toolCall.argsText}</pre>
													</CollapsibleContent>
												</Collapsible>
											{/if}
										</div>
									{/each}
								</div>
							</CollapsibleContent>
						</Collapsible>
					{/if}
				</div>
			</div>
		{/if}
	{/each}
</div>
