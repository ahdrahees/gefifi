<script lang="ts">
	import { onMount } from 'svelte';
	import { CheckIcon, SparkleIcon } from 'phosphor-svelte';

	type SceneId = 'request' | 'experts' | 'quotes' | 'messages' | 'contract';

	type Scene = {
		id: SceneId;
		label: string;
		duration: number;
		cta: string;
		earlier: string;
		user: string;
		agent: string;
		working: string;
		done: string;
	};

	const scenes: Scene[] = [
		{
			id: 'request',
			label: 'Request',
			duration: 4800,
			cta: 'Create request',
			earlier: 'New request · from your message',
			user: 'Leaking sink in HSR Layout. Budget ₹5,000. Can someone come this week?',
			agent: 'I’ve drafted a request. Check the details and confirm.',
			working: 'Drafting request…',
			done: 'Draft ready · 4 fields filled'
		},
		{
			id: 'experts',
			label: 'Experts',
			duration: 4800,
			cta: 'Send to 3 experts',
			earlier: 'Request created · Sink leak repair',
			user: 'Find a plumber nearby.',
			agent: '3 verified plumbers within 4 km. Send the request to all three?',
			working: 'Searching 42 verified plumbers…',
			done: '3 match your budget and timeline'
		},
		{
			id: 'quotes',
			label: 'Quotes',
			duration: 4800,
			cta: 'Ask a question',
			earlier: 'Request sent to 3 experts',
			user: 'Any quotes yet?',
			agent: '2 quotes in. Suresh is ₹400 lower and can start tomorrow.',
			working: 'Comparing price, timeline, warranty…',
			done: 'Best value: Suresh Plumbing · ₹4,800'
		},
		{
			id: 'messages',
			label: 'Messages',
			duration: 4800,
			cta: 'View thread',
			earlier: '2 quotes received · best value flagged',
			user: 'Does Suresh’s quote include a new mixer?',
			agent: 'I asked him. Yes — new mixer included, 1-year warranty.',
			working: 'Messaging Suresh…',
			done: 'Reply relayed to you · answered'
		},
		{
			id: 'contract',
			label: 'Contract',
			duration: 5600,
			cta: 'Review & sign',
			earlier: 'Scope and warranty confirmed with Suresh',
			user: 'Looks good. Prepare the contract.',
			agent: 'Contract drafted for ₹4,800. Review and sign when ready.',
			working: 'Preparing the contract…',
			done: 'Ready for signature · nothing final yet'
		}
	];

	let workspaceElement: HTMLElement | undefined;
	let sceneIndex = $state(0);
	let reducedMotion = $state(false);
	let inView = $state(false);
	let pageVisible = $state(true);
	let hovered = $state(false);
	let focused = $state(false);
	const paused = $derived(hovered || focused);

	const scene = $derived(scenes[sceneIndex] ?? scenes[0]);
	const words = $derived(scene.agent.split(/\s+/).filter(Boolean));

	/**
	 * Advance the loop only while the hero is on screen, the tab is visible,
	 * the visitor is not hovering/focusing, and reduced motion is off. The
	 * effect cleans up its timer on every dependency change and on destroy.
	 */
	$effect(() => {
		if (reducedMotion || !inView || !pageVisible || paused) return;

		const duration = scenes[sceneIndex]?.duration ?? 4800;
		const timer = setTimeout(() => {
			sceneIndex = (sceneIndex + 1) % scenes.length;
		}, duration);

		return () => clearTimeout(timer);
	});

	onMount(() => {
		const root = workspaceElement;
		const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

		const applyMotionPreference = (reduced: boolean) => {
			reducedMotion = reduced;
			if (reduced) sceneIndex = scenes.length - 1;
		};

		const onMotionChange = (event: MediaQueryListEvent) => applyMotionPreference(event.matches);
		applyMotionPreference(motionQuery.matches);
		motionQuery.addEventListener('change', onMotionChange);

		let observer: IntersectionObserver | undefined;

		if (root && typeof IntersectionObserver !== 'undefined') {
			observer = new IntersectionObserver(
				([entry]) => {
					inView = entry.isIntersecting;
				},
				{ threshold: 0.25 }
			);
			observer.observe(root);
		} else {
			inView = true;
		}

		const onVisibilityChange = () => {
			pageVisible = document.visibilityState !== 'hidden';
		};
		onVisibilityChange();
		document.addEventListener('visibilitychange', onVisibilityChange);

		return () => {
			motionQuery.removeEventListener('change', onMotionChange);
			observer?.disconnect();
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	});
</script>

<figure class="agent-workspace">
	<div class="workspace-wrap">
		<!--
			The group is intentionally focusable: focusing it pauses the preview for
			keyboard users. The label explains that behaviour.
		-->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			class="workspace"
			bind:this={workspaceElement}
			role="group"
			aria-label="Ask Gefifi workspace preview. Focus to pause the animation."
			tabindex="0"
			data-paused={paused}
			onmouseenter={() => (hovered = true)}
			onmouseleave={() => (hovered = false)}
			onfocusin={() => (focused = true)}
			onfocusout={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) focused = false;
			}}
		>
			<div class="chat-pane">
				<div class="chat-head">
					<span class="eyebrow">Ask Gefifi</span>
					<span class="chat-who">Ravi<span class="chat-role"> · Customer</span></span>
				</div>

				{#key scene.id}
					<div class="chat-body">
						<p class="chat-earlier">{scene.earlier}</p>
						<div class="chat-msg user">{scene.user}</div>
						<div class="chat-msg agent">
							{#each words as word, index (index)}<span style={`--i:${index}`}
									>{word}{index < words.length - 1 ? ' ' : ''}</span
								>{/each}
						</div>
						<div class="chat-activity">
							<span class="activity-working"
								><span class="spin" aria-hidden="true"></span>{scene.working}</span
							>
							<span class="activity-done">
								<span class="tick" aria-hidden="true"><CheckIcon size={8} weight="bold" /></span>
								{scene.done}
							</span>
						</div>
					</div>
				{/key}

				<div class="chat-composer">
					<span>Ask Gefifi…</span>
					<span class="composer-spark" aria-hidden="true"
						><SparkleIcon size={13} weight="fill" /></span
					>
				</div>
			</div>

			<div class="record-pane">
				<div class="ws-tabs" role="group" aria-label="Job stages">
					{#each scenes as item, index (item.id)}
						<span
							class="ws-tab"
							class:is-done={index < sceneIndex}
							class:is-active={index === sceneIndex}
							aria-current={index === sceneIndex ? 'step' : undefined}
						>
							<span class="tab-dot" aria-hidden="true"></span>{item.label}
						</span>
					{/each}
				</div>

				{#key scene.id}
					<div class="ws-body">
						{#if scene.id === 'request'}
							<div class="scene">
								<div class="scene-head">
									<span class="scene-eyebrow">Request draft</span>
									<span class="badge warning">Needs approval</span>
								</div>
								<p class="scene-title">Sink leak repair</p>
								<div class="field-grid">
									<div>
										<p class="field-label">Location</p>
										<p class="field-value">HSR Layout</p>
									</div>
									<div>
										<p class="field-label">Budget</p>
										<p class="field-value mono">₹5,000</p>
									</div>
									<div>
										<p class="field-label">Category</p>
										<p class="field-value">Plumbing</p>
									</div>
									<div>
										<p class="field-label">Photos</p>
										<p class="field-value mono">1 attached</p>
									</div>
								</div>
								<p class="scene-note">
									Drafted from your message. <strong>Nothing is created until you confirm.</strong>
								</p>
							</div>
						{:else if scene.id === 'experts'}
							<div class="scene">
								<div class="scene-head">
									<span class="scene-eyebrow">3 matches · within 4 km</span>
									<span class="badge success">Verified</span>
								</div>
								<div class="scene-rows">
									<div class="row is-best">
										<div class="avatar" aria-hidden="true">SP</div>
										<div class="row-main">
											<p class="row-title">Suresh Plumbing</p>
											<p class="row-meta">1.2 km · 4.9 ★ · 8 years</p>
										</div>
										<span class="row-check" aria-hidden="true"
											><CheckIcon size={9} weight="bold" /></span
										>
									</div>
									<div class="row">
										<div class="avatar" aria-hidden="true">KP</div>
										<div class="row-main">
											<p class="row-title">Kiran Projects</p>
											<p class="row-meta">2.4 km · 4.7 ★ · 6 years</p>
										</div>
										<span class="row-check" aria-hidden="true"
											><CheckIcon size={9} weight="bold" /></span
										>
									</div>
									<div class="row">
										<div class="avatar" aria-hidden="true">NS</div>
										<div class="row-main">
											<p class="row-title">Naveen Services</p>
											<p class="row-meta">3.8 km · 4.6 ★ · 5 years</p>
										</div>
										<span class="row-check" aria-hidden="true"
											><CheckIcon size={9} weight="bold" /></span
										>
									</div>
								</div>
								<p class="scene-note">
									42 verified plumbers searched. <strong>Send the request to 3 experts?</strong>
								</p>
							</div>
						{:else if scene.id === 'quotes'}
							<div class="scene">
								<div class="scene-head">
									<span class="scene-eyebrow">2 quotes received</span>
									<span class="badge success">Best value</span>
								</div>
								<div class="scene-rows">
									<div class="row is-best">
										<div class="row-main">
											<p class="row-title">Suresh Plumbing</p>
											<p class="row-meta">Tomorrow · 1-year warranty</p>
										</div>
										<p class="quote-price">₹4,800</p>
									</div>
									<div class="row">
										<div class="row-main">
											<p class="row-title">Kiran Projects</p>
											<p class="row-meta">2 days · 6-month warranty</p>
										</div>
										<p class="quote-price">₹5,200</p>
									</div>
								</div>
								<p class="scene-note">
									<strong>₹400 lower</strong> than the next quote and within your budget.
								</p>
							</div>
						{:else if scene.id === 'messages'}
							<div class="scene">
								<div class="scene-head">
									<span class="scene-eyebrow">Question to Suresh</span>
									<span class="badge success">Answered</span>
								</div>
								<div class="mini-thread">
									<div class="mini-msg out">Does your quote include a new mixer tap?</div>
									<div class="mini-msg in">Yes, included. 1-year warranty on the fitting.</div>
								</div>
								<div class="mini-relay">
									<span class="tick" aria-hidden="true"><CheckIcon size={8} weight="bold" /></span>
									Gefifi relayed the reply to you
								</div>
								<p class="scene-note">You never have to chase the expert yourself.</p>
							</div>
						{:else}
							<div class="scene">
								<div class="scene-head">
									<span class="scene-eyebrow">Contract draft</span>
									<span class="badge warning">Ready for signature</span>
								</div>
								<p class="scene-title">Sink leak repair</p>
								<div class="field-grid">
									<div>
										<p class="field-label">Amount</p>
										<p class="field-value mono">₹4,800</p>
									</div>
									<div>
										<p class="field-label">Start</p>
										<p class="field-value">Tomorrow</p>
									</div>
								</div>
								<ul class="contract-scope">
									<li>Replace mixer tap</li>
									<li>Fix under-sink leak</li>
									<li>Test and clean up</li>
								</ul>
								<p class="scene-note">
									Includes 1-year warranty. <strong>You sign before work starts.</strong>
								</p>
							</div>
						{/if}
					</div>
				{/key}

				<div class="ws-foot">
					<span class="foot-note">You approve every step.</span>
					{#key scene.id}
						<span class="ws-cta">{scene.cta}</span>
					{/key}
				</div>
			</div>
		</div>
	</div>
	<figcaption class="workspace-caption">Product preview · Illustrative job</figcaption>
</figure>

<style>
	.agent-workspace {
		width: 100%;
		max-width: 700px;
		margin: 0 auto;
		color: var(--color-ink);
		font-family: var(--font-sans);
	}

	.workspace-wrap {
		position: relative;
	}

	.workspace-wrap::before {
		content: '';
		position: absolute;
		inset: 9px -9px -9px 9px;
		z-index: 0;
		border: 1px solid var(--color-hairline);
		border-radius: 12px;
		background: var(--color-surface);
		opacity: 0.55;
	}

	.workspace {
		position: relative;
		z-index: 1;
		display: grid;
		grid-template-columns: 0.92fr 1.08fr;
		gap: 8px;
		height: 462px;
		border-radius: 12px;
		outline: none;
	}

	.workspace:focus-visible {
		outline: 2px solid var(--color-mint);
		outline-offset: 4px;
	}

	.chat-pane,
	.record-pane {
		display: flex;
		min-width: 0;
		flex-direction: column;
		overflow: hidden;
		border: 1px solid var(--color-hairline);
		border-radius: 10px;
		background: var(--color-surface);
		box-shadow: var(--shadow-level-3);
	}

	.chat-pane {
		padding: 9px;
	}

	.eyebrow,
	.scene-eyebrow {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 500;
		line-height: 14px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-ink-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chat-head {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 1px 1px 8px;
		border-bottom: 1px solid var(--color-hairline);
	}

	.chat-who {
		margin-left: auto;
		font-size: 10px;
		line-height: 14px;
		color: var(--color-ink-muted);
		white-space: nowrap;
	}

	.chat-body {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		gap: 6px;
		padding-top: 8px;
		overflow: hidden;
	}

	.chat-earlier {
		margin: 0 0 2px;
		padding: 3px 0;
		border-bottom: 1px dashed var(--color-hairline);
		font-family: var(--font-mono);
		font-size: 8.5px;
		line-height: 12px;
		letter-spacing: 0.03em;
		color: var(--color-ink-muted);
		text-align: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chat-msg {
		max-width: 94%;
		padding: 7px 9px;
		border-radius: 9px;
		font-size: 11.5px;
		line-height: 16px;
		animation: msgIn 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}

	.chat-msg.user {
		align-self: flex-end;
		border-bottom-right-radius: 3px;
		background: var(--color-action);
		color: var(--color-action-foreground);
		animation-delay: 150ms;
	}

	.chat-msg.agent {
		align-self: flex-start;
		border: 1px solid var(--color-hairline);
		border-bottom-left-radius: 3px;
		background: var(--color-surface-subtle);
		animation-delay: 2000ms;
	}

	.chat-msg.agent span {
		opacity: 0;
		animation: wordIn 120ms ease forwards;
		animation-delay: calc(2000ms + var(--i, 0) * 70ms);
	}

	.chat-msg.agent::after {
		content: '';
		display: inline-block;
		width: 2px;
		height: 11px;
		margin-left: 2px;
		vertical-align: -1px;
		background: var(--color-brand);
		animation:
			caretBlink 700ms steps(1) infinite,
			caretHide 1ms linear 2800ms forwards;
	}

	.chat-activity {
		display: grid;
		margin-top: auto;
		padding: 6px 7px;
		border: 1px solid var(--color-hairline);
		border-radius: 6px;
		background: var(--color-surface-subtle);
		font-family: var(--font-mono);
		font-size: 8.5px;
		line-height: 12px;
		letter-spacing: 0.02em;
		color: var(--color-ink-muted);
		animation: fadeUp 260ms ease both;
		animation-delay: 1300ms;
	}

	.chat-activity > span {
		grid-area: 1 / 1;
		display: flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.activity-working {
		animation: workingOut 1.8s ease both;
		animation-delay: 1400ms;
	}

	.activity-done {
		opacity: 0;
		color: var(--color-brand);
		animation: fadeIn 260ms ease both;
		animation-delay: 3300ms;
	}

	.spin {
		width: 9px;
		height: 9px;
		flex: none;
		border: 1.2px solid var(--color-hairline-strong);
		border-top-color: var(--color-brand);
		border-radius: 999px;
		animation: spin 900ms linear infinite;
	}

	.tick {
		display: grid;
		flex: none;
		place-items: center;
		width: 11px;
		height: 11px;
		border-radius: 999px;
		background: var(--color-brand-tint);
		color: var(--color-brand);
	}

	.chat-composer {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		padding: 7px 9px;
		border: 1px solid var(--color-hairline);
		border-radius: 7px;
		color: var(--color-ink-muted);
		font-size: 10.5px;
		line-height: 15px;
	}

	.composer-spark {
		display: flex;
		margin-left: auto;
		color: var(--color-brand);
	}

	.ws-tabs {
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 6px 7px 0;
		border-bottom: 1px solid var(--color-hairline);
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: none;
	}

	.ws-tabs::-webkit-scrollbar {
		display: none;
	}

	.ws-tab {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: 29px;
		padding: 0 6px;
		color: var(--color-ink-muted);
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 500;
		letter-spacing: 0.03em;
		text-transform: uppercase;
		white-space: nowrap;
	}

	.ws-tab[aria-current='step'] {
		color: var(--color-ink);
	}

	.ws-tab[aria-current='step']::after {
		content: '';
		position: absolute;
		right: 4px;
		bottom: -1px;
		left: 4px;
		height: 1.5px;
		background: var(--color-ink);
	}

	.tab-dot {
		width: 4px;
		height: 4px;
		flex: none;
		border-radius: 999px;
		background: var(--color-hairline-strong);
	}

	.ws-tab.is-done .tab-dot {
		background: var(--color-brand);
	}

	.ws-tab.is-active .tab-dot {
		background: var(--color-ink);
	}

	.ws-body {
		min-height: 0;
		flex: 1;
		padding: 10px 12px;
		overflow: hidden;
	}

	.scene {
		display: flex;
		height: 100%;
		min-height: 0;
		flex-direction: column;
		animation: sceneIn 280ms ease both;
	}

	.scene-head {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.badge {
		display: inline-flex;
		align-items: center;
		height: 18px;
		margin-left: auto;
		padding: 0 7px;
		border: 1px solid var(--color-hairline);
		border-radius: 999px;
		background: var(--color-surface-subtle);
		color: var(--color-ink-muted);
		font-family: var(--font-mono);
		font-size: 8px;
		font-weight: 500;
		letter-spacing: 0.02em;
		white-space: nowrap;
	}

	.badge.warning {
		border-color: var(--color-warning-border);
		background: var(--color-warning-soft);
		color: var(--color-warning-ink);
	}

	.badge.success {
		border-color: var(--color-success-border);
		background: var(--color-success-soft);
		color: var(--color-success-ink);
	}

	.scene-title {
		margin: 7px 0 0;
		font-size: 18px;
		font-weight: 600;
		line-height: 24px;
		letter-spacing: -0.45px;
	}

	.field-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 9px 14px;
		margin-top: 12px;
	}

	.field-label {
		font-family: var(--font-mono);
		font-size: 8px;
		line-height: 12px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-ink-muted);
	}

	.field-value {
		margin: 1px 0 0;
		font-size: 12px;
		line-height: 16px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.scene-note {
		margin: auto 0 0;
		padding-top: 8px;
		border-top: 1px solid var(--color-hairline);
		font-size: 9.5px;
		line-height: 14px;
		color: var(--color-ink-muted);
	}

	.scene-note strong {
		color: var(--color-ink);
		font-weight: 500;
	}

	.scene-rows {
		margin-top: 8px;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 8px;
		border: 1px solid var(--color-hairline);
		border-radius: 7px;
		animation: rowIn 280ms ease both;
	}

	.row + .row {
		margin-top: 5px;
	}

	.row.is-best {
		border-color: color-mix(in oklab, var(--color-brand) 42%, var(--color-hairline));
		background: var(--color-brand-tint);
	}

	.avatar {
		display: grid;
		flex: none;
		place-items: center;
		width: 27px;
		height: 27px;
		border: 1px solid var(--color-hairline);
		border-radius: 6px;
		background: var(--color-surface);
		color: var(--color-brand);
		font-family: var(--font-mono);
		font-size: 8px;
		font-weight: 500;
	}

	.row-main {
		min-width: 0;
		flex: 1;
	}

	.row-title {
		margin: 0;
		font-size: 11.5px;
		font-weight: 500;
		line-height: 15px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.row-meta {
		margin: 1px 0 0;
		font-size: 9px;
		line-height: 13px;
		color: var(--color-ink-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.row-check {
		display: grid;
		flex: none;
		place-items: center;
		width: 14px;
		height: 14px;
		border: 1px solid var(--color-brand);
		border-radius: 4px;
		background: var(--color-brand);
		color: var(--color-surface);
	}

	.quote-price {
		margin: 0 0 0 auto;
		font-family: var(--font-mono);
		font-size: 12.5px;
		font-weight: 600;
		letter-spacing: -0.2px;
		white-space: nowrap;
	}

	.mini-thread {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: 12px;
	}

	.mini-msg {
		max-width: 92%;
		padding: 7px 9px;
		border-radius: 8px;
		font-size: 11px;
		line-height: 15px;
	}

	.mini-msg.out {
		align-self: flex-end;
		border-bottom-right-radius: 3px;
		background: var(--color-action);
		color: var(--color-action-foreground);
	}

	.mini-msg.in {
		align-self: flex-start;
		border: 1px solid var(--color-hairline);
		border-bottom-left-radius: 3px;
		background: var(--color-surface-subtle);
	}

	.mini-relay {
		display: flex;
		align-items: center;
		gap: 5px;
		margin-top: 8px;
		font-family: var(--font-mono);
		font-size: 8.5px;
		line-height: 12px;
		color: var(--color-brand);
	}

	.contract-scope {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 9px 0 0;
		padding: 0;
		list-style: none;
	}

	.contract-scope li {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 10.5px;
		line-height: 15px;
		color: var(--color-ink-muted);
	}

	.contract-scope li::before {
		content: '';
		width: 4px;
		height: 4px;
		flex: none;
		border-radius: 999px;
		background: var(--color-brand);
	}

	.ws-foot {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 10px;
		border-top: 1px solid var(--color-hairline);
	}

	.foot-note {
		min-width: 0;
		flex: 1;
		font-size: 9px;
		line-height: 13px;
		color: var(--color-ink-muted);
	}

	.ws-cta {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 27px;
		padding: 0 9px;
		border-radius: 6px;
		background: var(--color-action);
		color: var(--color-action-foreground);
		font-size: 10px;
		font-weight: 500;
		white-space: nowrap;
		animation: ctaPulse 1.4s ease-in-out infinite;
		animation-delay: 3800ms;
	}

	.workspace-caption {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		margin-top: 20px;
		color: var(--color-ink-muted);
		font-size: 10.5px;
		line-height: 15px;
	}

	.workspace-caption::before {
		content: '';
		width: 5px;
		height: 5px;
		flex: none;
		border: 1px solid var(--color-hairline-strong);
		border-radius: 999px;
		background: var(--color-surface);
	}

	@media (width >= 1024px) and (width < 1280px) {
		/* The hero's lg grid gives the preview ~490px. Share the tab row evenly so
		   all five stages stay visible instead of scrolling out of the card. */
		.ws-tabs {
			gap: 0;
		}

		.ws-tab {
			min-width: 0;
			flex: 1 1 0;
			justify-content: center;
			padding: 0;
			font-size: 8px;
		}

		.chat-activity {
			font-size: 8px;
		}
	}

	@media (max-width: 767px) {
		.agent-workspace {
			max-width: 480px;
		}

		.workspace-wrap::before {
			inset: 7px -7px -7px 7px;
		}

		.workspace {
			grid-template-columns: minmax(0, 1fr);
			gap: 7px;
			height: auto;
		}

		.chat-pane {
			padding: 8px 9px;
		}

		.eyebrow {
			font-size: 8.5px;
			line-height: 12px;
		}

		.chat-head {
			padding-bottom: 6px;
		}

		.chat-who {
			font-size: 9px;
			line-height: 12px;
		}

		.chat-role {
			display: none;
		}

		.chat-body {
			gap: 4px;
			padding-top: 6px;
		}

		.chat-earlier,
		.chat-composer {
			display: none;
		}

		.chat-msg {
			max-width: 96%;
			padding: 5px 7px;
			border-radius: 7px;
			font-size: 9.5px;
			line-height: 13px;
			/* B · single card is a static summary; skip the desktop chat beats. */
			animation: none;
		}

		.chat-msg.agent span {
			opacity: 1;
			animation: none;
		}

		.chat-msg.agent::after {
			display: none;
		}

		.chat-activity {
			display: flex;
			align-items: center;
			gap: 4px;
			margin-top: 5px;
			padding: 0;
			border: 0;
			border-radius: 0;
			background: none;
			color: var(--color-brand);
			font-size: 7px;
			line-height: 10px;
			animation: none;
		}

		.chat-activity .activity-working {
			display: none;
		}

		.activity-done {
			opacity: 1;
			animation: none;
		}

		.tick {
			width: 10px;
			height: 10px;
		}

		.ws-tabs {
			padding: 5px 7px 0;
		}

		.ws-tab {
			gap: 3px;
			height: 26px;
			padding: 0 5px;
			font-size: 8px;
		}

		.ws-body {
			height: 268px;
			flex: none;
			padding: 9px 10px;
		}

		.scene-eyebrow {
			font-size: 8px;
			line-height: 12px;
		}

		.badge {
			height: 17px;
			padding: 0 6px;
			font-size: 7.5px;
		}

		.scene-title {
			margin-top: 5px;
			font-size: 16px;
			line-height: 21px;
			letter-spacing: -0.4px;
		}

		.field-grid {
			gap: 6px 10px;
			margin-top: 7px;
		}

		.field-label {
			font-size: 7px;
			line-height: 10px;
		}

		.field-value {
			font-size: 10.5px;
			line-height: 14px;
		}

		.scene-note {
			margin-top: 8px;
			padding-top: 7px;
			font-size: 8.5px;
			line-height: 12px;
		}

		.scene-rows {
			margin-top: 6px;
		}

		.row {
			gap: 7px;
			padding: 5px 6px;
		}

		.row + .row {
			margin-top: 4px;
		}

		.avatar {
			width: 24px;
			height: 24px;
			font-size: 7.5px;
		}

		.row-title {
			font-size: 10.5px;
			line-height: 14px;
		}

		.row-meta {
			font-size: 8.5px;
			line-height: 12px;
		}

		.row-check {
			width: 13px;
			height: 13px;
		}

		.quote-price {
			font-size: 11.5px;
		}

		.mini-thread {
			gap: 5px;
			margin-top: 8px;
		}

		.mini-msg {
			max-width: 94%;
			padding: 6px 8px;
			border-radius: 7px;
			font-size: 10px;
			line-height: 14px;
		}

		.mini-relay {
			gap: 4px;
			margin-top: 6px;
			font-size: 7.5px;
			line-height: 11px;
		}

		.contract-scope {
			gap: 3px;
			margin-top: 7px;
		}

		.contract-scope li {
			gap: 5px;
			font-size: 9.5px;
			line-height: 13px;
		}

		.ws-foot {
			gap: 7px;
			padding: 6px 9px;
		}

		.foot-note {
			font-size: 8px;
			line-height: 11px;
		}

		.ws-cta {
			height: 25px;
			padding: 0 8px;
			font-size: 9px;
		}
	}

	@media (max-width: 359px) {
		.ws-tab {
			font-size: 7.5px;
			padding: 0 4px;
		}
	}

	@keyframes msgIn {
		from {
			opacity: 0;
			transform: translateY(5px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes sceneIn {
		from {
			opacity: 0;
			transform: translateY(3px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes rowIn {
		from {
			opacity: 0;
			transform: translateY(3px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes fadeUp {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes fadeIn {
		to {
			opacity: 1;
		}
	}

	@keyframes wordIn {
		to {
			opacity: 1;
		}
	}

	@keyframes caretBlink {
		0%,
		49% {
			opacity: 1;
		}
		50%,
		100% {
			opacity: 0;
		}
	}

	@keyframes caretHide {
		to {
			opacity: 0;
		}
	}

	@keyframes workingOut {
		0% {
			opacity: 0;
		}
		12%,
		72% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes ctaPulse {
		0%,
		100% {
			box-shadow: 0 0 0 0 color-mix(in oklab, var(--color-mint) 20%, transparent);
		}
		50% {
			box-shadow: 0 0 0 5px transparent;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.chat-msg,
		.chat-msg.agent span,
		.chat-msg.agent::after,
		.chat-activity,
		.activity-working,
		.activity-done,
		.spin,
		.scene,
		.row,
		.ws-cta {
			animation: none;
		}

		.chat-msg.agent span,
		.activity-done {
			opacity: 1;
		}

		.chat-msg.agent::after,
		.chat-activity .activity-working,
		.spin {
			display: none;
		}
	}

	.workspace[data-paused='true'] :where(*),
	.workspace[data-paused='true'] :where(*)::before,
	.workspace[data-paused='true'] :where(*)::after {
		animation-play-state: paused !important;
	}
</style>
