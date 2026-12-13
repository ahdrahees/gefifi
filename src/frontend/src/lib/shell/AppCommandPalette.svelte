<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		CommandPalette,
		CommandPaletteBackdrop,
		CommandPaletteCombobox,
		CommandPaletteContent,
		CommandPaletteControl,
		CommandPaletteEmpty,
		CommandPaletteFooter,
		CommandPaletteHeader,
		CommandPaletteInput,
		CommandPaletteItem,
		CommandPaletteItemDescription,
		CommandPaletteItemGroup,
		CommandPaletteItemGroupLabel,
		CommandPaletteItemIcon,
		CommandPaletteItemLabel,
		CommandPaletteItemMeta,
		CommandPaletteItemText,
		CommandPaletteKbd,
		CommandPaletteList,
		CommandPalettePositioner,
		CommandPaletteTitle,
		createListCollection
	} from '@moduix/svelte-tailwind/command-palette';
	import {
		ChatsCircleIcon,
		ClipboardTextIcon,
		ClockCounterClockwiseIcon,
		CompassIcon,
		FileTextIcon,
		HouseIcon,
		LifebuoyIcon,
		MagnifyingGlassIcon,
		NotePencilIcon,
		PackageIcon,
		PlusIcon,
		ScalesIcon,
		SparkleIcon,
		UserCircleIcon,
		UserFocusIcon,
		UsersThreeIcon
	} from 'phosphor-svelte';
	import { openAgent } from '$lib/agent/agentUi.svelte';
	import { authState } from '$lib/states/auth.svelte';
	import { closeCommandPalette, shellUi } from './command.svelte';

	type CommandGroup = 'Navigate' | 'Ask Gefifi' | 'Create';

	type StaticRoute =
		| '/home'
		| '/requests'
		| '/opportunities'
		| '/contracts'
		| '/chat'
		| '/find-professionals'
		| '/profile'
		| '/help'
		| '/agent';

	interface Command {
		value: string;
		label: string;
		description: string;
		keywords: string;
		group: CommandGroup;
		icon: typeof HouseIcon;
		meta: string;
		/** Route commands. */
		href?: StaticRoute;
		/** Ask Gefifi commands. An empty prompt opens the assistant without a prefill. */
		prompt?: string;
	}

	const groupOrder: CommandGroup[] = ['Navigate', 'Ask Gefifi', 'Create'];

	const commands: Command[] = [
		{
			value: 'home',
			label: 'Home',
			description: 'Your workspace overview',
			keywords: 'dashboard start workspace',
			group: 'Navigate',
			icon: HouseIcon,
			meta: 'Page',
			href: '/home'
		},
		{
			value: 'requests',
			label: 'Requests',
			description: 'Work and material requests you have posted',
			keywords: 'jobs work material my requests',
			group: 'Navigate',
			icon: ClipboardTextIcon,
			meta: 'Page',
			href: '/requests'
		},
		{
			value: 'opportunities',
			label: 'Opportunities',
			description: 'Open work and material requests to quote',
			keywords: 'browse discover work material requests jobs quote providers',
			group: 'Navigate',
			icon: CompassIcon,
			meta: 'Page',
			href: '/opportunities'
		},
		{
			value: 'contracts',
			label: 'Contracts',
			description: 'Agreements, revisions, and signatures',
			keywords: 'signatures agreements revisions documents',
			group: 'Navigate',
			icon: FileTextIcon,
			meta: 'Page',
			href: '/contracts'
		},
		{
			value: 'chats',
			label: 'Chats',
			description: 'Conversations with your project partners',
			keywords: 'messages conversations inbox',
			group: 'Navigate',
			icon: ChatsCircleIcon,
			meta: 'Page',
			href: '/chat'
		},
		{
			value: 'find-professionals',
			label: 'Find professionals',
			description: 'Browse experts and suppliers',
			keywords: 'experts suppliers providers browse discover',
			group: 'Navigate',
			icon: UsersThreeIcon,
			meta: 'Page',
			href: '/find-professionals'
		},
		{
			value: 'profile',
			label: 'Profile',
			description: 'Your account and professional details',
			keywords: 'account settings details',
			group: 'Navigate',
			icon: UserCircleIcon,
			meta: 'Page',
			href: '/profile'
		},
		{
			value: 'help',
			label: 'Help',
			description: 'Guides and support',
			keywords: 'support faq guides docs',
			group: 'Navigate',
			icon: LifebuoyIcon,
			meta: 'Page',
			href: '/help'
		},
		{
			value: 'agent-history',
			label: 'Agent history',
			description: 'Reopen past Ask Gefifi sessions',
			keywords: 'assistant sessions past conversations history',
			group: 'Navigate',
			icon: ClockCounterClockwiseIcon,
			meta: 'Page',
			href: '/agent'
		},
		{
			value: 'ask-gefifi',
			label: 'Open Ask Gefifi',
			description: 'Draft requests, quotes, and contracts with AI',
			keywords: 'assistant ai chat open help',
			group: 'Ask Gefifi',
			icon: SparkleIcon,
			meta: 'Ask',
			prompt: ''
		},
		{
			value: 'draft-work-request',
			label: 'Draft a work request',
			description: 'Start a scoped request with the assistant',
			keywords: 'work request draft scope assistant',
			group: 'Ask Gefifi',
			icon: NotePencilIcon,
			meta: 'Ask',
			prompt: 'Draft a work request for '
		},
		{
			value: 'draft-material-request',
			label: 'Draft a material request',
			description: 'Start a material list with the assistant',
			keywords: 'material request draft supply list assistant',
			group: 'Ask Gefifi',
			icon: PackageIcon,
			meta: 'Ask',
			prompt: 'Draft a material request for '
		},
		{
			value: 'find-expert',
			label: 'Find an expert',
			description: 'Describe the work and shortlist providers',
			keywords: 'expert professional provider search match',
			group: 'Ask Gefifi',
			icon: UserFocusIcon,
			meta: 'Ask',
			prompt: 'Find an expert for '
		},
		{
			value: 'compare-quotes',
			label: 'Compare my quotes',
			description: 'Weigh price, scope, and delivery in one view',
			keywords: 'quotes compare price scope suppliers',
			group: 'Ask Gefifi',
			icon: ScalesIcon,
			meta: 'Ask',
			prompt: 'Compare my quotes for '
		},
		{
			value: 'new-work-request',
			label: 'New work request',
			description: 'Create a customer work request',
			keywords: 'new create work request customer',
			group: 'Create',
			icon: PlusIcon,
			meta: 'New',
			prompt: 'Draft a work request for '
		},
		{
			value: 'new-material-request',
			label: 'New material request',
			description: 'Create a customer material request',
			keywords: 'new create material request customer supply',
			group: 'Create',
			icon: PackageIcon,
			meta: 'New',
			prompt: 'Draft a material request for '
		}
	];

	const commandByValue = new Map(commands.map((command) => [command.value, command]));

	const visibleCommands = $derived.by(() => {
		const role = authState.user?.userType;

		if (role === 'customer') {
			return commands.filter((command) => command.value !== 'opportunities');
		}

		return commands.filter(
			(command) =>
				command.group !== 'Create' &&
				command.value !== 'requests' &&
				command.value !== 'find-professionals'
		);
	});

	let query = $state('');
	let shortcutLabel = $state('⌘K');

	onMount(() => {
		if (!/Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)) {
			shortcutLabel = 'Ctrl K';
		}
	});

	const filteredItems = $derived.by(() => {
		const terms = query
			.trim()
			.toLowerCase()
			.split(/\s+/)
			.filter((term) => term.length > 0);

		if (terms.length === 0) return visibleCommands;

		return visibleCommands.filter((command) => {
			const haystack = `${command.label} ${command.description} ${command.keywords}`.toLowerCase();
			return terms.every((term) => haystack.includes(term));
		});
	});

	const collection = $derived(
		createListCollection({
			items: filteredItems,
			itemToValue: (item) => item.value,
			itemToString: (item) => item.label
		})
	);

	const groups = $derived(
		groupOrder
			.map((label) => ({
				label,
				items: filteredItems.filter((item) => item.group === label)
			}))
			.filter((group) => group.items.length > 0)
	);

	function run(value: string): void {
		const command = commandByValue.get(value);
		if (!command) {
			closeCommandPalette();
			return;
		}

		if (command.prompt !== undefined) {
			openAgent({ surface: 'home' }, command.prompt);
			closeCommandPalette();
			return;
		}

		closeCommandPalette();
		if (command.href) void goto(resolve(command.href));
	}
