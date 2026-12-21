<script lang="ts">
	import type { AgentApproval, ArtifactPart } from '$lib/types/agent-api';
	import apiClient, { ApiError } from '$lib/api';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Alert,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Card, CardBody, CardHeader, CardTitle } from '@moduix/svelte-tailwind/card';
	import {
		Collapsible,
		CollapsibleContent,
		CollapsibleIndicator,
		CollapsibleTrigger
	} from '@moduix/svelte-tailwind/collapsible';
	import { CheckCircleIcon, WarningCircleIcon } from 'phosphor-svelte';
	import { closeAgent } from '$lib/agent/agentUi.svelte';
	import { saveRequestDraft } from '$lib/requests/draftHandoff';

	interface Props {
		approval: AgentApproval;
		artifacts: Record<string, ArtifactPart>;
	}

	let { approval, artifacts }: Props = $props();

	let submitting = $state(false);
	let done = $state(false);
	let doneHref = $state('');
	let doneLabel = $state('Done');
	let discarded = $state(false);
	let error = $state('');
	let claimToken = '';

	const storageKey = () => `gefifi:approval:${approval.id}`;
	const claimStorageKey = () => `gefifi:approval-claim:${approval.id}`;

	function readStoredClaim(): string {
		try {
			return window.localStorage.getItem(claimStorageKey()) ?? '';
		} catch {
			return '';
		}
	}

	function storeClaim(token: string) {
		try {
			window.localStorage.setItem(claimStorageKey(), token);
		} catch {
			// The claim is still valid for this tab; persistence is best-effort.
		}
	}

	function clearStoredClaim() {
		try {
			window.localStorage.removeItem(claimStorageKey());
		} catch {
			// Ignore unavailable storage.
		}
	}

	function readLocalMarker(): {
		href?: string;
		label?: string;
		claimToken?: string;
		pending?: boolean;
	} | null {
		try {
			const saved = window.localStorage.getItem(storageKey());
			if (!saved) return null;
			return JSON.parse(saved) as {
				href?: string;
				label?: string;
				claimToken?: string;
				pending?: boolean;
			};
		} catch {
			return null;
		}
	}

	async function syncCompletion(token: string, href: string, label: string): Promise<boolean> {
		for (let attempt = 0; attempt < 3; attempt += 1) {
			try {
				await apiClient.completeAgentApproval(approval.id, token, href, label);
				return true;
			} catch (cause) {
				// A 4xx will not succeed on retry. Network errors and 5xx may.
				if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
					return false;
				}
				if (attempt === 2) return false;
				await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
			}
		}
		return false;
	}

	onMount(async () => {
		claimToken = readStoredClaim();
		const saved = readLocalMarker();
		if (saved) {
			doneHref = saved.href ?? '';
			doneLabel = saved.label ?? 'Already confirmed';
			done = true;
		}

		// The server record is shared across browsers/devices. Read it first;
		// a completed record wins over any stale local marker.
		try {
			const record = await apiClient.getAgentApproval(approval.id);
			if (record.status === 'completed') {
				markDone(record.href ?? '', record.label ?? 'Already confirmed', claimToken, false);
				return;
			}
		} catch {
			// 404 means this approval has not been confirmed yet.
		}

		// A previous attempt may have completed the action but failed to sync
		// the completion. Retry with the same claim token; this never reruns
		// the action.
		if (saved?.pending) {
			const token = saved.claimToken || claimToken;
			if (token) {
				const synced = await syncCompletion(token, saved.href ?? '', saved.label ?? 'Done');
				if (synced) {
					markDone(saved.href ?? '', saved.label ?? 'Done', token, false);
				}
			}
		}
	});

	function markDone(href: string, label: string, token = claimToken, pending = false) {
		doneHref = href;
		doneLabel = label;
		done = true;
		if (!pending) {
			clearStoredClaim();
		} else if (token) {
			storeClaim(token);
		}
		try {
			window.localStorage.setItem(
				storageKey(),
				JSON.stringify({ href, label, claimToken: token, pending })
			);
		} catch {
			// Local storage can be unavailable; the server action already succeeded.
		}
	}

	const buttonLabel = $derived.by(() => {
		if (approval.action === 'chat_message') return 'Send message';
		if (approval.action === 'contract') return 'Draft contract';
		if (approval.action === 'quote_accept') return 'Accept quote';
		return 'Create request';
	});

	/** Only the two request actions can be handed to the editable form. */
	const canEditDraft = $derived(
		approval.action === 'work_request' || approval.action === 'material_request'
	);

	const preview = $derived.by(() => {
		const payload = approval.payload;
		if (approval.action === 'chat_message') return String(payload.content ?? '');
		if (approval.action === 'work_request' || approval.action === 'material_request') {
			return String(payload.description ?? '');
		}
		if (approval.action === 'contract') return String(payload.workDetails ?? '');
		if (approval.action === 'quote_accept') {
			return 'This accepts the selected quote, rejects the other quotes for the request, and marks it contracted.';
		}
		return '';
	});

	// Chat cards already repeat the message in the summary list; only render the
	// preview when it adds information.
	const showPreview = $derived(preview.length > 0 && !approval.summary.includes(preview));

	const payloadWarnings = $derived.by(() => {
		const raw = approval.payload?.warnings;
		if (Array.isArray(raw)) return raw.filter((item): item is string => typeof item === 'string');
		if (typeof raw === 'string' && raw) return [raw];
		return [];
	});

	const payloadEntries = $derived.by(() =>
		Object.entries(approval.payload ?? {}).filter(([key]) => key !== 'warnings')
	);

	function formatPayloadValue(value: unknown): string {
		if (value === null || value === undefined || value === '') return '—';
		if (typeof value === 'string') return value;
		if (typeof value === 'number' || typeof value === 'boolean') return String(value);
		try {
			return JSON.stringify(value, null, 2);
		} catch {
			return String(value);
		}
	}

	function discard() {
		if (submitting) return;
		discarded = true;
		error = '';
	}

	/**
	 * Hand the draft to the editable request form. This is deliberately not an
	 * approval: nothing is created and no claim is taken, so Confirm stays the
	 * only path that runs the action from this card.
	 */
	function editDraft() {
		if (submitting) return;

		const isMaterial = approval.action === 'material_request';
		saveRequestDraft(approval.id, {
			action: isMaterial ? 'material_request' : 'work_request',
			payload: approval.payload
		});

		const type = isMaterial ? 'material' : 'work';
		closeAgent();
		void goto(resolve(`/requests/new?type=${type}&approvalId=${encodeURIComponent(approval.id)}`));
	}

	/** Split a stored in-app href into its pathname and `?`/`#` suffix. */
	function splitHref(href: string): { pathname: string; suffix: string } {
		const suffixStart = href.search(/[?#]/);
		if (suffixStart === -1) return { pathname: href, suffix: '' };
		return { pathname: href.slice(0, suffixStart), suffix: href.slice(suffixStart) };
	}

	/** Navigate to an in-app href, keeping any query string and base path. */
	function openHref(href: string) {
		const { pathname, suffix } = splitHref(href);

		// Resolve the pathname so the app's base path is applied, then re-append
		// the query or hash verbatim. Passing the suffix through resolve() would
		// make bracketed query keys look like route parameters. The cast is
		// type-level only: resolve() needs a single pathname overload, while the
		// runtime value is the stored path.
		let target: string = resolve(pathname as '/');
		if (suffix) target += suffix;
		void goto(target);
	}

	function openDone() {
		if (!doneHref) return;
		openHref(doneHref);
	}

	function artifactToFile(name: string): File | null {
		const part = artifacts[name];
		const inline = part?.inlineData;
		if (!inline?.data) return null;
		const mimeType = inline.mimeType || 'application/octet-stream';
		let base64 = inline.data.replace(/-/g, '+').replace(/_/g, '/');
		while (base64.length % 4) base64 += '=';
		const binary = atob(base64);
		const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
		return new File([bytes], name, { type: mimeType });
	}

	function attachmentFiles(): File[] {
		const requested = approval.attachments ?? [];
		const available = Object.keys(artifacts);
		const used: string[] = [];
		const files: File[] = [];

		for (const name of requested) {
			// The agent may guess a filename (image.png / unknown) because the
			// session artifact list can be empty. Fall back to the uploaded
			// artifacts in order before giving up.
			const actual = artifacts[name]
				? name
				: available.find((candidate) => !used.includes(candidate));
			if (!actual) continue;
			const file = artifactToFile(actual);
			if (!file) continue;
			used.push(actual);
			files.push(file);
		}

		return files;
	}

	async function uploadWorkImages(files: File[]): Promise<string[]> {
		const paths: string[] = [];
		for (const file of files) {
			const form = new FormData();
			form.append('file', file);
			const uploaded = await apiClient.uploadFile(form);
			paths.push(uploaded.filePath);
		}
		return paths;
	}

	type WorkRequestPayload = Parameters<typeof apiClient.createWorkRequest>[0];
	type MaterialRequestPayload = Parameters<typeof apiClient.createMaterialRequest>[0];
	type ContractPayload = Parameters<typeof apiClient.createContract>[0];

	async function runApprovalAction(): Promise<{ href: string; label: string }> {
		const files = attachmentFiles();
		const expectedAttachments = approval.attachments?.length ?? 0;
		if (files.length < expectedAttachments) {
			throw new Error(
				'Some chat attachments are no longer available. Ask the agent to resend the draft.'
			);
		}

		if (approval.action === 'work_request') {
			const payload = {
				...approval.payload,
				approvalId: approval.id,
				images: await uploadWorkImages(files)
			} as unknown as WorkRequestPayload;
			const created = await apiClient.createWorkRequest(payload);
			return { href: `/requests/${created.id}?type=work`, label: 'Request created' };
		}

		if (approval.action === 'material_request') {
			const payload = {
				...approval.payload,
				approvalId: approval.id
			} as unknown as MaterialRequestPayload;
			const created = await apiClient.createMaterialRequest(payload);
			if (files.length > 0) {
				try {
					const form = new FormData();
					files.forEach((file) => form.append('files', file));
					await apiClient.uploadEntityAttachments('material-requests', created.id, form);
				} catch {
					error = 'Request created, but attachments failed. Open it to retry.';
				}
			}
			return { href: `/requests/${created.id}?type=material`, label: 'Request created' };
		}

		if (approval.action === 'contract') {
			const payload = {
				...approval.payload,
				approvalId: approval.id
			} as unknown as ContractPayload;
			const created = await apiClient.createContract(payload);
			return { href: `/contracts/${created.id}`, label: 'Contract drafted' };
		}

		if (approval.action === 'quote_accept') {
			const quoteId = String(approval.payload.quoteId ?? '');
			await apiClient.updateQuoteStatus(quoteId, 'accepted');
			const requestId = String(approval.payload.requestId ?? '');
			// A missing type accepted quotes for a work request before this
			// bridge existed; keep that default instead of sending no type.
			const requestType = approval.payload.requestType === 'material' ? 'material' : 'work';
			if (requestId) {
				return {
					href: `/requests/${requestId}?type=${requestType}&tab=quotes`,
					label: 'Quote accepted'
				};
			}
			return { href: '', label: 'Quote accepted' };
		}

		const chatId = String(approval.payload.chat_id ?? '');
		await apiClient.sendChatMessage(chatId, {
			content: String(approval.payload.content ?? ''),
			// The chat route uses messageId as the document ID, so a retry
			// overwrites the same message instead of posting a duplicate.
			messageId: approval.id
		});
		return { href: `/chat/${chatId}`, label: 'Message sent' };
	}

	async function confirm() {
		submitting = true;
		error = '';
		if (!claimToken) {
			claimToken = crypto.randomUUID();
		}
		let claimed = false;

		try {
			// The backend record is the source of truth. Only one browser or
			// device can claim the card, and a completed record is returned to
			// every later opener instead of running the action again.
			const claim = await apiClient.claimAgentApproval(approval.id, claimToken, approval.action);
			if (claim.status === 'completed') {
				markDone(claim.href ?? '', claim.label ?? 'Already confirmed', claimToken, false);
				return;
			}
			claimed = true;
			storeClaim(claimToken);

			const result = await runApprovalAction();
			const synced = await syncCompletion(claimToken, result.href, result.label);
			markDone(result.href, result.label, claimToken, !synced);
			if (!synced) {
				error =
					'The action completed, but its shared status could not be saved. Reload this card before retrying anywhere else.';
			}
		} catch (cause) {
			// A 4xx is a definitive rejection (nothing was created), so the
			// claim can be released for a clean retry. Network errors, 5xx and
			// timeouts may have committed; keep the claim so the idempotency
			// key can resolve the retry instead of creating a duplicate.
			const mayHaveCommitted =
				cause instanceof ApiError ? cause.status >= 500 : cause instanceof TypeError;
			if (claimed && !mayHaveCommitted) {
				try {
					await apiClient.releaseAgentApproval(approval.id, claimToken);
					clearStoredClaim();
				} catch {
					// A stale claim expires after two minutes.
				}
			}
			const message = cause instanceof Error ? cause.message : 'Could not complete this action.';
			error = mayHaveCommitted
				? `${message} The action may still have completed; reload this card before retrying.`
				: message;
		} finally {
			submitting = false;
		}
	}
</script>

<Card size="sm" class="border-hairline bg-surface shadow-level-1 w-full max-w-xl min-w-0">
	<CardHeader class="flex flex-col gap-1">
		<div class="flex w-full items-center justify-between gap-2">
			<p class="eyebrow-mono">Agent draft</p>
			{#if done}
				<Badge variant="success" class="shrink-0">Confirmed</Badge>
			{:else if discarded}
				<Badge variant="secondary" class="shrink-0">Discarded</Badge>
			{:else}
				<Badge variant="warning" class="shrink-0">Needs approval</Badge>
			{/if}
		</div>
		<CardTitle class="display-sm text-ink w-full break-words">{approval.title}</CardTitle>
	</CardHeader>

	<CardBody class="flex flex-col gap-3">
		{#if approval.summary.length > 0}
			<ul class="flex flex-col gap-1">
				{#each approval.summary as item, index (index)}
					<li class="flex gap-2">
						<span class="bg-ink-muted mt-[7px] size-1 shrink-0 rounded-full"></span>
						<span class="body-sm text-ink min-w-0 break-words">{item}</span>
					</li>
				{/each}
			</ul>
		{/if}

		{#if showPreview}
			<p class="body-sm text-muted-foreground line-clamp-3 break-words whitespace-pre-wrap">
				{preview}
			</p>
		{/if}

		{#if approval.attachments && approval.attachments.length > 0}
			<p class="caption text-muted-foreground">
				{approval.attachments.length} attachment{approval.attachments.length === 1 ? '' : 's'} from the
				chat will be attached.
			</p>
		{/if}

		<p class="data-value text-muted-foreground truncate">
			draft {approval.payload_hash.slice(0, 12)}
		</p>

		<Collapsible class="border-hairline rounded-md border">
			<CollapsibleTrigger class="px-2 py-1.5">
				<span class="body-sm-strong">Review full draft</span>
				<CollapsibleIndicator class="text-muted-foreground" />
			</CollapsibleTrigger>
			<CollapsibleContent>
				<div class="border-hairline flex flex-col gap-2 border-t px-2 py-2">
					{#if payloadEntries.length > 0}
						<dl class="flex flex-col gap-2">
							{#each payloadEntries as [key, value] (key)}
								<div class="min-w-0">
									<dt class="eyebrow-mono">{key}</dt>
									<dd class="body-sm text-ink break-words whitespace-pre-wrap">
										{formatPayloadValue(value)}
									</dd>
								</div>
							{/each}
						</dl>
					{:else}
						<p class="caption text-muted-foreground">No draft fields were provided.</p>
					{/if}

					{#if payloadWarnings.length > 0}
						<div class="min-w-0">
							<p class="eyebrow-mono text-warning-ink">Warnings</p>
							<ul class="mt-1 flex flex-col gap-1">
								{#each payloadWarnings as warning, index (index)}
									<li class="body-sm text-warning-ink break-words">{warning}</li>
								{/each}
							</ul>
						</div>
					{/if}
				</div>
			</CollapsibleContent>
		</Collapsible>

		<div aria-live="polite" class="flex flex-col gap-2">
			{#if error}
				<Alert status="error">
					<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
					<AlertContent>
						<AlertTitle class="body-sm-strong">Could not complete this action</AlertTitle>
						<AlertDescription class="caption">{error}</AlertDescription>
					</AlertContent>
				</Alert>
			{/if}

			{#if done}
				<Alert status="success">
					<AlertIndicator><CheckCircleIcon aria-hidden="true" /></AlertIndicator>
					<AlertContent>
						<AlertTitle class="body-sm-strong">{doneLabel}</AlertTitle>
						<AlertDescription class="caption">
							This draft has been confirmed and recorded.
						</AlertDescription>
					</AlertContent>
					{#if doneHref}
						<Button size="sm" variant="outline" class="btn-secondary" onclick={openDone}>
							Open
						</Button>
					{/if}
				</Alert>
			{:else if discarded}
				<p class="caption text-muted-foreground">Draft discarded</p>
			{/if}
		</div>

		{#if !done && !discarded}
			<div class="flex flex-wrap items-center gap-2">
				<Button onclick={confirm} disabled={submitting} loading={submitting} loadingText="Working…">
					{buttonLabel}
				</Button>
				{#if canEditDraft}
					<Button variant="outline" class="btn-secondary" onclick={editDraft} disabled={submitting}>
						Edit draft
					</Button>
				{/if}
				<Button variant="ghost" onclick={discard} disabled={submitting}>Discard</Button>
			</div>
			<p class="caption text-muted-foreground">
				Nothing is created until you confirm. The draft stays here until then.
			</p>
		{/if}
	</CardBody>
</Card>
