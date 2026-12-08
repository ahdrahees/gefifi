<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		Accordion,
		AccordionItem,
		AccordionItemContent,
		AccordionItemIndicator,
		AccordionItemTrigger
	} from '@moduix/svelte-tailwind/accordion';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		ArrowRightIcon,
		BuildingsIcon,
		CheckCircleIcon,
		ChatCircleTextIcon,
		FileTextIcon,
		ListIcon,
		PaperclipIcon,
		QuotesIcon,
		ShieldCheckIcon,
		SparkleIcon,
		TruckIcon,
		UserCircleIcon,
		WrenchIcon,
		XIcon
	} from 'phosphor-svelte';
	import Logo from '$lib/shell/Logo.svelte';

	let mobileMenuOpen = $state(false);

	function closeMobileMenu() {
		mobileMenuOpen = false;
	}

	const steps = [
		{
			number: '01',
			title: 'Describe the work',
			body: 'Type it, dictate it, or attach site photos. Gefifi asks only for the details that are missing.'
		},
		{
			number: '02',
			title: 'Compare real quotes',
			body: 'Invite experts or suppliers, collect priced quotes, and compare scope, validity, and terms in one place.'
		},
		{
			number: '03',
			title: 'Sign with a paper trail',
			body: 'Turn the accepted quote into a contract, review the terms, and keep every signature and message together.'
		}
	];

	const roles = [
		{
			role: 'Customer',
			icon: UserCircleIcon,
			body: 'Post a request in a sentence, compare quotes, and keep the contract and conversation in one thread.',
			points: [
				'One request for work or materials',
				'Quotes side by side',
				'Contract and chat together'
			],
			cta: 'Start as a customer'
		},
		{
			role: 'Expert',
			icon: WrenchIcon,
			body: 'Find work that matches your trade, quote with a clear scope, and manage the job from one workspace.',
			points: [
				'Work that fits your trade',
				'Quotes with scope and validity',
				'Contracts and site chat'
			],
			cta: 'Join as an expert'
		},
		{
			role: 'Supplier',
			icon: TruckIcon,
			body: 'Find material requests, quote with delivery terms, and keep orders and conversations moving.',
			points: ['Material requests near you', 'Delivery and payment terms', 'Quotes and order chat'],
			cta: 'Join as a supplier'
		}
	];

	const features = [
		{
			icon: ChatCircleTextIcon,
			title: 'Requests',
			body: 'Work and material requests with the scope, photos, location, and budget in one record.'
		},
		{
			icon: QuotesIcon,
			title: 'Quotes',
			body: 'Compare price, validity, and terms without chasing spreadsheets or forwarded messages.'
		},
		{
			icon: FileTextIcon,
			title: 'Contracts',
			body: 'Draft from the accepted quote, request a revision, and keep both signatures on the record.'
		},
		{
			icon: ChatCircleTextIcon,
			title: 'Chat',
			body: 'Talk to the other side with the request, quote, or contract attached to the conversation.'
		},
		{
			icon: PaperclipIcon,
			title: 'Files',
			body: 'Site photos, drawings, and documents stay with the job instead of scattered across phones.'
		},
		{
			icon: SparkleIcon,
			title: 'Ask Gefifi',
			body: 'A workspace assistant that drafts, compares, and explains — and asks before anything is sent.'
		}
	];

	const useCases = [
		{
			icon: BuildingsIcon,
			label: 'Home renovation',
			title: 'A scope that survives the site visit',
			body: 'Describe the rooms, attach photos, and keep the budget and timeline in the request. Experts quote against the same scope.'
		},
		{
			icon: WrenchIcon,
			label: 'Urgent repair',
			title: 'From leak to quote in one thread',
			body: 'Dictate the problem on site. Gefifi drafts the plumbing request, invites the right pros, and keeps the chat attached.'
		},
		{
			icon: TruckIcon,
			label: 'Material sourcing',
			title: 'Compare supply, not just price',
			body: 'Cement, steel, tiles, or finishes. Material requests carry items, delivery location, and quote terms together.'
		},
		{
			icon: FileTextIcon,
			label: 'Contract revision',
			title: 'A clean handoff to signing',
			body: 'Turn the accepted quote into a contract, request a revision, and keep both signatures and the discussion in one record.'
		}
	];

	const faqs = [
		{
			question: 'Do I have to fill in a long form?',
			answer:
				'No. Describe the job to Gefifi and it drafts the request, asking only for the details it still needs. A manual form is available if you prefer to enter everything yourself.'
		},
		{
			question: 'How does the agent decide what to do?',
			answer:
				'It reads the records you are allowed to see through the existing REST tools. It can draft, compare, and explain, but every create, accept, or send ends in a human approval card.'
		},
		{
			question: 'Can I use Gefifi for materials only?',
			answer:
				'Yes. Material requests have their own items, delivery location, and quote flow. You can use material sourcing without creating a work request or contract.'
		},
		{
			question: 'Who can see my request?',
			answer:
				'Only the people and providers involved in that request, plus the workspace roles the backend permits. The agent does not bypass those permissions.'
		},
		{
			question: 'What happens after I accept a quote?',
			answer:
				'The other quotes for that request are rejected, the request is marked contracted, and you can create the contract from the accepted quote.'
		},
		{
			question: 'Where do the files and messages live?',
			answer:
				'With the request, quote, or contract they belong to. Site photos, drawings, and chat stay in the same workspace record instead of being forwarded around.'
		}
	];

	/**
	 * Reveal on scroll without a library. The action runs on mount, adds the
	 * visible class once, and disconnects. Reduced-motion users see content
	 * immediately; the no-script fallback is handled in the component CSS.
	 */
	function reveal(node: HTMLElement, delay = 0) {
		const reducedMotion =
			typeof window !== 'undefined' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		if (reducedMotion || typeof IntersectionObserver === 'undefined') {
			node.classList.add('is-visible');
			return;
		}

		node.classList.add('reveal');
		node.style.setProperty('--reveal-delay', `${delay}ms`);

		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return;
				node.classList.add('is-visible');
				observer.disconnect();
			},
			{ threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
		);

		observer.observe(node);

		return {
			destroy() {
				observer.disconnect();
			}
		};
	}