</script>

<CommandPalette bind:open={shellUi.commandOpen} shortcut="mod+k">
	<CommandPaletteBackdrop />
	<CommandPalettePositioner class="px-3 pt-3 pb-3 sm:px-4 sm:pt-[10dvh] sm:pb-4">
		<CommandPaletteContent
			class="shadow-level-4 max-h-[calc(100dvh-1.5rem)] w-full max-w-[37.5rem] sm:max-h-[min(34rem,calc(100dvh-8rem))]"
		>
			<CommandPaletteHeader class="sr-only">
				<CommandPaletteTitle>Command menu</CommandPaletteTitle>
			</CommandPaletteHeader>

			<CommandPaletteCombobox
				{collection}
				bind:inputValue={query}
				filter={(value) => {
					query = value;
				}}
				onSelect={(details) => run(details.itemValue)}
			>
				<CommandPaletteControl class="min-h-control-sm bg-surface">
					<MagnifyingGlassIcon class="text-muted-foreground" aria-hidden="true" />
					<CommandPaletteInput
						placeholder="Search or ask Gefifi"
						aria-label="Search commands"
						autocomplete="off"
					/>
					<CommandPaletteKbd class="hidden h-5 min-h-5 px-1 sm:inline-flex"
						>{shortcutLabel}</CommandPaletteKbd
					>
				</CommandPaletteControl>

				<CommandPaletteList>
					{#each groups as group (group.label)}
						<CommandPaletteItemGroup>
							<CommandPaletteItemGroupLabel class="eyebrow-mono">
								{group.label}
							</CommandPaletteItemGroupLabel>
							{#each group.items as item (item.value)}
								<CommandPaletteItem {item}>
									<CommandPaletteItemIcon>
										<item.icon aria-hidden="true" />
									</CommandPaletteItemIcon>
									<CommandPaletteItemText>
										<CommandPaletteItemLabel class="body-sm-strong">
											{item.label}
										</CommandPaletteItemLabel>
										<CommandPaletteItemDescription class="caption">
											{item.description}
										</CommandPaletteItemDescription>
									</CommandPaletteItemText>
									<CommandPaletteItemMeta class="caption hidden sm:block"
										>{item.meta}</CommandPaletteItemMeta
									>
								</CommandPaletteItem>
							{/each}
						</CommandPaletteItemGroup>
					{/each}

					<CommandPaletteEmpty class="caption py-6 text-center">
						No matching command.
					</CommandPaletteEmpty>
				</CommandPaletteList>
			</CommandPaletteCombobox>

			<CommandPaletteFooter class="flex-wrap gap-y-1">
				<span class="caption hidden sm:inline">Navigate with ↑ ↓ · Enter to run · Esc to close</span
				>
				<span class="flex items-center gap-2">
					<span class="body-sm-strong text-ink">Gefifi</span>
					<span class="data-value text-muted-foreground">
						{filteredItems.length}/{visibleCommands.length}
					</span>
				</span>
			</CommandPaletteFooter>
		</CommandPaletteContent>
	</CommandPalettePositioner>
</CommandPalette>
