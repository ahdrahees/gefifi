<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button } from '@moduix/svelte-tailwind/button';
	import Logo from '$lib/shell/Logo.svelte';
</script>

<svelte:head>
	<title>Terms of service — Gefifi</title>
	<meta
		name="description"
		content="Terms for using the Gefifi demo environment, marketplace, and contracts."
	/>
	<link rel="canonical" href="https://gefifi.at0.app/terms" />
	<meta name="robots" content="index,follow" />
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

			<div class="ml-auto flex items-center gap-2">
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
		</div>
	</header>

	<main>
		<section class="marketing-band border-hairline bg-canvas border-b">
			<div class="marketing-container">
				<p class="eyebrow-mono">Legal</p>
				<h1 class="display-lg text-ink mt-3 max-w-[18ch]">Terms of service.</h1>
				<p class="data-value text-ink-muted mt-4">Last updated: 23 November 2026</p>
			</div>
		</section>

		<section class="marketing-band bg-surface">
			<div class="marketing-container grid gap-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
				<aside class="hidden lg:block">
					<nav class="sticky top-24" aria-label="On this page">
						<p class="eyebrow-mono">On this page</p>
						<ul class="border-hairline mt-3 space-y-1 border-s ps-3">
							<li>
								<a class="body-sm text-ink-muted hover:text-ink" href="#demo-environment">
									Demo environment
								</a>
							</li>
							<li>
								<a class="body-sm text-ink-muted hover:text-ink" href="#using-the-marketplace">
									Using the marketplace
								</a>
							</li>
							<li>
								<a class="body-sm text-ink-muted hover:text-ink" href="#agreements"> Agreements </a>
							</li>
							<li>
								<a class="body-sm text-ink-muted hover:text-ink" href="#contact">Contact</a>
							</li>
						</ul>
					</nav>
				</aside>

				<article class="max-w-[68ch] space-y-10">
					<section id="demo-environment" class="scroll-mt-24">
						<h2 class="display-sm text-ink">Demo environment</h2>
						<p class="body-md text-ink-muted mt-3">
							This is the GEFIFI demo environment. It is provided for evaluation and demonstration
							purposes and may be reset or changed without notice.
						</p>
					</section>

					<section id="using-the-marketplace" class="scroll-mt-24">
						<h2 class="display-sm text-ink">Using the marketplace</h2>
						<p class="body-md text-ink-muted mt-3">
							Customers may post genuine requirements. Experts and suppliers may express interest
							and submit quotes they are qualified to deliver. Do not upload confidential data,
							Aadhaar numbers, or other sensitive personal information.
						</p>
					</section>

					<section id="agreements" class="scroll-mt-24">
						<h2 class="display-sm text-ink">Agreements</h2>
						<p class="body-md text-ink-muted mt-3">
							Contracts created in the demo are drafts between the named parties. Review all terms,
							amounts and dates before signing. GEFIFI does not provide legal, tax or payment
							advice.
						</p>
					</section>

					<section id="contact" class="scroll-mt-24">
						<h2 class="display-sm text-ink">Contact</h2>
						<p class="body-md text-ink-muted mt-3">
							Questions about these terms:
							<a
								class="text-brand underline-offset-4 hover:underline"
								href="mailto:support@gefifi.com">support@gefifi.com</a
							>.
						</p>
					</section>
				</article>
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
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/')}>Home</a>
						</li>
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/')}>
								How it works
							</a>
						</li>
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/')}>Ask Gefifi</a>
						</li>
					</ul>
				</div>

				<div>
					<p class="eyebrow-mono text-white/45">Account</p>
					<ul class="mt-3 flex flex-col gap-2">
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/auth/login')}>
								Log in
							</a>
						</li>
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/auth/login')}>
								Get started
							</a>
						</li>
					</ul>
				</div>

				<div>
					<p class="eyebrow-mono text-white/45">Legal</p>
					<ul class="mt-3 flex flex-col gap-2">
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/privacy')}>
								Privacy
							</a>
						</li>
						<li>
							<a class="body-sm text-white/70 hover:text-white" href={resolve('/terms')}> Terms </a>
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