</script>

<svelte:head>
	<title>Gefifi — Describe the job. Keep the decision.</title>
	<meta
		name="description"
		content="Gefifi turns a sentence into a structured construction request, collects quotes, and prepares the contract. You approve every step."
	/>
	<meta name="robots" content="index,follow,max-image-preview:large" />
	<meta name="author" content="Gefifi" />
	<meta
		name="keywords"
		content="construction marketplace India, construction management, work requests, material requests, construction quotes, construction contracts, AI construction agent"
	/>
	<link rel="canonical" href="https://gefifi.at0.app/" />
	<meta name="theme-color" content="#F6F7F6" />

	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Gefifi" />
	<meta property="og:locale" content="en_IN" />
	<meta property="og:url" content="https://gefifi.at0.app/" />
	<meta property="og:title" content="Gefifi — Describe the job. Keep the decision." />
	<meta
		property="og:description"
		content="Gefifi turns a sentence into a structured construction request, collects quotes, and prepares the contract. You approve every step."
	/>
	<meta property="og:image" content="https://gefifi.at0.app/og/gefifi-og.png" />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="Gefifi — construction work, without the paperwork." />

	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Gefifi — Describe the job. Keep the decision." />
	<meta
		name="twitter:description"
		content="Gefifi turns a sentence into a structured construction request, collects quotes, and prepares the contract. You approve every step."
	/>
	<meta name="twitter:image" content="https://gefifi.at0.app/og/gefifi-og.png" />

	<!-- Keep this JSON-LD in sync with the `faqs` array above. -->
	<script type="application/ld+json">
		{
			"@context": "https://schema.org",
			"@graph": [
				{
					"@type": "Organization",
					"name": "Gefifi",
					"url": "https://gefifi.at0.app/",
					"logo": "https://gefifi.at0.app/icons/icon-512x512.png"
				},
				{
					"@type": "WebSite",
					"name": "Gefifi",
					"url": "https://gefifi.at0.app/",
					"inLanguage": "en-IN"
				},
				{
					"@type": "SoftwareApplication",
					"name": "Gefifi",
					"applicationCategory": "BusinessApplication",
					"operatingSystem": "Web",
					"description": "An AI-native construction workspace for requests, quotes, contracts, and project chat.",
					"url": "https://gefifi.at0.app/"
				},
				{
					"@type": "FAQPage",
					"mainEntity": [
						{
							"@type": "Question",
							"name": "Do I have to fill in a long form?",
							"acceptedAnswer": {
								"@type": "Answer",
								"text": "No. Describe the job to Gefifi and it drafts the request, asking only for the details it still needs. A manual form is available if you prefer to enter everything yourself."
							}
						},
						{
							"@type": "Question",
							"name": "How does the agent decide what to do?",
							"acceptedAnswer": {
								"@type": "Answer",
								"text": "It reads the records you are allowed to see through the existing REST tools. It can draft, compare, and explain, but every create, accept, or send ends in a human approval card."
							}
						},
						{
							"@type": "Question",
							"name": "Can I use Gefifi for materials only?",
							"acceptedAnswer": {
								"@type": "Answer",
								"text": "Yes. Material requests have their own items, delivery location, and quote flow. You can use material sourcing without creating a work request or contract."
							}
						},
						{
							"@type": "Question",
							"name": "Who can see my request?",
							"acceptedAnswer": {
								"@type": "Answer",
								"text": "Only the people and providers involved in that request, plus the workspace roles the backend permits. The agent does not bypass those permissions."
							}
						},
						{
							"@type": "Question",
							"name": "What happens after I accept a quote?",
							"acceptedAnswer": {
								"@type": "Answer",
								"text": "The other quotes for that request are rejected, the request is marked contracted, and you can create the contract from the accepted quote."
							}
						},
						{
							"@type": "Question",
							"name": "Where do the files and messages live?",
							"acceptedAnswer": {
								"@type": "Answer",
								"text": "With the request, quote, or contract they belong to. Site photos, drawings, and chat stay in the same workspace record instead of being forwarded around."
							}
						}
					]
				}
			]
		}
	</script>
