<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Pathname } from '$app/types';
	import {
		Accordion,
		AccordionItem,
		AccordionItemContent,
		AccordionItemIndicator,
		AccordionItemTrigger
	} from '@moduix/svelte-tailwind/accordion';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { Card, CardBody } from '@moduix/svelte-tailwind/card';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import {
		InputGroup,
		InputGroupAddon,
		InputGroupInput,
		InputGroupText
	} from '@moduix/svelte-tailwind/input-group';
	import {
		ArrowRightIcon,
		ChatsCircleIcon,
		ClipboardTextIcon,
		CompassIcon,
		FileTextIcon,
		MagnifyingGlassIcon,
		QuotesIcon,
		ShieldCheckIcon,
		SparkleIcon,
		UserCircleIcon,
		UsersThreeIcon
	} from 'phosphor-svelte';
	import { authState } from '$lib/states/auth.svelte';

	type Role = 'customer' | 'expert' | 'supplier';
	type IconComponent = typeof ClipboardTextIcon;

	// The help tables store a union of app pathnames. resolve() is generic over
	// a single pathname, so the call sites narrow the value for the type checker;
	// the runtime value is still the path stored in link.href.
	type HelpLink = { label: string; href: Pathname };

	type Guide = {
		id: string;
		title: string;
		summary: string;
		steps: string[];
		icon: IconComponent;
		links?: HelpLink[];
	};

	type Faq = { question: string; answer: string };

	type QuickLink = {
		label: string;
		description: string;
		href: Pathname;
		icon: IconComponent;
	};

	const ROLE_LABELS: Record<Role, string> = {
		customer: 'Customer',
		expert: 'Expert',
		supplier: 'Supplier'
	};

	const ROLE_DESCRIPTIONS: Record<Role, string> = {
		customer: 'Post requests, compare quotes, and keep the contract and conversation with the job.',
		expert: 'Find work, quote with a clear scope, and keep contracts and chats in one place.',
		supplier:
			'Find material requests, quote with delivery terms, and keep contracts and chats in one place.'
	};

	const CHAT_GUIDE: Guide = {
		id: 'chat',
		title: 'Keep the conversation with the job',
		summary: 'Chats hold messages, photos, files, and quote or contract references.',
		icon: ChatsCircleIcon,
		steps: [
			'Open Chats to see your conversations.',
			'Send text, attach photos or documents, or record a voice note.',
			'Messages tied to a request, quote, or contract stay in that conversation.',
			'Use the chat to ask a question before you accept a quote or sign a contract.'
		],
		links: [{ label: 'Open chats', href: '/chat' }]
	};

	const AGENT_GUIDE: Guide = {
		id: 'agent',
		title: 'Use Ask Gefifi',
		summary: 'The agent drafts; you confirm every write.',
		icon: SparkleIcon,
		steps: [
			'Open Ask Gefifi and describe the job, quote, or contract you are working on.',
			'The agent reads only the records your account is allowed to see.',
			'If it proposes a change, it shows an approval card with the details.',
			'Nothing is created, accepted, or sent until you confirm.'
		],
		links: [{ label: 'Open Ask Gefifi', href: '/agent' }]
	};

	const GUIDES: Record<Role, Guide[]> = {
		customer: [
			{
				id: 'post-request',
				title: 'Post a work or material request',
				summary: 'Start from Requests, or ask Gefifi to draft it.',
				icon: ClipboardTextIcon,
				steps: [
					'Open Requests and choose New request. Pick Work request for trades or Material request for supplies.',
					'Add the title, category, description, location, and either a budget or the material items you need.',
					'Attach site photos or documents if they help explain the job.',
					'Create the request. Quotes and the contract will collect on that request.'
				],
				links: [
					{ label: 'New request', href: '/requests/new' },
					{ label: 'My requests', href: '/requests' }
				]
			},
			{
				id: 'compare-quotes',
				title: 'Compare quotes and accept one',
				summary: 'Quotes arrive on the request they answer.',
				icon: QuotesIcon,
				steps: [
					'Open the request and go to the Quotes tab.',
					'Compare the amount, validity, terms, and attached files before deciding.',
					'Accepting a quote marks the request contracted and rejects the other quotes for that request.',
					'Create the contract from the accepted quote when you are ready.'
				],
				links: [
					{ label: 'Open requests', href: '/requests' },
					{ label: 'Contracts', href: '/contracts' }
				]
			},
			{
				id: 'contracts',
				title: 'Review and sign a contract',
				summary: 'A contract records the scope, amount, dates, and signatures.',
				icon: FileTextIcon,
				steps: [
					'Open Contracts, or create one from an accepted quote.',
					'Review the work details, amount, payment terms, start and completion dates, warranty, and cancellation terms.',
					'Both parties sign. The status shows what is still waiting.',
					'Use the contract discussion to ask for a revision before signing.'
				],
				links: [{ label: 'Open contracts', href: '/contracts' }]
			},
			{
				id: 'find-message',
				title: 'Find and message a professional',
				summary: 'Use the directory when you want to start a conversation directly.',
				icon: UsersThreeIcon,
				steps: [
					'Open Find professionals and search by name, company, trade, category, or location.',
					'Filter by Expert or Supplier, then choose Message on a card.',
					'Write a note or leave it blank for a short introduction. The chat appears in Chats.',
					'The directory shows profile details only. Ratings and verification badges are not part of this version.'
				],
				links: [
					{ label: 'Find professionals', href: '/find-professionals' },
					{ label: 'Open chats', href: '/chat' }
				]
			},
			CHAT_GUIDE,
			AGENT_GUIDE
		],
		expert: [
			{
				id: 'profile',
				title: 'Set up your expert profile',
				summary: 'Your expertise, experience, and location are what customers see.',
				icon: UserCircleIcon,
				steps: [
					'Open Profile and add your full name, main expertise, experience, and location.',
					'Your verified phone number stays read-only. Add an optional email if you want another contact.',
					'The directory and the requests you join use the details you enter here.'
				],
				links: [{ label: 'Edit profile', href: '/profile' }]
			},
			{
				id: 'find-work',
				title: 'Find and express interest in work',
				summary: 'Opportunities lists open work requests from customers.',
				icon: CompassIcon,
				steps: [
					'Open Opportunities and choose open work requests.',
					'Use the location, category, and status filters to narrow the list.',
					'Open a request to read the scope, then express interest or start a chat.',
					'Expressing interest connects you to the customer and the request conversation.'
				],
				links: [
					{ label: 'Browse opportunities', href: '/opportunities' },
					{ label: 'Open chats', href: '/chat' }
				]
			},
			{
				id: 'quote',
				title: 'Submit a quote',
				summary: 'Put the price, validity, and scope in one record.',
				icon: QuotesIcon,
				steps: [
					'Open the request and submit a quote with an amount, validity, terms, and any files.',
					'Keep the scope specific so the customer can compare quotes.',
					'You can revise a quote while it is still actionable.'
				],
				links: [{ label: 'Browse opportunities', href: '/opportunities' }]
			},
			{
				id: 'contracts',
				title: 'Review and sign contracts',
				summary: 'Contracts name both parties and keep the signatures together.',
				icon: FileTextIcon,
				steps: [
					'Open Contracts to see agreements that name you.',
					'Review the scope, amount, dates, payment terms, and attachments.',
					'Sign when the terms are correct; the status shows both signatures.'
				],
				links: [{ label: 'Open contracts', href: '/contracts' }]
			},
			CHAT_GUIDE,
			AGENT_GUIDE
		],
		supplier: [
			{
				id: 'profile',
				title: 'Set up your supplier profile',
				summary: 'Your company, category, and location help customers find you.',
				icon: UserCircleIcon,
				steps: [
					'Open Profile and add your company name, material category, experience, and location.',
					'Your verified phone number stays read-only. Add an optional email if you want another contact.',
					'The directory and the material requests you quote use the details you enter here.'
				],
				links: [{ label: 'Edit profile', href: '/profile' }]
			},
			{
				id: 'find-materials',
				title: 'Find material requests',
				summary: 'Opportunities lists material requests with items and delivery details.',
				icon: CompassIcon,
				steps: [
					'Open Opportunities and choose material requests.',
					'Check the material items, delivery location, delivery date, and any linked work request.',
					'Open a request to read the full scope, then express interest or start a chat.',
					'Expressing interest connects you to the customer and the request conversation.'
				],
				links: [
					{ label: 'Browse opportunities', href: '/opportunities' },
					{ label: 'Open chats', href: '/chat' }
				]
			},
			{
				id: 'quote',
				title: 'Quote with delivery terms',
				summary: 'Price the materials and state how and when they will arrive.',
				icon: QuotesIcon,
				steps: [
					'Open the material request and submit a quote with an amount, validity, terms, and any files.',
					'Include delivery, payment, and any quality or substitution terms in the quote.',
					'You can revise a quote while it is still actionable.'
				],
				links: [{ label: 'Browse opportunities', href: '/opportunities' }]
			},
			{
				id: 'contracts',
				title: 'Review and sign contracts',
				summary: 'Material contracts keep the supply terms and signatures together.',
				icon: FileTextIcon,
				steps: [
					'Open Contracts to see agreements that name you.',
					'Review the material details, amount, dates, payment terms, and attachments.',
					'Sign when the terms are correct; the status shows both signatures.'
				],
				links: [{ label: 'Open contracts', href: '/contracts' }]
			},
			CHAT_GUIDE,
			AGENT_GUIDE
		]
	};

	const COMMON_FAQS: Faq[] = [
		{
			question: 'Who can see my request?',
			answer:
				'Request details are visible to the customer who created the request and to professionals who are invited or have expressed interest. Chats and contracts are limited to their participants.'
		},
		{
			question: 'Can I change my phone number?',
			answer:
				'Your phone number is the verified number used to sign in, so the profile form keeps it read-only. You can update your name, company, category, location, and optional email.'
		},
		{
			question: 'Are ratings or verified badges available?',
			answer:
				'Not in this version. The professional directory shows the profile details each provider entered; it does not show ratings, reviews, or verification badges.'
		},
		{
			question: 'Does Ask Gefifi send anything without me?',
			answer:
				'No. The agent can read the records you are allowed to see and prepare drafts, but every create, accept, or send waits for you to confirm an approval card.'
		},
		{
			question: 'Where do files and messages live?',
			answer:
				'Attachments and messages stay with the request, quote, contract, or chat they belong to. Do not upload confidential documents to the demo environment.'
		}
	];

	const FAQS: Record<Role, Faq[]> = {
		customer: [
			{
				question: 'What happens when I accept a quote?',
				answer:
					'The quote is accepted, the other quotes for that request are rejected, and the request is marked contracted. You can then create the contract from the accepted quote.'
			},
			...COMMON_FAQS
		],
		expert: [
			{
				question: 'What happens after a customer accepts my quote?',
				answer:
					'The request is marked contracted and the customer can create the contract from the accepted quote. Open Contracts to review and sign it when it appears.'
			},
			...COMMON_FAQS
		],
		supplier: [
			{
				question: 'What happens after a customer accepts my quote?',
				answer:
					'The request is marked contracted and the customer can create the material contract from the accepted quote. Open Contracts to review and sign it when it appears.'
			},
			...COMMON_FAQS
		]
	};

	const QUICK_LINKS: Record<Role, QuickLink[]> = {
		customer: [
			{
				label: 'New request',
				description: 'Describe work or materials',
				href: '/requests/new',
				icon: ClipboardTextIcon
			},
			{
				label: 'Find professionals',
				description: 'Browse experts and suppliers',
				href: '/find-professionals',
				icon: UsersThreeIcon
			},
			{
				label: 'Contracts',
				description: 'Review and sign',
				href: '/contracts',
				icon: FileTextIcon
			},
			{
				label: 'Chats',
				description: 'Talk to the other side',
				href: '/chat',
				icon: ChatsCircleIcon
			}
		],
		expert: [
			{
				label: 'Opportunities',
				description: 'Find open work requests',
				href: '/opportunities',
				icon: CompassIcon
			},
			{
				label: 'Contracts',
				description: 'Review and sign',
				href: '/contracts',
				icon: FileTextIcon
			},
			{
				label: 'Chats',
				description: 'Talk to customers',
				href: '/chat',
				icon: ChatsCircleIcon
			},
			{
				label: 'Profile',
				description: 'Update expertise and location',
				href: '/profile',
				icon: UserCircleIcon
			}
		],
		supplier: [
			{
				label: 'Opportunities',
				description: 'Find material requests',
				href: '/opportunities',
				icon: CompassIcon
			},
			{
				label: 'Contracts',
				description: 'Review and sign',
				href: '/contracts',
				icon: FileTextIcon
			},
			{
				label: 'Chats',
				description: 'Talk to customers',
				href: '/chat',
				icon: ChatsCircleIcon
			},
			{
				label: 'Profile',
				description: 'Update company and category',
				href: '/profile',
				icon: UserCircleIcon
			}
		]
	};

	const role = $derived.by((): Role => {
		const value = authState.user?.userType;
		return value === 'expert' || value === 'supplier' ? value : 'customer';
	});

	let searchTerm = $state('');
	const query = $derived(searchTerm.trim().toLowerCase());
	const terms = $derived(query ? query.split(/\s+/).filter(Boolean) : []);

	function matches(text: string): boolean {
		if (terms.length === 0) return true;
		const haystack = text.toLowerCase();
		return terms.every((term) => haystack.includes(term));
	}

	const guides = $derived(
		GUIDES[role].filter((guide) => matches([guide.title, guide.summary, ...guide.steps].join(' ')))
	);

	const faqs = $derived(FAQS[role].filter((faq) => matches(`${faq.question} ${faq.answer}`)));

	const quickLinks = $derived(QUICK_LINKS[role]);
	const hasResults = $derived(guides.length > 0 || faqs.length > 0);
