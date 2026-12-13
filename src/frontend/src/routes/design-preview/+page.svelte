<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Alert,
		AlertContent,
		AlertDescription,
		AlertIndicator,
		AlertTitle
	} from '@moduix/svelte-tailwind/alert';
	import { Avatar, AvatarFallback } from '@moduix/svelte-tailwind/avatar';
	import { Badge } from '@moduix/svelte-tailwind/badge';
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Card,
		CardBody,
		CardDescription,
		CardHeader,
		CardTitle
	} from '@moduix/svelte-tailwind/card';
	import { Checkbox } from '@moduix/svelte-tailwind/checkbox';
	import {
		DatePicker,
		DatePickerCalendar,
		DatePickerContent,
		DatePickerField,
		DatePickerLabel,
		DatePickerPositioner,
		DatePickerRangeField,
		parseDate
	} from '@moduix/svelte-tailwind/date-picker';
	import {
		Dialog,
		DialogBackdrop,
		DialogBody,
		DialogCloseIcon,
		DialogCloseTrigger,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogPositioner,
		DialogTitle,
		DialogTrigger
	} from '@moduix/svelte-tailwind/dialog';
	import {
		Drawer,
		DrawerBackdrop,
		DrawerBody,
		DrawerCloseIcon,
		DrawerCloseTrigger,
		DrawerContent,
		DrawerDescription,
		DrawerFooter,
		DrawerHeader,
		DrawerPositioner,
		DrawerTitle,
		DrawerTrigger
	} from '@moduix/svelte-tailwind/drawer';
	import {
		Empty,
		EmptyActions,
		EmptyContent,
		EmptyDescription,
		EmptyIcon,
		EmptyTitle
	} from '@moduix/svelte-tailwind/empty';
	import {
		Field,
		FieldErrorText,
		FieldHelperText,
		FieldLabel,
		FieldRequiredIndicator
	} from '@moduix/svelte-tailwind/field';
	import { FileUpload, FileUploadHiddenInput } from '@moduix/svelte-tailwind/file-upload';
	import { Heading } from '@moduix/svelte-tailwind/heading';
	import { Input } from '@moduix/svelte-tailwind/input';
	import {
		InputGroup,
		InputGroupAddon,
		InputGroupInput,
		InputGroupText
	} from '@moduix/svelte-tailwind/input-group';
	import {
		Menu,
		MenuContent,
		MenuItem,
		MenuItemText,
		MenuPositioner,
		MenuSeparator,
		MenuTrigger,
		MenuViewport
	} from '@moduix/svelte-tailwind/menu';
	import {
		Pagination,
		PaginationItems,
		PaginationNextTrigger,
		PaginationPrevTrigger
	} from '@moduix/svelte-tailwind/pagination';
	import {
		ProgressLinear,
		ProgressLinearLabel,
		ProgressLinearRange,
		ProgressLinearTrack,
		ProgressLinearValueText
	} from '@moduix/svelte-tailwind/progress-linear';
	import { RadioGroup, RadioGroupOption } from '@moduix/svelte-tailwind/radio-group';
	import {
		SegmentGroup,
		SegmentGroupIndicator,
		SegmentGroupItem,
		SegmentGroupItemHiddenInput,
		SegmentGroupItemText
	} from '@moduix/svelte-tailwind/segment-group';
	import {
		Select,
		SelectDropdown,
		SelectField,
		SelectOption,
		createListCollection
	} from '@moduix/svelte-tailwind/select';
	import { Separator } from '@moduix/svelte-tailwind/separator';
	import { Skeleton } from '@moduix/svelte-tailwind/skeleton';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import { Switch } from '@moduix/svelte-tailwind/switch';
	import {
		Table,
		TableBody,
		TableCell,
		TableColumnHeader,
		TableHeader,
		TableRow,
		TableScrollArea
	} from '@moduix/svelte-tailwind/table';
	import {
		Tabs,
		TabsContent,
		TabsIndicator,
		TabsList,
		TabsTrigger
	} from '@moduix/svelte-tailwind/tabs';
	import { Tag } from '@moduix/svelte-tailwind/tag';
	import { Text } from '@moduix/svelte-tailwind/text';
	import { Textarea } from '@moduix/svelte-tailwind/textarea';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import { Tooltip, TooltipPanel, TooltipTrigger } from '@moduix/svelte-tailwind/tooltip';
	import {
		ArrowRightIcon,
		BellSlashIcon,
		CalendarBlankIcon,
		ChatsCircleIcon,
		CheckCircleIcon,
		ClipboardTextIcon,
		CurrencyInrIcon,
		DotsThreeIcon,
		DownloadSimpleIcon,
		EyeIcon,
		FileTextIcon,
		FunnelIcon,
		InfoIcon,
		MagnifyingGlassIcon,
		MapPinIcon,
		MicrophoneIcon,
		PaperclipIcon,
		PaperPlaneTiltIcon,
		PencilSimpleIcon,
		PlusIcon,
		TrashIcon,
		TruckIcon,
		UserCircleIcon,
		WarningCircleIcon,
		WrenchIcon
	} from 'phosphor-svelte';
	import AppShell from '$lib/shell/AppShell.svelte';
	import type { AppRole } from '$lib/shell/navigation';
	import AttachmentPreview from '$lib/components/attachments/AttachmentPreview.svelte';
	import PreviewSection from './PreviewSection.svelte';

	let role = $state<AppRole>('customer');

	let chipFiles = $state<File[]>([]);
	let cardFiles = $state<File[]>([]);
	let rowFiles = $state<File[]>([]);

	function makeAttachmentFiles(): File[] {
		const plan = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
			<rect width="640" height="420" fill="#E7F8F2"/>
			<g fill="none" stroke="#0B8564" stroke-width="6" stroke-linecap="square">
				<rect x="40" y="40" width="560" height="340"/>
				<path d="M40 190h240M280 40v150M280 270v110M400 40v340M40 300h240"/>
				<path d="M470 190h90" stroke-dasharray="14 10"/>
			</g>
			<circle cx="520" cy="110" r="22" fill="#14C392" opacity="0.55"/>
			<text x="60" y="390" font-family="monospace" font-size="18" fill="#5C6964">FIRST FLOOR · 1:100</text>
		</svg>`;

		return [
			new File([plan], 'first-floor-plan.svg', { type: 'image/svg+xml' }),
			new File(['%PDF-1.7\n' + ' '.repeat(240 * 1024)], 'project-brief.pdf', {
				type: 'application/pdf'
			}),
			new File(['PK\u0003\u0004' + ' '.repeat(120 * 1024)], 'site-checklist.docx', {
				type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
			}),
			new File(['PK\u0003\u0004' + ' '.repeat(48 * 1024)], 'quote-comparison.xlsx', {
				type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
			})
		];
	}

	onMount(() => {
		chipFiles = makeAttachmentFiles();
		cardFiles = makeAttachmentFiles();
		rowFiles = makeAttachmentFiles();
	});

	const categories = createListCollection({
		items: [
			{ label: 'Waterproofing', value: 'waterproofing' },
			{ label: 'Electrical', value: 'electrical' },
			{ label: 'Plumbing', value: 'plumbing' },
			{ label: 'Carpentry', value: 'carpentry' },
			{ label: 'Cement & steel', value: 'cement-steel' }
		]
	});

	type RequestStatus = 'Open' | 'Quoting' | 'Contracted' | 'Completed';
	type RequestRow = {
		id: string;
		title: string;
		type: 'Work' | 'Material';
		location: string;
		budget: string;
		status: RequestStatus;
		updated: string;
	};

	const requests: RequestRow[] = [
		{
			id: 'GEF-WR-1042',
			title: 'Bathroom waterproofing — 2BHK',
			type: 'Work',
			location: 'Whitefield, Bengaluru',
			budget: '₹ 1,45,000',
			status: 'Quoting',
			updated: '12 Nov 2026'
		},
		{
			id: 'GEF-MR-2210',
			title: 'Cement and TMT steel for first slab',
			type: 'Material',
			location: 'Sector 62, Noida',
			budget: '₹ 8,20,000',
			status: 'Open',
			updated: '11 Nov 2026'
		},
		{
			id: 'GEF-WR-1038',
			title: 'Electrical rewiring — ground floor',
			type: 'Work',
			location: 'Panampilly Nagar, Kochi',
			budget: '₹ 96,500',
			status: 'Contracted',
			updated: '09 Nov 2026'
		},
		{
			id: 'GEF-MR-2198',
			title: 'Modular kitchen hardware',
			type: 'Material',
			location: 'HSR Layout, Bengaluru',
			budget: '₹ 2,10,000',
			status: 'Completed',
			updated: '02 Nov 2026'
		}
	];

	const statusVariants: Record<RequestStatus, 'info' | 'warning' | 'success' | 'outline'> = {
		Open: 'info',
		Quoting: 'warning',
		Contracted: 'success',
		Completed: 'outline'
	};

	const contracts = [
		{
			id: 'GEF-CT-0042',
			title: 'Bathroom waterproofing',
			party: 'Ravi Menon',
			value: '₹ 1,45,000',
			status: 'Awaiting signatures',
			variant: 'warning' as const
		},
		{
			id: 'GEF-CT-0039',
			title: 'First slab steel supply',
			party: 'Shree Cement Depot',
			value: '₹ 8,20,000',
			status: 'In progress',
			variant: 'info' as const
		},
		{
			id: 'GEF-CT-0036',
			title: 'Electrical rewiring',
			party: 'Anand Electricals',
			value: '₹ 96,500',
			status: 'Draft',
			variant: 'outline' as const
		}
	];

	const chats = [
		{
			name: 'Ravi Menon',
			role: 'Expert · Waterproofing',
			preview: 'I can start on Monday. Sharing the site checklist now.',
			time: '10:42',
			initials: 'RM',
			unread: 2,
			context: 'Work request'
		},
		{
			name: 'Shree Cement Depot',
			role: 'Supplier · Cement & steel',
			preview: 'The revised quote includes transport to Sector 62.',
			time: 'Yesterday',
			initials: 'SC',
			unread: 0,
			context: 'Material request'
		},
		{
			name: 'Anand Electricals',
			role: 'Expert · Electrical',
			preview: 'Contract signed. I will upload the load calculation.',
			time: '09 Nov',
			initials: 'AE',
			unread: 0,
			context: 'Contract'
		}
	];

	type ChatPreview = (typeof chats)[number];
	const chatFilters = {
		all: chats,
		requests: chats.filter((chat) => chat.context !== 'Contract'),
		contracts: chats.filter((chat) => chat.context === 'Contract')
	};

	const coreSwatches = [
		{ label: 'Canvas', token: 'canvas', value: 'var(--color-canvas)' },
		{ label: 'Surface', token: 'surface', value: 'var(--color-surface)' },
		{ label: 'Surface subtle', token: 'surface-subtle', value: 'var(--color-surface-subtle)' },
		{ label: 'Hairline', token: 'hairline', value: 'var(--color-hairline)' },
		{ label: 'Hairline strong', token: 'hairline-strong', value: 'var(--color-hairline-strong)' },
		{ label: 'Ink', token: 'ink', value: 'var(--color-ink)' },
		{ label: 'Muted ink', token: 'ink-muted', value: 'var(--color-ink-muted)' },
		{ label: 'Action', token: 'action', value: 'var(--color-action)' },
		{ label: 'Brand', token: 'brand', value: 'var(--color-brand)' },
		{ label: 'Mint', token: 'mint', value: 'var(--color-mint)' },
		{ label: 'Brand tint', token: 'brand-tint', value: 'var(--color-brand-tint)' }
	];
</script>

{#snippet datePanel()}
	<DatePickerPositioner>
		<DatePickerContent>
			<DatePickerCalendar />
		</DatePickerContent>
	</DatePickerPositioner>
{/snippet}

{#snippet chatList(items: ChatPreview[])}
	<ul class="divide-hairline divide-y">
		{#each items as chat (chat.name)}
			<li>
				<div class="chat-row" data-active={chat.name === 'Ravi Menon' ? 'true' : undefined}>
					<Avatar size="sm">
						<AvatarFallback>{chat.initials}</AvatarFallback>
					</Avatar>
					<div class="min-w-0 flex-1">
						<div class="flex items-baseline justify-between gap-2">
							<span class="body-sm-strong text-ink truncate">{chat.name}</span>
							<span class="data-value text-muted-foreground shrink-0">{chat.time}</span>
						</div>
						<p class="caption text-muted-foreground truncate">{chat.role}</p>
						<p class="caption mt-1 truncate">{chat.preview}</p>
					</div>
				</div>
			</li>
		{/each}
	</ul>
{/snippet}

<AppShell
	{role}
	title="Design preview"
	breadcrumbs={[{ label: 'Workspace' }, { label: 'Design preview' }]}
	activePath="/home"
	preview
>
	{#snippet actions()}
		<Button
			size="sm"
			onclick={() =>
				toast.success('Preview only', {
					description: 'No request was created — this page is a static design review.'
				})}
		>
			<PlusIcon aria-hidden="true" />
			<span class="hidden sm:inline">New request</span>
			<span class="sm:hidden">New</span>
		</Button>
	{/snippet}

	<div class="space-y-10">
		<section class="flex flex-col gap-4">
			<div class="flex flex-wrap items-center gap-3">
				<span class="eyebrow-mono">Preview as</span>
				<SegmentGroup
					size="sm"
					value={role}
					aria-label="Preview role"
					onValueChange={(details) => {
						if (details.value) role = details.value as AppRole;
					}}
				>
					<SegmentGroupIndicator />
					<SegmentGroupItem value="customer">
						<SegmentGroupItemHiddenInput />
						<UserCircleIcon aria-hidden="true" />
						<SegmentGroupItemText>Customer</SegmentGroupItemText>
					</SegmentGroupItem>
					<SegmentGroupItem value="expert">
						<SegmentGroupItemHiddenInput />
						<WrenchIcon aria-hidden="true" />
						<SegmentGroupItemText>Expert</SegmentGroupItemText>
					</SegmentGroupItem>
					<SegmentGroupItem value="supplier">
						<SegmentGroupItemHiddenInput />
						<TruckIcon aria-hidden="true" />
						<SegmentGroupItemText>Supplier</SegmentGroupItemText>
					</SegmentGroupItem>
				</SegmentGroup>
				<Badge variant="outline">Static preview</Badge>
			</div>
			<div class="max-w-3xl">
				<Heading as="h1" class="display-md">
					A calm, architectural workspace for construction work.
				</Heading>
				<Text tone="muted" class="body-sm mt-2">
					In-app surface: 4px grid, 28/32/40px controls, 6px squared radii, flat hairlines.
					Marketing bands, 100px pills, and the hero grid are reserved for public pages. Switch
					roles above to see the shell adapt.
				</Text>
			</div>
		</section>

		<PreviewSection
			id="foundations"
			label="01 · Foundations"
			title="Colour, type, and status"
			description="Three surface tiers, two hairline weights, and a single action colour. Numeric data uses Geist Mono with tabular figures."
		>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
				{#each coreSwatches as swatch (swatch.token)}
					<div class="border-hairline bg-surface overflow-hidden rounded-md border">
						<div class="h-12" style={`background-color: ${swatch.value}`}></div>
						<div class="border-hairline border-t px-2 py-2">
							<p class="body-sm-strong">{swatch.label}</p>
							<p class="data-value text-muted-foreground">{swatch.token}</p>
						</div>
					</div>
				{/each}
			</div>

			<div class="mt-6 grid gap-6 lg:grid-cols-2">
				<div class="space-y-3">
					<Heading as="h3" class="display-md">Bathroom waterproofing</Heading>
					<Heading as="h4" class="display-sm">Scope and milestones</Heading>
					<Text class="body-sm">
						Geist at weight 600 with the exact negative display tracking keeps dense operational
						copy readable on site. Body copy stays neutral and calm.
					</Text>
					<Text tone="muted" class="body-sm">
						Section labels use 11px Geist Mono uppercase with 0.06em tracking. Table headers follow
						the same rule.
					</Text>
					<div class="flex flex-wrap gap-2 pt-1">
						<Tag variant="outline" size="sm">Waterproofing</Tag>
						<Tag variant="outline" size="sm">2BHK</Tag>
						<Tag variant="outline" size="sm">Bengaluru</Tag>
					</div>
				</div>

				<Card size="sm">
					<CardBody>
						<p class="eyebrow-mono">Contract value</p>
						<p class="data-value-lg mt-1">₹ 1,45,000</p>
						<p class="data-value text-muted-foreground mt-1">
							GEF-CT-0042 · 12 Nov 2026 · 10:42 IST
						</p>
						<Separator class="my-3" />
						<div class="flex items-center justify-between">
							<span class="body-sm">Advance</span>
							<span class="data-value">₹ 43,500</span>
						</div>
						<div class="mt-1 flex items-center justify-between">
							<span class="body-sm">Balance on completion</span>
							<span class="data-value">₹ 1,01,500</span>
						</div>
					</CardBody>
				</Card>
			</div>

			<div class="mt-6 flex flex-wrap items-center gap-2">
				<Badge variant="success">Approved</Badge>
				<Badge variant="warning">Awaiting signatures</Badge>
				<Badge variant="info">In review</Badge>
				<Badge variant="destructive">Overdue</Badge>
				<Badge variant="outline">Draft</Badge>
			</div>
		</PreviewSection>

		<PreviewSection
			id="actions"
			label="02 · Actions"
			title="Buttons and row actions"
			description="Primary actions use charcoal ink, never green. Secondary actions use a white surface with the stronger hairline."
		>
			<div class="flex flex-wrap items-center gap-2">
				<Button>Create request</Button>
				<Button variant="outline" class="btn-secondary">Save draft</Button>
				<Button variant="outline">Cancel</Button>
				<Button variant="ghost">Preview</Button>
				<Button variant="destructive-outline">Delete</Button>
				<Button variant="link">View contract</Button>
			</div>

			<div class="mt-4 flex flex-wrap items-center gap-2">
				<Button size="xs">Extra small</Button>
				<Button size="sm">Small</Button>
				<Button size="md">Medium</Button>
				<Button size="lg" class="body-sm-strong">Large</Button>
				<Button loading loadingText="Saving">Save</Button>
			</div>

			<div class="mt-4 flex flex-wrap items-center gap-2">
				<Button variant="outline" class="btn-secondary">
					<FunnelIcon aria-hidden="true" /> Filters
				</Button>
				<Button variant="outline" class="btn-secondary">
					<CalendarBlankIcon aria-hidden="true" /> This week
				</Button>
				<Menu positioning={{ placement: 'bottom-end', gutter: 8 }}>
					<MenuTrigger>
						{#snippet asChild(props)}
							<Button {...props()} variant="outline" class="btn-secondary">Row actions</Button>
						{/snippet}
					</MenuTrigger>
					<MenuPositioner>
						<MenuContent>
							<MenuViewport>
								<MenuItem value="view">
									<MenuItemText><EyeIcon aria-hidden="true" /> View details</MenuItemText>
								</MenuItem>
								<MenuItem value="edit">
									<MenuItemText><PencilSimpleIcon aria-hidden="true" /> Edit request</MenuItemText>
								</MenuItem>
								<MenuSeparator />
								<MenuItem value="delete" tone="destructive">
									<MenuItemText><TrashIcon aria-hidden="true" /> Delete draft</MenuItemText>
								</MenuItem>
							</MenuViewport>
						</MenuContent>
					</MenuPositioner>
				</Menu>
				<Tooltip>
					<TooltipTrigger>
						{#snippet asChild(props)}
							<Button {...props()} variant="ghost" size="icon-sm" aria-label="What is a quote?">
								<InfoIcon aria-hidden="true" />
							</Button>
						{/snippet}
					</TooltipTrigger>
					<TooltipPanel>A quote is a provider's priced response to your request.</TooltipPanel>
				</Tooltip>
			</div>
		</PreviewSection>

		<PreviewSection
			id="forms"
			label="03 · Forms"
			title="Inputs, selects, and choices"
			description="Inputs sit on the surface tier. Labels are short, helper text explains the decision, and errors stay specific."
		>
			<div class="grid gap-4 lg:grid-cols-2">
				<Field>
					<FieldLabel>
						Request title
						<FieldRequiredIndicator />
					</FieldLabel>
					<Input placeholder="e.g. Bathroom waterproofing — 2BHK" />
					<FieldHelperText>Keep it specific; experts scan titles first.</FieldHelperText>
				</Field>

				<Field>
					<FieldLabel>Budget</FieldLabel>
					<InputGroup>
						<InputGroupAddon align="inline">
							<InputGroupText>₹</InputGroupText>
						</InputGroupAddon>
						<InputGroupInput placeholder="1,45,000" inputmode="numeric" />
						<InputGroupAddon align="inline">
							<InputGroupText>INR</InputGroupText>
						</InputGroupAddon>
					</InputGroup>
					<FieldHelperText>Optional. You can refine it after quotes arrive.</FieldHelperText>
				</Field>

				<Field>
					<FieldLabel>Category</FieldLabel>
					<Select
						class="w-full"
						collection={categories}
						defaultValue={['waterproofing']}
						aria-label="Category"
					>
						<SelectField placeholder="Select a category" />
						<SelectDropdown>
							{#each categories.items as item (item.value)}
								<SelectOption {item}>{item.label}</SelectOption>
							{/each}
						</SelectDropdown>
					</Select>
				</Field>

				<Field invalid>
					<FieldLabel>Delivery location</FieldLabel>
					<Input placeholder="Area, city" aria-invalid="true" />
					<FieldErrorText>Add a location so suppliers can quote delivery.</FieldErrorText>
				</Field>

				<Field>
					<DatePicker
						class="w-full"
						positioning={{ placement: 'bottom-end', gutter: 6 }}
						defaultValue={[parseDate('2026-11-18')]}
						name="start-date"
					>
						<DatePickerLabel>Preferred start date</DatePickerLabel>
						<DatePickerField
							placeholder="Select a start date"
							clearLabel="Clear start date"
							triggerLabel="Open calendar"
						/>
						{@render datePanel()}
					</DatePicker>
					<FieldHelperText>Used to sequence the first site visit.</FieldHelperText>
				</Field>

				<Field>
					<DatePicker
						class="w-full"
						positioning={{ placement: 'bottom-end', gutter: 6 }}
						selectionMode="range"
						defaultValue={[parseDate('2026-11-20'), parseDate('2026-11-27')]}
						name="site-availability"
					>
						<DatePickerLabel>Site availability</DatePickerLabel>
						<DatePickerRangeField
							startPlaceholder="Start"
							endPlaceholder="End"
							clearLabel="Clear availability"
							triggerLabel="Open calendar"
						/>
						{@render datePanel()}
					</DatePicker>
					<FieldHelperText>Range selection; the calendar handles both dates.</FieldHelperText>
				</Field>

				<Field class="lg:col-span-2">
					<FieldLabel>Scope</FieldLabel>
					<Textarea rows={4} placeholder="Describe the work, site access, and any constraints." />
				</Field>
			</div>

			<div class="mt-5 flex flex-wrap items-center gap-6">
				<Checkbox size="sm" label="Only show requests with quotes" defaultChecked />
				<Switch size="sm" label="Email me when a quote arrives" defaultChecked />
			</div>

			<RadioGroup size="sm" defaultValue="standard" aria-label="Priority" class="mt-5">
				<RadioGroupOption value="standard">Standard — 7 days</RadioGroupOption>
				<RadioGroupOption value="urgent">Urgent — 48 hours</RadioGroupOption>
				<RadioGroupOption value="planned">Planned — next month</RadioGroupOption>
			</RadioGroup>
		</PreviewSection>

		<PreviewSection
			id="data"
			label="04 · Data"
			title="Dense tables and tabs"
			description="Tables carry the operational weight. Headers are uppercase micro labels; amounts, dates, and IDs use tabular mono figures."
		>
			<Tabs defaultValue="requests" size="sm" variant="line">
				<TabsList>
					<TabsIndicator />
					<TabsTrigger value="requests">
						Requests
						<Badge size="sm" variant="secondary">4</Badge>
					</TabsTrigger>
					<TabsTrigger value="contracts">Contracts</TabsTrigger>
					<TabsTrigger value="chats">Chats</TabsTrigger>
				</TabsList>

				<TabsContent value="requests">
					<TableScrollArea>
						<Table size="md" stickyHeader interactive>
							<TableHeader>
								<TableRow>
									<TableColumnHeader>Request</TableColumnHeader>
									<TableColumnHeader>Type</TableColumnHeader>
									<TableColumnHeader>Location</TableColumnHeader>
									<TableColumnHeader numeric>Budget</TableColumnHeader>
									<TableColumnHeader>Status</TableColumnHeader>
									<TableColumnHeader>Updated</TableColumnHeader>
									<TableColumnHeader><span class="sr-only">Actions</span></TableColumnHeader>
								</TableRow>
							</TableHeader>
							<TableBody>
								{#each requests as request, index (request.id)}
									<TableRow
										style={index === 0 ? 'background-color: var(--color-brand-tint)' : undefined}
									>
										<TableCell>
											<div class="grid gap-1">
												<span class="body-sm-strong text-ink">{request.title}</span>
												<span class="data-value text-muted-foreground">{request.id}</span>
											</div>
										</TableCell>
										<TableCell>
											<Badge variant={request.type === 'Work' ? 'outline' : 'secondary'}>
												{request.type}
											</Badge>
										</TableCell>
										<TableCell>
											<span class="text-muted-foreground inline-flex items-center gap-2">
												<MapPinIcon aria-hidden="true" />
												{request.location}
											</span>
										</TableCell>
										<TableCell numeric>
											<span class="data-value">{request.budget}</span>
										</TableCell>
										<TableCell>
											<Badge variant={statusVariants[request.status]}>{request.status}</Badge>
										</TableCell>
										<TableCell>
											<span class="data-value text-muted-foreground">{request.updated}</span>
										</TableCell>
										<TableCell class="text-end">
											<Menu positioning={{ placement: 'bottom-end', gutter: 6 }}>
												<MenuTrigger>
													{#snippet asChild(props)}
														<Button
															{...props()}
															variant="ghost"
															size="icon-sm"
															aria-label={`Actions for ${request.title}`}
														>
															<DotsThreeIcon aria-hidden="true" />
														</Button>
													{/snippet}
												</MenuTrigger>
												<MenuPositioner>
													<MenuContent>
														<MenuViewport>
															<MenuItem value="view">
																<MenuItemText><EyeIcon aria-hidden="true" /> View</MenuItemText>
															</MenuItem>
															<MenuItem value="edit">
																<MenuItemText>
																	<PencilSimpleIcon aria-hidden="true" /> Edit
																</MenuItemText>
															</MenuItem>
															<MenuSeparator />
															<MenuItem value="delete" tone="destructive">
																<MenuItemText>
																	<TrashIcon aria-hidden="true" /> Delete
																</MenuItemText>
															</MenuItem>
														</MenuViewport>
													</MenuContent>
												</MenuPositioner>
											</Menu>
										</TableCell>
									</TableRow>
								{/each}
							</TableBody>
						</Table>
					</TableScrollArea>

					<div class="mt-4 flex flex-wrap items-center justify-between gap-3">
						<Text tone="muted" size="sm">Showing 1–4 of 42 requests</Text>
						<Pagination count={42} pageSize={10} siblingCount={1}>
							<PaginationPrevTrigger />
							<PaginationItems />
							<PaginationNextTrigger />
						</Pagination>
					</div>
				</TabsContent>

				<TabsContent value="contracts">
					<div class="grid gap-3">
						{#each contracts as contract (contract.id)}
							<Card size="sm">
								<CardBody class="flex flex-wrap items-center gap-4">
									<div class="min-w-0 flex-1">
										<div class="flex items-center gap-2">
											<FileTextIcon class="text-muted-foreground" aria-hidden="true" />
											<span class="body-sm-strong text-ink">{contract.title}</span>
											<Badge variant={contract.variant}>{contract.status}</Badge>
										</div>
										<p class="data-value text-muted-foreground mt-1">
											{contract.id} · {contract.party}
										</p>
									</div>
									<span class="data-value">{contract.value}</span>
									<Button variant="outline" class="btn-secondary" size="sm">
										Open
										<ArrowRightIcon aria-hidden="true" />
									</Button>
								</CardBody>
							</Card>
						{/each}
					</div>
				</TabsContent>

				<TabsContent value="chats">
					<ul
						class="divide-hairline border-hairline bg-surface divide-y overflow-hidden rounded-lg border"
					>
						{#each chats as chat (chat.name)}
							<li class="flex items-center gap-3 px-3 py-3">
								<Avatar size="sm">
									<AvatarFallback>{chat.initials}</AvatarFallback>
								</Avatar>
								<div class="min-w-0 flex-1">
									<div class="flex items-baseline justify-between gap-3">
										<span class="body-sm-strong text-ink truncate">{chat.name}</span>
										<span class="data-value text-muted-foreground shrink-0">
											{chat.time}
										</span>
									</div>
									<p class="caption text-muted-foreground truncate">{chat.role}</p>
									<p class="body-sm mt-1 truncate">{chat.preview}</p>
								</div>
								{#if chat.unread > 0}
									<Badge variant="info" size="sm">{chat.unread} new</Badge>
								{:else}
									<Badge variant="outline" size="sm">Read</Badge>
								{/if}
							</li>
						{/each}
					</ul>
				</TabsContent>
			</Tabs>
		</PreviewSection>

		<PreviewSection
			id="chat"
			label="05 · Chat"
			title="Conversations with project context"
			description="A two-pane thread: conversation list on the left, messages and composer on the right. Quotes reuse the same Card and Badge primitives as the rest of the app."
		>
			<div class="grid gap-4 md:grid-cols-[17rem_minmax(0,1fr)]">
				<aside
					class="border-hairline bg-surface flex min-h-0 flex-col overflow-hidden rounded-lg border"
				>
					<Tabs defaultValue="all" size="sm" variant="line" fitted class="min-h-0 flex-1 gap-0">
						<div class="p-3">
							<InputGroup>
								<InputGroupAddon align="inline">
									<MagnifyingGlassIcon aria-hidden="true" />
								</InputGroupAddon>
								<InputGroupInput placeholder="Search chats" size="sm" />
							</InputGroup>
							<TabsList class="mt-2 w-full">
								<TabsIndicator />
								<TabsTrigger value="all">All</TabsTrigger>
								<TabsTrigger value="requests">Requests</TabsTrigger>
								<TabsTrigger value="contracts">Contracts</TabsTrigger>
							</TabsList>
						</div>
						<div class="min-h-0 flex-1 overflow-y-auto">
							<TabsContent value="all">{@render chatList(chatFilters.all)}</TabsContent>
							<TabsContent value="requests">{@render chatList(chatFilters.requests)}</TabsContent>
							<TabsContent value="contracts">{@render chatList(chatFilters.contracts)}</TabsContent>
						</div>
					</Tabs>
				</aside>

				<div
					class="border-hairline bg-surface flex min-h-[32rem] min-w-0 flex-col overflow-hidden rounded-lg border"
				>
					<header class="border-hairline flex items-center gap-3 border-b p-3">
						<Avatar size="sm"><AvatarFallback>RM</AvatarFallback></Avatar>
						<div class="min-w-0 flex-1">
							<p class="body-sm-strong text-ink truncate">Ravi Menon</p>
							<p class="caption text-muted-foreground truncate">Expert · Waterproofing</p>
						</div>
						<Badge variant="outline" size="sm" class="hidden sm:inline-flex">Work request</Badge>
						<Menu positioning={{ placement: 'bottom-end', gutter: 6 }}>
							<MenuTrigger>
								{#snippet asChild(props)}
									<Button
										{...props()}
										variant="ghost"
										size="icon-sm"
										aria-label="Conversation actions"
									>
										<DotsThreeIcon aria-hidden="true" />
									</Button>
								{/snippet}
							</MenuTrigger>
							<MenuPositioner>
								<MenuContent>
									<MenuViewport>
										<MenuItem value="request">
											<MenuItemText>
												<ClipboardTextIcon aria-hidden="true" /> View request
											</MenuItemText>
										</MenuItem>
										<MenuItem value="contract">
											<MenuItemText>
												<FileTextIcon aria-hidden="true" /> View contract
											</MenuItemText>
										</MenuItem>
										<MenuSeparator />
										<MenuItem value="mute">
											<MenuItemText>
												<BellSlashIcon aria-hidden="true" /> Mute conversation
											</MenuItemText>
										</MenuItem>
									</MenuViewport>
								</MenuContent>
							</MenuPositioner>
						</Menu>
					</header>

					<div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
						<div class="flex items-center gap-3">
							<Separator class="flex-1" />
							<span class="eyebrow-mono">Today</span>
							<Separator class="flex-1" />
						</div>

						<div
							class="border-hairline bg-surface-subtle flex items-center gap-2 rounded-md border px-3 py-2"
						>
							<FileTextIcon class="text-muted-foreground shrink-0" aria-hidden="true" />
							<p class="caption text-muted-foreground min-w-0 flex-1">Contract draft shared</p>
							<Button
								variant="link"
								size="xs"
								class="body-sm"
								onclick={() =>
									toast.info('Preview only', {
										description: 'Contract navigation is not wired in the static preview.'
									})}
							>
								View contract
							</Button>
						</div>

						<div class="flex items-start gap-2">
							<Avatar size="xs"><AvatarFallback>RM</AvatarFallback></Avatar>
							<div
								class="border-hairline bg-surface-subtle max-w-[75%] rounded-lg rounded-tl-sm border px-3 py-2"
							>
								<p class="body-sm">I can start on Monday. Sharing the site checklist now.</p>
								<p class="data-value text-muted-foreground mt-1">10:42</p>
							</div>
						</div>

						<div class="flex justify-end">
							<div
								class="bg-bubble-own text-bubble-own-foreground max-w-[75%] rounded-lg rounded-tr-sm px-3 py-2"
							>
								<p class="body-sm">Perfect. Please include the waterproofing membrane spec.</p>
								<p class="data-value mt-1 opacity-70">10:44</p>
							</div>
						</div>

						<div class="flex justify-end">
							<Card size="sm" class="max-w-[85%]">
								<CardBody>
									<div class="flex flex-wrap items-center gap-2">
										<span class="eyebrow-mono">Quote</span>
										<Badge variant="warning" size="sm">Awaiting review</Badge>
									</div>
									<p class="data-value-lg mt-1">₹ 1,45,000</p>
									<p class="caption text-muted-foreground mt-1">
										Valid until <span class="data-value">18 Nov 2026</span> · Version 2
									</p>
									<div class="mt-3 flex gap-2">
										<Button
											size="xs"
											class="body-sm-strong"
											onclick={() =>
												toast.success('Quote accepted', {
													description: 'Preview only — no contract was created.'
												})}
										>
											Accept
										</Button>
										<Button
											size="xs"
											variant="outline"
											class="btn-secondary body-sm-strong"
											onclick={() => toast.info('Preview only')}
										>
											View
										</Button>
									</div>
								</CardBody>
							</Card>
						</div>

						<div class="flex items-start gap-2">
							<Avatar size="xs"><AvatarFallback>RM</AvatarFallback></Avatar>
							<div
								class="border-hairline bg-surface-subtle max-w-[75%] rounded-lg rounded-tl-sm border p-2"
							>
								<div
									class="border-hairline bg-surface flex items-center gap-2 rounded-md border px-2 py-2"
								>
									<PaperclipIcon class="text-muted-foreground shrink-0" aria-hidden="true" />
									<div class="min-w-0 flex-1">
										<p class="body-sm-strong truncate">site-checklist.pdf</p>
										<p class="data-value text-muted-foreground">240 KB</p>
									</div>
									<Button variant="ghost" size="icon-sm" aria-label="Download attachment">
										<DownloadSimpleIcon aria-hidden="true" />
									</Button>
								</div>
							</div>
						</div>
					</div>

					<footer class="border-hairline border-t p-3">
						<div class="flex items-end gap-2">
							<Textarea rows={2} placeholder="Message Ravi…" class="min-h-10 flex-1 resize-none" />
							<div class="flex flex-none items-center gap-1">
								<Tooltip>
									<TooltipTrigger>
										{#snippet asChild(props)}
											<Button
												{...props()}
												variant="ghost"
												size="icon-sm"
												aria-label="Attach a file"
											>
												<PaperclipIcon aria-hidden="true" />
											</Button>
										{/snippet}
									</TooltipTrigger>
									<TooltipPanel>Attach a file</TooltipPanel>
								</Tooltip>
								<Tooltip>
									<TooltipTrigger>
										{#snippet asChild(props)}
											<Button
												{...props()}
												variant="ghost"
												size="icon-sm"
												aria-label="Record a voice note"
											>
												<MicrophoneIcon aria-hidden="true" />
											</Button>
										{/snippet}
									</TooltipTrigger>
									<TooltipPanel>Record a voice note</TooltipPanel>
								</Tooltip>
								<Button
									size="icon-md"
									aria-label="Send message"
									onclick={() =>
										toast.success('Message sent', {
											description: 'Preview only — no message was delivered.'
										})}
								>
									<PaperPlaneTiltIcon aria-hidden="true" />
								</Button>
							</div>
						</div>
						<p class="caption text-muted-foreground mt-2">
							Enter to send · Shift + Enter for a new line
						</p>
					</footer>
				</div>
			</div>
		</PreviewSection>

		<PreviewSection
			id="attachments"
			label="06 · Attachments"
			title="File upload previews"
			description="Three ways to show attached files, each backed by the Moduix FileUpload parts. Remove an item to try the live preview."
		>
			<div class="grid gap-4 lg:grid-cols-3">
				<div class="border-hairline bg-surface rounded-lg border p-3">
					<p class="eyebrow-mono">A · Compact chips</p>
					<p class="caption text-muted-foreground mt-1">
						Small thumbnail, name, and size. Best for the chat composer.
					</p>
					<div class="mt-3">
						<FileUpload bind:acceptedFiles={chipFiles} maxFiles={5}>
							<FileUploadHiddenInput />
							<AttachmentPreview variant="chips" />
						</FileUpload>
					</div>
				</div>

				<div class="border-hairline bg-surface rounded-lg border p-3">
					<p class="eyebrow-mono">B · Media cards</p>
					<p class="caption text-muted-foreground mt-1">
						Larger square image previews with document rows. Best for a file tray.
					</p>
					<div class="mt-3">
						<FileUpload bind:acceptedFiles={cardFiles} maxFiles={5}>
							<FileUploadHiddenInput />
							<AttachmentPreview variant="cards" />
						</FileUpload>
					</div>
				</div>

				<div class="border-hairline bg-surface rounded-lg border p-3">
					<p class="eyebrow-mono">C · Dense rows</p>
					<p class="caption text-muted-foreground mt-1">
						One file per row with a 36px preview. Best when names need room.
					</p>
					<div class="mt-3">
						<FileUpload bind:acceptedFiles={rowFiles} maxFiles={5}>
							<FileUploadHiddenInput />
							<AttachmentPreview variant="rows" />
						</FileUpload>
					</div>
				</div>
			</div>
		</PreviewSection>

		<PreviewSection
			id="overlays"
			label="07 · Overlays"
			title="Dialogs and slide-overs"
			description="Create flows stay in a focused dialog. Filters and secondary navigation use a slide-over drawer."
		>
			<div class="flex flex-wrap items-center gap-2">
				<Dialog>
					<DialogTrigger>
						{#snippet asChild(props)}
							<Button {...props()}>
								<PlusIcon aria-hidden="true" /> New work request
							</Button>
						{/snippet}
					</DialogTrigger>
					<DialogBackdrop />
					<DialogPositioner>
						<DialogContent size="lg" scrollBehavior="inside">
							<DialogHeader>
								<DialogTitle class="display-sm">New work request</DialogTitle>
								<DialogCloseIcon />
								<DialogDescription class="body-sm">
									Post the scope once. Experts can express interest or send a priced quote.
								</DialogDescription>
							</DialogHeader>
							<DialogBody>
								<div class="grid gap-4 sm:grid-cols-2">
									<Field class="sm:col-span-2">
										<FieldLabel>Request title</FieldLabel>
										<Input placeholder="e.g. Bathroom waterproofing — 2BHK" />
									</Field>
									<Field>
										<FieldLabel>Category</FieldLabel>
										<Select
											class="w-full"
											collection={categories}
											defaultValue={['waterproofing']}
											aria-label="Category"
										>
											<SelectField placeholder="Select a category" />
											<SelectDropdown>
												{#each categories.items as item (item.value)}
													<SelectOption {item}>{item.label}</SelectOption>
												{/each}
											</SelectDropdown>
										</Select>
									</Field>
									<Field>
										<FieldLabel>Budget</FieldLabel>
										<InputGroup>
											<InputGroupAddon align="inline">
												<InputGroupText>₹</InputGroupText>
											</InputGroupAddon>
											<InputGroupInput placeholder="1,45,000" inputmode="numeric" />
										</InputGroup>
									</Field>
									<Field>
										<DatePicker
											class="w-full"
											positioning={{ placement: 'bottom-end', gutter: 6 }}
											defaultValue={[parseDate('2026-11-20')]}
											name="dialog-start-date"
										>
											<DatePickerLabel>Expected start</DatePickerLabel>
											<DatePickerField
												placeholder="Select a date"
												clearLabel="Clear start date"
												triggerLabel="Open calendar"
											/>
											{@render datePanel()}
										</DatePicker>
									</Field>
									<Field>
										<DatePicker
											class="w-full"
											positioning={{ placement: 'bottom-end', gutter: 6 }}
											defaultValue={[parseDate('2026-11-25')]}
											name="quote-deadline"
										>
											<DatePickerLabel>Quote deadline</DatePickerLabel>
											<DatePickerField
												placeholder="Select a date"
												clearLabel="Clear deadline"
												triggerLabel="Open calendar"
											/>
											{@render datePanel()}
										</DatePicker>
									</Field>
									<Field class="sm:col-span-2">
										<FieldLabel>Scope</FieldLabel>
										<Textarea
											rows={4}
											placeholder="Describe the work, site access, and any constraints."
										/>
									</Field>
								</div>
							</DialogBody>
							<DialogFooter>
								<DialogCloseTrigger>
									{#snippet asChild(props)}
										<Button {...props()} variant="outline" class="btn-secondary">Cancel</Button>
									{/snippet}
								</DialogCloseTrigger>
								<DialogCloseTrigger>
									{#snippet asChild(props)}
										<Button
											{...props()}
											onclick={() =>
												toast.success('Draft created', {
													description: 'Preview only — no request was saved.'
												})}
										>
											Create draft
										</Button>
									{/snippet}
								</DialogCloseTrigger>
							</DialogFooter>
						</DialogContent>
					</DialogPositioner>
				</Dialog>

				<Drawer swipeDirection="end">
					<DrawerTrigger>
						{#snippet asChild(props)}
							<Button {...props()} variant="outline" class="btn-secondary">
								<FunnelIcon aria-hidden="true" /> Filters
							</Button>
						{/snippet}
					</DrawerTrigger>
					<DrawerBackdrop />
					<DrawerPositioner>
						<DrawerContent size="sm">
							<DrawerHeader>
								<DrawerTitle class="display-sm">Filter requests</DrawerTitle>
								<DrawerCloseIcon />
								<DrawerDescription class="body-sm">
									Narrow the list without leaving the page.
								</DrawerDescription>
							</DrawerHeader>
							<DrawerBody class="grid content-start gap-5">
								<div class="grid gap-2">
									<p class="eyebrow-mono">Status</p>
									<Checkbox size="sm" label="Open" defaultChecked />
									<Checkbox size="sm" label="Quoting" defaultChecked />
									<Checkbox size="sm" label="Contracted" />
									<Checkbox size="sm" label="Completed" />
								</div>
								<Field>
									<FieldLabel>Category</FieldLabel>
									<Select
										class="w-full"
										collection={categories}
										defaultValue={['waterproofing']}
										aria-label="Category"
									>
										<SelectField placeholder="Any category" />
										<SelectDropdown>
											{#each categories.items as item (item.value)}
												<SelectOption {item}>{item.label}</SelectOption>
											{/each}
										</SelectDropdown>
									</Select>
								</Field>
								<Field>
									<FieldLabel>Location</FieldLabel>
									<Input placeholder="City or area" />
								</Field>
							</DrawerBody>
							<DrawerFooter>
								<Button variant="ghost">Reset</Button>
								<DrawerCloseTrigger>
									{#snippet asChild(props)}
										<Button {...props()}>Apply filters</Button>
									{/snippet}
								</DrawerCloseTrigger>
							</DrawerFooter>
						</DrawerContent>
					</DrawerPositioner>
				</Drawer>
			</div>
		</PreviewSection>

		<PreviewSection
			id="feedback"
			label="08 · Feedback"
			title="Alerts, progress, and empty states"
			description="Status colour is a soft tint, never a solid fill. Empty states offer one clear next step."
		>
			<div class="grid gap-3 lg:grid-cols-2">
				<Alert status="info">
					<AlertIndicator><InfoIcon aria-hidden="true" /></AlertIndicator>
					<AlertContent>
						<AlertTitle>Quote comparison is ready</AlertTitle>
						<AlertDescription>
							Three suppliers responded. Compare landed cost, not just unit price.
						</AlertDescription>
					</AlertContent>
				</Alert>
				<Alert status="warning">
					<AlertIndicator><WarningCircleIcon aria-hidden="true" /></AlertIndicator>
					<AlertContent>
						<AlertTitle>Quote expires in 2 days</AlertTitle>
						<AlertDescription>
							Accept or request a revision before 14 Nov 2026 to keep the price locked.
						</AlertDescription>
					</AlertContent>
				</Alert>
			</div>

			<div class="mt-4 grid gap-4 lg:grid-cols-2">
				<Card size="sm" class="self-start">
					<CardBody>
						<ProgressLinear defaultValue={68}>
							<ProgressLinearLabel>Contract signatures</ProgressLinearLabel>
							<ProgressLinearValueText />
							<ProgressLinearTrack aria-label="Contract signatures">
								<ProgressLinearRange />
							</ProgressLinearTrack>
						</ProgressLinear>
						<p class="caption text-muted-foreground mt-2">Customer signed · Expert pending</p>
					</CardBody>
				</Card>

				<Card size="sm">
					<CardBody class="grid gap-3">
						<div class="flex items-center gap-2">
							<Skeleton class="h-4 w-32" />
							<Skeleton class="h-4 w-16" />
						</div>
						<Skeleton class="h-20 w-full" />
						<div class="text-muted-foreground flex items-center gap-2">
							<Spinner size="sm" />
							<span class="caption">Loading quote comparison…</span>
						</div>
					</CardBody>
				</Card>
			</div>

			<Empty
				class="border-hairline-strong bg-surface mt-4 rounded-md border border-dashed px-6 py-10"
			>
				<EmptyIcon><ClipboardTextIcon size={24} aria-hidden="true" /></EmptyIcon>
				<EmptyContent>
					<EmptyTitle class="display-sm">No requests match these filters</EmptyTitle>
					<EmptyDescription class="body-sm">
						Clear a filter or create a new request to see it here.
					</EmptyDescription>
				</EmptyContent>
				<EmptyActions>
					<Button size="sm">Create request</Button>
					<Button variant="outline" class="btn-secondary" size="sm">Clear filters</Button>
				</EmptyActions>
			</Empty>

			<div class="mt-4 flex flex-wrap items-center gap-2">
				<Button
					variant="outline"
					class="btn-secondary"
					onclick={() =>
						toast.success('Saved', {
							description: 'Preview only — no data was written.'
						})}
				>
					Show success toast
				</Button>
				<Button
					variant="outline"
					class="btn-secondary"
					onclick={() =>
						toast.error('Quote expired', {
							description: 'Ask the supplier to revise it for the new date.'
						})}
				>
					Show error toast
				</Button>
			</div>
		</PreviewSection>

		<PreviewSection
			id="shell"
			label="09 · Shell"
			title="Navigation that adapts to the site"
			description="The desktop rail collapses to icons; the mobile bar keeps four primary destinations and moves everything else into a drawer."
		>
			<div class="grid gap-3 lg:grid-cols-3">
				<Card size="sm">
					<CardHeader>
						<CardTitle class="body-sm-strong">Desktop rail</CardTitle>
						<CardDescription class="caption">240px expanded · 64px collapsed</CardDescription>
					</CardHeader>
					<CardBody>
						<Text class="body-sm" tone="muted">
							Use the topbar control to collapse. Tooltips keep labels available in the icon rail.
						</Text>
					</CardBody>
				</Card>
				<Card size="sm">
					<CardHeader>
						<CardTitle class="body-sm-strong">Mobile tabs</CardTitle>
						<CardDescription class="caption">4 primary routes + More</CardDescription>
					</CardHeader>
					<CardBody>
						<Text class="body-sm" tone="muted">
							Home, requests or opportunities, chats, and contracts stay one tap away.
						</Text>
					</CardBody>
				</Card>
				<Card size="sm">
					<CardHeader>
						<CardTitle class="body-sm-strong">More drawer</CardTitle>
						<CardDescription class="caption">Secondary routes and account</CardDescription>
					</CardHeader>
					<CardBody>
						<Text class="body-sm" tone="muted">
							Find professionals, Ask Gefifi, help, profile, and sign out live in the slide-over.
						</Text>
					</CardBody>
				</Card>
			</div>

			<div class="body-sm text-muted-foreground mt-4 flex flex-wrap items-center gap-3">
				<span class="inline-flex items-center gap-2">
					<CheckCircleIcon class="text-mint" aria-hidden="true" /> Active nav uses brand tint
				</span>
				<span class="inline-flex items-center gap-2">
					<CurrencyInrIcon aria-hidden="true" /> Amounts use tabular figures
				</span>
				<span class="inline-flex items-center gap-2">
					<ChatsCircleIcon aria-hidden="true" /> Chats stay a first-class destination
				</span>
			</div>
		</PreviewSection>
	</div>
</AppShell>