</svelte:head>

<div class="bg-canvas text-ink min-h-dvh">
	<header class="border-hairline bg-surface sticky top-0 z-40 border-b">
		<div class="marketing-container flex h-16 items-center gap-4">
			<a
				href={resolve('/')}
				class="focus-visible:outline-mint flex min-w-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
				aria-label="Gefifi home"
			>
				<Logo size={28} wordmark />
			</a>

			<nav class="ml-6 hidden items-center gap-6 md:flex" aria-label="Marketing">
				<a class="body-sm text-ink-muted hover:text-ink" href="#how-it-works">How it works</a>
				<a class="body-sm text-ink-muted hover:text-ink" href="#agent">Ask Gefifi</a>
				<a class="body-sm text-ink-muted hover:text-ink" href="#for-teams">For teams</a>
			</nav>

			<div class="ml-auto hidden items-center gap-2 md:flex">
				<Button variant="ghost" size="xs">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/auth/login')}>Log in</a>
					{/snippet}
				</Button>
				<Button size="xs">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/auth/login')}>Get started</a>
					{/snippet}
				</Button>
			</div>

			<Button
				variant="ghost"
				size="icon-sm"
				class="ml-auto md:hidden"
				aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
				aria-expanded={mobileMenuOpen}
				aria-controls="marketing-mobile-menu"
				onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
			>
				{#if mobileMenuOpen}
					<XIcon aria-hidden="true" />
				{:else}
					<ListIcon aria-hidden="true" />
				{/if}
			</Button>
		</div>

		{#if mobileMenuOpen}
			<div id="marketing-mobile-menu" class="border-hairline bg-surface border-t md:hidden">
				<div class="marketing-container flex flex-col gap-1 py-3">
					<a
						class="body-sm text-ink rounded-md px-2 py-2"
						href="#how-it-works"
						onclick={closeMobileMenu}
					>
						How it works
					</a>
					<a class="body-sm text-ink rounded-md px-2 py-2" href="#agent" onclick={closeMobileMenu}>
						Ask Gefifi
					</a>
					<a
						class="body-sm text-ink rounded-md px-2 py-2"
						href="#for-teams"
						onclick={closeMobileMenu}
					>
						For teams
					</a>
					<div class="border-hairline mt-2 flex items-center gap-2 border-t pt-3">
						<Button variant="outline" size="sm" class="flex-1">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/auth/login')}>Log in</a>
							{/snippet}
						</Button>
						<Button size="sm" class="flex-1">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/auth/login')}>Get started</a>
							{/snippet}
						</Button>
					</div>
				</div>
			</div>
		{/if}
	</header>

	<main>
		<section class="marketing-hero-grid border-hairline relative overflow-hidden border-b">
			<div class="marketing-container relative py-20 sm:py-28 lg:py-32">
				<div class="grid gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center">
					<div class="hero-enter">
						<p class="eyebrow-mono inline-flex items-center gap-2">
							<SparkleIcon size={14} weight="fill" aria-hidden="true" />
							AI-native construction workspace
						</p>
						<h1 class="display-xl text-ink mt-4 max-w-[13ch]">
							Construction work, without the paperwork.
						</h1>
						<p class="body-lg text-ink-muted mt-5 max-w-xl">
							Describe the job to Gefifi. The agent drafts the request, collects quotes, and
							prepares the contract. You approve every step before anything is sent.
						</p>

						<div class="mt-8 flex flex-wrap items-center gap-3">
							<Button size="lg" class="marketing-pill">
								{#snippet asChild(props)}
									<a {...props()} href={resolve('/auth/login')}>
										Start a request
										<ArrowRightIcon aria-hidden="true" />
									</a>
								{/snippet}
							</Button>
							<Button size="lg" variant="outline" class="marketing-pill">
								{#snippet asChild(props)}
									<a {...props()} href="#how-it-works">See how it works</a>
								{/snippet}
							</Button>
						</div>

						<p class="caption text-ink-muted mt-4">
							For customers, experts, and suppliers. Built for Indian construction teams.
						</p>
					</div>

					<div class="hero-enter hero-enter-delay relative">
						<div
							class="marketing-card border-hairline bg-surface shadow-level-3 relative p-4 sm:p-5"
						>
							<div class="border-hairline flex items-start gap-3 border-b pb-3">
								<div
									class="border-hairline text-brand grid size-8 shrink-0 place-items-center rounded-md border"
									aria-hidden="true"
								>
									<SparkleIcon size={16} weight="fill" />
								</div>
								<div class="min-w-0 flex-1">
									<p class="eyebrow-mono">Ask Gefifi</p>
									<p class="body-sm-strong mt-1">Draft a waterproofing request</p>
								</div>
								<Badge variant="warning" size="sm" class="shrink-0">Needs approval</Badge>
							</div>

							<div class="border-hairline bg-surface-subtle mt-3 rounded-md border p-3">
								<p class="eyebrow-mono">Agent draft</p>
								<p class="display-sm mt-1">Bathroom waterproofing</p>
								<dl class="mt-3 grid grid-cols-2 gap-3">
									<div class="min-w-0">
										<dt class="eyebrow-mono">Location</dt>
										<dd class="body-sm text-ink truncate">Whitefield, Bengaluru</dd>
									</div>
									<div class="min-w-0">
										<dt class="eyebrow-mono">Budget</dt>
										<dd class="data-value text-ink">₹45,000</dd>
									</div>
									<div class="min-w-0">
										<dt class="eyebrow-mono">Scope</dt>
										<dd class="body-sm text-ink truncate">2 bathrooms</dd>
									</div>
									<div class="min-w-0">
										<dt class="eyebrow-mono">Photos</dt>
										<dd class="data-value text-ink">2 attached</dd>
									</div>
								</dl>
								<p class="caption text-ink-muted mt-3">Nothing is created until you confirm.</p>
							</div>

							<div
								class="border-hairline text-ink-muted mt-3 flex items-center gap-2 rounded-md border px-3 py-2"
							>
								<span class="body-sm">Ask Gefifi…</span>
								<SparkleIcon class="text-brand ml-auto" size={16} aria-hidden="true" />
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>

		<section class="marketing-band">
			<div
				class="marketing-container grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center"
			>
				<div use:reveal>
					<p class="eyebrow-mono">The gap</p>
					<h2 class="display-lg text-ink mt-3 max-w-[15ch]">
						The job runs on messages. The record doesn't.
					</h2>
					<p class="body-md text-ink-muted mt-4 max-w-xl">
						A request lives in WhatsApp. The scope is in a PDF. The quote is a screenshot. The
						decision is in someone's memory. Gefifi gives the job one record that survives the
						handoffs.
					</p>
				</div>

				<div use:reveal={100} class="marketing-card border-hairline bg-surface border p-1">
					<div class="grid gap-1 sm:grid-cols-2">
						<div class="rounded-md p-4">
							<p class="eyebrow-mono text-ink-muted">The old way</p>
							<ul class="mt-3 flex flex-col gap-3">
								{#each ['Scope scattered across chats', 'Quotes in screenshots', 'Contract in a forwarded PDF', 'Decisions in someone’s memory'] as item (item)}
									<li class="flex gap-2">
										<XIcon class="text-ink-muted mt-0.5 shrink-0" size={15} aria-hidden="true" />
										<span class="body-sm text-ink-muted">{item}</span>
									</li>
								{/each}
							</ul>
						</div>
						<div class="bg-canvas rounded-md p-4">
							<p class="eyebrow-mono text-brand">With Gefifi</p>
							<ul class="mt-3 flex flex-col gap-3">
								{#each ['One structured request', 'Quotes side by side', 'Contract and signatures on record', 'Agent drafts, human approves'] as item (item)}
									<li class="flex gap-2">
										<CheckCircleIcon
											class="text-brand mt-0.5 shrink-0"
											size={15}
											aria-hidden="true"
										/>
										<span class="body-sm text-ink">{item}</span>
									</li>
								{/each}
							</ul>
						</div>
					</div>
				</div>
			</div>
		</section>

		<section id="how-it-works" class="marketing-band bg-surface border-hairline border-y">
			<div class="marketing-container">
				<div class="max-w-2xl" use:reveal>
					<p class="eyebrow-mono">How it works</p>
					<h2 class="display-lg text-ink mt-3">From a sentence to a signed contract.</h2>
					<p class="body-md text-ink-muted mt-4">
						One thread carries the work from the first message to the final signature. No
						spreadsheets, forwarded PDFs, or lost site photos.
					</p>
				</div>

				<div class="mt-10 grid gap-6 md:grid-cols-3">
					{#each steps as step, index (step.number)}
						<article
							class="marketing-card border-hairline bg-canvas border p-6"
							use:reveal={index * 70}
						>
							<p class="eyebrow-mono text-brand">{step.number}</p>
							<h3 class="display-sm text-ink mt-3">{step.title}</h3>
							<p class="body-sm text-ink-muted mt-2">{step.body}</p>
						</article>
					{/each}
				</div>
			</div>
		</section>

		<section class="marketing-band">
			<div class="marketing-container">
				<div class="max-w-2xl" use:reveal>
					<p class="eyebrow-mono">Use cases</p>
					<h2 class="display-lg text-ink mt-3">Built for the work you actually do.</h2>
					<p class="body-md text-ink-muted mt-4">
						A bathroom leak, a full renovation, a cement order, a contract revision. The shape of
						the record changes; the thread stays the same.
					</p>
				</div>

				<div class="mt-10 grid gap-5 md:grid-cols-2">
					{#each useCases as useCase, index (useCase.label)}
						<article
							class="marketing-card border-hairline bg-surface border p-5"
							use:reveal={index * 70}
						>
							<div class="flex items-center gap-3">
								<div
									class="border-hairline text-ink grid size-8 place-items-center rounded-md border"
								>
									<useCase.icon size={16} aria-hidden="true" />
								</div>
								<p class="eyebrow-mono text-brand">{useCase.label}</p>
							</div>
							<h3 class="body-sm-strong text-ink mt-4">{useCase.title}</h3>
							<p class="body-sm text-ink-muted mt-2">{useCase.body}</p>
						</article>
					{/each}
				</div>
			</div>
		</section>

		<section id="agent" class="marketing-band marketing-band-dark">
			<div
				class="marketing-container grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center"
			>
				<div use:reveal>
					<p class="eyebrow-mono text-white/60">Ask Gefifi</p>
					<h2 class="display-lg mt-3 max-w-[14ch] text-white">
						The agent does the drafting. You keep the decision.
					</h2>
					<p class="body-md mt-4 max-w-xl text-white/70">
						Gefifi knows the request, quote, or contract you are looking at. It can draft, compare,
						and explain — but it never sends, accepts, or signs without you.
					</p>
					<ul class="mt-6 flex flex-col gap-3">
						<li class="flex gap-2">
							<CheckCircleIcon
								class="mt-0.5 shrink-0 text-[#14C392]"
								size={18}
								aria-hidden="true"
							/>
							<span class="body-sm text-white/80">Drafts grounded in your workspace records.</span>
						</li>
						<li class="flex gap-2">
							<CheckCircleIcon
								class="mt-0.5 shrink-0 text-[#14C392]"
								size={18}
								aria-hidden="true"
							/>
							<span class="body-sm text-white/80"
								>Tool activity you can inspect, not a black box.</span
							>
						</li>
						<li class="flex gap-2">
							<CheckCircleIcon
								class="mt-0.5 shrink-0 text-[#14C392]"
								size={18}
								aria-hidden="true"
							/>
							<span class="body-sm text-white/80">Every write ends in a human approval card.</span>
						</li>
					</ul>
					<div class="mt-7">
						<Button size="lg" class="marketing-pill marketing-pill-inverted">
							{#snippet asChild(props)}
								<a {...props()} href={resolve('/auth/login')}>Start with a sentence</a>
							{/snippet}
						</Button>
					</div>
				</div>

				<div
					class="marketing-card border border-[#242E2B] bg-[#141A18] p-4 sm:p-5"
					use:reveal={120}
				>
					<div class="flex items-center gap-2 border-b border-[#242E2B] pb-3">
						<div
							class="grid size-8 place-items-center rounded-md border border-[#242E2B] text-[#14C392]"
						>
							<SparkleIcon size={16} weight="fill" aria-hidden="true" />
						</div>
						<div>
							<p class="eyebrow-mono text-white/50">Ask Gefifi</p>
							<p class="body-sm-strong text-white">Workspace assistant</p>
						</div>
						<Badge variant="outline" size="sm" class="ml-auto border-white/20 text-white/70">
							Context: Request
						</Badge>
					</div>

					<div class="mt-4 flex justify-end">
						<div class="max-w-[85%] rounded-lg rounded-tr-sm bg-[#F2F5F4] px-3 py-2 text-[#0D1110]">
							<p class="body-sm">
								Draft a plumbing request for HSR Layout. Leak under the sink, budget ₹5,000.
							</p>
						</div>
					</div>

					<div class="mt-3 flex justify-start">
						<div
							class="max-w-[90%] rounded-lg rounded-tl-sm border border-[#242E2B] bg-[#0D1110] px-3 py-2"
						>
							<p class="body-sm text-white/85">
								I have a draft ready. Confirm the scope and I’ll post it to your workspace.
							</p>
						</div>
					</div>

					<div class="mt-3 rounded-lg border border-[#2C3A35] bg-[#111715] p-3">
						<div class="flex flex-wrap items-center gap-2">
							<Badge variant="warning" size="sm">Needs approval</Badge>
							<span class="caption text-white/50">Agent draft</span>
						</div>
						<p class="display-sm mt-2 text-white">Create work request</p>
						<dl class="mt-3 grid grid-cols-2 gap-3">
							<div class="min-w-0">
								<dt class="eyebrow-mono text-white/45">Title</dt>
								<dd class="body-sm text-white/85">Sink leak repair</dd>
							</div>
							<div class="min-w-0">
								<dt class="eyebrow-mono text-white/45">Location</dt>
								<dd class="body-sm text-white/85">HSR Layout</dd>
							</div>
							<div class="min-w-0">
								<dt class="eyebrow-mono text-white/45">Budget</dt>
								<dd class="data-value text-white/85">₹5,000</dd>
							</div>
							<div class="min-w-0">
								<dt class="eyebrow-mono text-white/45">Category</dt>
								<dd class="body-sm text-white/85">Plumbing</dd>
							</div>
						</dl>
						<p class="caption mt-3 text-white/45">Nothing is created until you confirm.</p>
					</div>
				</div>
			</div>
		</section>

		<section id="for-teams" class="marketing-band">
			<div class="marketing-container">
				<div class="max-w-2xl" use:reveal>
					<p class="eyebrow-mono">For teams</p>
					<h2 class="display-lg text-ink mt-3">Built for every side of the job.</h2>
					<p class="body-md text-ink-muted mt-4">
						Customers, experts, and suppliers work from the same record instead of rebuilding the
						story in every message.
					</p>
				</div>

				<div class="mt-10 grid gap-6 md:grid-cols-3">
					{#each roles as role, index (role.role)}
						<article
							class="marketing-card border-hairline bg-surface flex flex-col border p-6"
							use:reveal={index * 70}
						>
							<div
								class="border-hairline text-ink grid size-9 place-items-center rounded-md border"
							>
								<role.icon size={18} aria-hidden="true" />
							</div>
							<h3 class="display-sm text-ink mt-4">{role.role}</h3>
							<p class="body-sm text-ink-muted mt-2">{role.body}</p>
							<ul class="mt-4 flex flex-col gap-2">
								{#each role.points as point (point)}
									<li class="flex gap-2">
										<CheckCircleIcon
											class="text-brand mt-0.5 shrink-0"
											size={15}
											aria-hidden="true"
										/>
										<span class="body-sm text-ink-muted">{point}</span>
									</li>
								{/each}
							</ul>
							<a
								class="body-sm-strong text-brand focus-visible:outline-mint mt-5 inline-flex items-center gap-1.5 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
								href={resolve('/auth/login')}
							>
								{role.cta}
								<ArrowRightIcon size={14} aria-hidden="true" />
							</a>
						</article>
					{/each}
				</div>
			</div>
		</section>

		<section class="marketing-band bg-surface border-hairline border-y">
			<div class="marketing-container">
				<div class="max-w-2xl" use:reveal>
					<p class="eyebrow-mono">One workspace</p>
					<h2 class="display-lg text-ink mt-3">One thread from request to contract.</h2>
					<p class="body-md text-ink-muted mt-4">
						The request, quotes, contract, files, and conversation stay connected. The agent works
						from the same records you do.
					</p>
				</div>

				<div class="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
					{#each features as feature, index (feature.title)}
						<article
							class="marketing-card border-hairline bg-canvas border p-5"
							use:reveal={index * 60}
						>
							<div
								class="border-hairline text-ink grid size-8 place-items-center rounded-md border"
							>
								<feature.icon size={16} aria-hidden="true" />
							</div>
							<h3 class="body-sm-strong text-ink mt-3">{feature.title}</h3>
							<p class="body-sm text-ink-muted mt-1">{feature.body}</p>
						</article>
					{/each}
				</div>
			</div>
		</section>

		<section class="marketing-band">
			<div
				class="marketing-container grid gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start"
			>
				<div use:reveal>
					<p class="eyebrow-mono">Human approval</p>
					<h2 class="display-lg text-ink mt-3 max-w-[14ch]">
						Nothing leaves your workspace without a human.
					</h2>
					<p class="body-md text-ink-muted mt-4 max-w-xl">
						The agent is a drafting surface, not an autonomous actor. Every create, accept, and send
						is a decision you make.
					</p>
				</div>

				<ul
					class="border-hairline bg-surface divide-hairline divide-y overflow-hidden rounded-lg border"
					use:reveal={100}
				>
					<li class="flex gap-3 p-4">
						<ShieldCheckIcon class="text-brand mt-0.5 shrink-0" size={19} aria-hidden="true" />
						<div>
							<p class="body-sm-strong text-ink">Agent drafts, you confirm</p>
							<p class="body-sm text-ink-muted mt-1">
								Approval cards show the exact payload before the existing Express route is called.
							</p>
						</div>
					</li>
					<li class="flex gap-3 p-4">
						<UserCircleIcon class="text-brand mt-0.5 shrink-0" size={19} aria-hidden="true" />
						<div>
							<p class="body-sm-strong text-ink">Role-aware by design</p>
							<p class="body-sm text-ink-muted mt-1">
								Customers, experts, and suppliers see their side of the job, not each other’s
								controls.
							</p>
						</div>
					</li>
					<li class="flex gap-3 p-4">
						<FileTextIcon class="text-brand mt-0.5 shrink-0" size={19} aria-hidden="true" />
						<div>
							<p class="body-sm-strong text-ink">Records stay connected</p>
							<p class="body-sm text-ink-muted mt-1">
								Request → quote → contract → chat. The next person does not have to ask for the
								history.
							</p>
						</div>
					</li>
				</ul>
			</div>
		</section>

		<section id="faq" class="marketing-band bg-surface border-hairline border-y">
			<div
				class="marketing-container grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start"
			>
				<div use:reveal>
					<p class="eyebrow-mono">FAQ</p>
					<h2 class="display-lg text-ink mt-3 max-w-[12ch]">Questions, answered.</h2>
					<p class="body-md text-ink-muted mt-4 max-w-md">
						The short version: the agent drafts, you approve, and the request, quote, contract, and
						chat stay connected.
					</p>
					<a
						class="body-sm-strong text-brand focus-visible:outline-mint mt-5 inline-flex items-center gap-1.5 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
						href={resolve('/auth/login')}
					>
						Start a request
						<ArrowRightIcon size={14} aria-hidden="true" />
					</a>
				</div>

				<Accordion
					collapsible
					class="border-hairline bg-canvas marketing-card overflow-hidden border"
				>
					{#each faqs as faq, index (faq.question)}
						<AccordionItem value={String(index)}>
							<AccordionItemTrigger class="body-sm-strong text-ink px-4 py-3">
								{faq.question}
								<AccordionItemIndicator class="text-ink-muted" />
							</AccordionItemTrigger>
							<AccordionItemContent>
								<p class="body-sm text-ink-muted px-4 pb-4">{faq.answer}</p>
							</AccordionItemContent>
						</AccordionItem>
					{/each}
				</Accordion>
			</div>
		</section>

		<section class="marketing-band marketing-band-dark">
			<div class="marketing-container flex flex-col items-center text-center" use:reveal>
				<p class="eyebrow-mono text-white/60">Start here</p>
				<h2 class="display-lg mt-3 max-w-[16ch] text-white">Start with a sentence.</h2>
				<p class="body-md mt-4 max-w-xl text-white/70">
					Tell Gefifi what needs doing. It will draft the request, quotes, and contract — and ask
					before anything leaves your workspace.
				</p>
				<div class="mt-7 flex flex-wrap items-center justify-center gap-3">
					<Button size="lg" class="marketing-pill marketing-pill-inverted">
						{#snippet asChild(props)}
							<a {...props()} href={resolve('/auth/login')}>Get started</a>
						{/snippet}
					</Button>
					<Button
						size="lg"
						variant="outline"
						class="marketing-pill border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white"
					>
						{#snippet asChild(props)}
							<a {...props()} href={resolve('/auth/login')}>Log in</a>
						{/snippet}
					</Button>
				</div>
			</div>
		</section>
	</main>

	<footer class="marketing-band-dark border-t border-white/10 py-12 sm:py-16">
		<div class="marketing-container">
			<div class="grid gap-10 md:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,0.6fr))]">
				<div>
					<a
						href={resolve('/')}
						class="focus-visible:outline-mint inline-flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
						aria-label="Gefifi home"
					>
						<img src="/logo-dark.svg" alt="" width="28" height="28" class="size-7" />
						<span class="text-[15px] font-semibold tracking-[-0.02em] text-white">Gefifi</span>
					</a>
					<p class="body-sm mt-3 max-w-xs text-white/55">
						The AI-native construction workspace. Describe the job; keep the decision.
					</p>
				</div>

				<div>
					<p class="eyebrow-mono text-white/45">Product</p>
					<ul class="mt-3 flex flex-col gap-2">
						<li>
							<a class="body-sm text-white/70 hover:text-white" href="#how-it-works">How it works</a
							>
						</li>
						<li><a class="body-sm text-white/70 hover:text-white" href="#agent">Ask Gefifi</a></li>
						<li>
							<a class="body-sm text-white/70 hover:text-white" href="#for-teams">For teams</a>
						</li>
					</ul>
				</div>

				<div>
					<p class="eyebrow-mono text-white/45">Account</p>
					<ul class="mt-3 flex flex-col gap-2">
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/auth/login')}
								>Log in</a
							>
						</li>
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/auth/login')}
								>Get started</a
							>
						</li>
					</ul>
				</div>

				<div>
					<p class="eyebrow-mono text-white/45">Legal</p>
					<ul class="mt-3 flex flex-col gap-2">
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/privacy')}
								>Privacy</a
							>
						</li>
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/terms')}>Terms</a>
						</li>
					</ul>
				</div>
			</div>

			<div
				class="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5"
			>
				<p class="caption text-white/40">© 2026 Gefifi. Built for construction teams in India.</p>
				<p class="caption text-white/40">Human approval at every step.</p>
			</div>
		</div>
	</footer>
</div>

<style>
	/* CSS-only hero entrance: the prerendered HTML is visible even before
	   hydration, and the animation still runs when JavaScript is disabled. */
	.hero-enter {
		animation: hero-enter 700ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}

	.hero-enter-delay {
		animation-delay: 120ms;
	}

	@keyframes hero-enter {
		from {
			opacity: 0;
			transform: translateY(14px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	/* Scroll reveal added by the `reveal` action. */
	.reveal {
		opacity: 0;
		transform: translateY(16px);
		transition:
			opacity 650ms cubic-bezier(0.16, 1, 0.3, 1),
			transform 650ms cubic-bezier(0.16, 1, 0.3, 1);
		transition-delay: var(--reveal-delay, 0ms);
	}

	.reveal.is-visible {
		opacity: 1;
		transform: none;
	}

	.marketing-card {
		transition:
			transform 220ms cubic-bezier(0.16, 1, 0.3, 1),
			border-color 220ms ease;
	}

	.marketing-card:hover {
		transform: translateY(-2px);
		border-color: var(--color-hairline-strong);
	}

	.marketing-hero-grid .marketing-card:hover {
		transform: none;
	}

	@media (hover: none) {
		.marketing-card:hover {
			transform: none;
			border-color: var(--color-hairline);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.hero-enter,
		.reveal {
			animation: none;
			opacity: 1;
			transform: none;
			transition: none;
		}

		.marketing-card,
		.marketing-card:hover {
			transition: none;
			transform: none;
		}
	}

	@media (scripting: none) {
		.reveal {
			opacity: 1;
			transform: none;
		}
	}
</style>