</script>

<svelte:head>
	<title>Help · Gefifi</title>
</svelte:head>

<div class="mx-auto w-full max-w-5xl space-y-8">
	<header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
		<div class="min-w-0">
			<p class="eyebrow-mono">Help</p>
			<div class="mt-1 flex flex-wrap items-center gap-2">
				<h1 class="display-md text-ink">Help centre.</h1>
				<Badge variant="outline" size="sm">{ROLE_LABELS[role]} guide</Badge>
			</div>
			<p class="body-sm text-muted-foreground mt-1 max-w-2xl">{ROLE_DESCRIPTIONS[role]}</p>
		</div>
	</header>

	<div class="max-w-md">
		<InputGroup size="sm">
			<InputGroupAddon align="inline">
				<InputGroupText>
					<MagnifyingGlassIcon aria-hidden="true" />
				</InputGroupText>
			</InputGroupAddon>
			<InputGroupInput
				bind:value={searchTerm}
				placeholder="Search guides and answers"
				aria-label="Search help"
				autocomplete="off"
			/>
		</InputGroup>
	</div>

	<section aria-labelledby="quick-links-title">
		<h2 id="quick-links-title" class="eyebrow-mono">Go straight there</h2>
		<ul class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			{#each quickLinks as link (link.href)}
				<li>
					<a
						href={resolve(link.href as '/requests')}
						class="border-hairline bg-surface hover:bg-surface-subtle focus-visible:outline-mint group flex items-start gap-3 rounded-lg border p-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
					>
						<span
							class="border-hairline text-ink grid size-8 shrink-0 place-items-center rounded-md border"
						>
							<link.icon size={16} aria-hidden="true" />
						</span>
						<span class="min-w-0 flex-1">
							<span class="body-sm-strong text-ink block">{link.label}</span>
							<span class="caption text-muted-foreground mt-0.5 block">{link.description}</span>
						</span>
						<ArrowRightIcon
							class="text-muted-foreground mt-1 shrink-0 transition-transform group-hover:translate-x-0.5"
							size={14}
							aria-hidden="true"
						/>
					</a>
				</li>
			{/each}
		</ul>
	</section>

	{#if !hasResults}
		<Empty class="border-hairline-strong bg-surface rounded-lg border-dashed px-6 py-10">
			<EmptyIcon class="text-muted-foreground bg-transparent p-0">
				<MagnifyingGlassIcon size={24} aria-hidden="true" />
			</EmptyIcon>
			<EmptyContent>
				<EmptyTitle class="display-sm">No help topics match “{searchTerm.trim()}”</EmptyTitle>
				<EmptyDescription class="body-sm">
					Try a shorter search, or clear it to browse the {ROLE_LABELS[role].toLowerCase()} guides.
				</EmptyDescription>
			</EmptyContent>
			<EmptyActions>
				<Button size="sm" variant="outline" class="btn-secondary" onclick={() => (searchTerm = '')}>
					Clear search
				</Button>
			</EmptyActions>
		</Empty>
	{:else}
		{#if guides.length > 0}
			<section aria-labelledby="guides-title">
				<div class="flex items-baseline justify-between gap-3">
					<h2 id="guides-title" class="display-sm text-ink">Guides</h2>
					<p class="caption text-muted-foreground" aria-live="polite">
						{guides.length}
						{guides.length === 1 ? 'guide' : 'guides'}
					</p>
				</div>

				<Accordion
					collapsible
					class="border-hairline bg-surface mt-3 overflow-hidden rounded-lg border"
				>
					{#each guides as guide (guide.id)}
						<AccordionItem value={guide.id}>
							<AccordionItemTrigger
								class="body-sm-strong text-ink flex w-full items-center gap-2 px-4 py-3 text-start"
							>
								<guide.icon class="text-muted-foreground shrink-0" size={16} aria-hidden="true" />
								<span class="min-w-0 flex-1">{guide.title}</span>
								<AccordionItemIndicator class="text-ink-muted" />
							</AccordionItemTrigger>
							<AccordionItemContent>
								<div class="border-hairline border-t px-4 py-4">
									<p class="body-sm text-muted-foreground">{guide.summary}</p>
									<ol class="mt-3 grid gap-2">
										{#each guide.steps as step, index (step)}
											<li class="flex gap-2">
												<span class="data-value text-brand shrink-0">{index + 1}.</span>
												<span class="body-sm text-ink">{step}</span>
											</li>
										{/each}
									</ol>
									{#if guide.links?.length}
										<div class="mt-4 flex flex-wrap gap-2">
											{#each guide.links as link (link.href)}
												<Button variant="outline" size="xs" class="btn-secondary">
													{#snippet asChild(props)}
														<a {...props()} href={resolve(link.href as '/requests')}>
															{link.label}
															<ArrowRightIcon aria-hidden="true" />
														</a>
													{/snippet}
												</Button>
											{/each}
										</div>
									{/if}
								</div>
							</AccordionItemContent>
						</AccordionItem>
					{/each}
				</Accordion>
			</section>
		{/if}

		{#if faqs.length > 0}
			<section aria-labelledby="faq-title">
				<div class="flex items-baseline justify-between gap-3">
					<h2 id="faq-title" class="display-sm text-ink">Common questions</h2>
					<p class="caption text-muted-foreground" aria-live="polite">
						{faqs.length}
						{faqs.length === 1 ? 'answer' : 'answers'}
					</p>
				</div>

				<Accordion
					collapsible
					class="border-hairline bg-surface mt-3 overflow-hidden rounded-lg border"
				>
					{#each faqs as faq (faq.question)}
						<AccordionItem value={faq.question}>
							<AccordionItemTrigger
								class="body-sm-strong text-ink flex w-full items-center gap-2 px-4 py-3 text-start"
							>
								<span class="min-w-0 flex-1">{faq.question}</span>
								<AccordionItemIndicator class="text-ink-muted" />
							</AccordionItemTrigger>
							<AccordionItemContent>
								<p class="body-sm text-muted-foreground border-hairline border-t px-4 py-4">
									{faq.answer}
								</p>
							</AccordionItemContent>
						</AccordionItem>
					{/each}
				</Accordion>
			</section>
		{/if}
	{/if}

	<Card size="sm">
		<CardBody class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="min-w-0">
				<p class="body-sm-strong text-ink">Keep your account details current.</p>
				<p class="caption text-muted-foreground mt-1">
					Your role, contact details, and company information are managed from your profile.
				</p>
			</div>
			<div class="flex flex-wrap gap-2">
				<Button variant="outline" class="btn-secondary" size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/profile')}>
							<UserCircleIcon aria-hidden="true" />
							Profile
						</a>
					{/snippet}
				</Button>
				<Button variant="ghost" size="sm">
					{#snippet asChild(props)}
						<a {...props()} href={resolve('/privacy')}>
							<ShieldCheckIcon aria-hidden="true" />
							Privacy
						</a>
					{/snippet}
				</Button>
			</div>
		</CardBody>
	</Card>
</div>
