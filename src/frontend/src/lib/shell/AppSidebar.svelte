<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Avatar, AvatarFallback, AvatarImage } from '@moduix/svelte-tailwind/avatar';
	import { Button } from '@moduix/svelte-tailwind/button';
	import { DrawerTitle } from '@moduix/svelte-tailwind/drawer';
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
		SidebarContent,
		SidebarFooter,
		SidebarGroup,
		SidebarGroupLabel,
		SidebarHeader,
		SidebarLabel,
		SidebarNavigationButton,
		SidebarNavigationItem,
		SidebarNavigationList,
		SidebarPanel,
		SidebarSeparator,
		SidebarTooltip,
		useSidebar
	} from '@moduix/svelte-tailwind/sidebar';
	import { toast } from '@moduix/svelte-tailwind/toast';
	import {
		CaretUpDownIcon,
		LifebuoyIcon,
		SignOutIcon,
		UserCircleIcon,
		XIcon
	} from 'phosphor-svelte';
	import { logout } from '$lib/states/auth.svelte';
	import ThemeSegments from '$lib/theme/ThemeSegments.svelte';
	import type { AuthUser } from '$lib/types';
	import { isNavItemActive, navByRole, roleLabels, type AppRole } from './navigation';
	import Logo from './Logo.svelte';

	let {
		role,
		user = null,
		activePath,
		preview = false
	}: {
		role: AppRole;
		user?: AuthUser | null;
		activePath: string;
		preview?: boolean;
	} = $props();

	const sidebar = useSidebar();
	const groups = $derived(navByRole[role]);
	const effectiveRole = $derived(user?.userType ?? role);
	const displayName = $derived(
		user?.profile?.fullName?.trim() || (preview ? 'Preview workspace' : 'Your account')
	);
	const roleLabel = $derived(roleLabels[effectiveRole]);
	const initials = $derived(
		displayName
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase())
			.join('') || 'G'
	);

	function handleNavigate(event: MouseEvent): void {
		if (preview) {
			event.preventDefault();
			return;
		}
		if (sidebar.isMobile) sidebar.setOpenMobile(false);
	}

	async function handleSignOut(): Promise<void> {
		if (preview) {
			toast.info('Sign out is disabled in the design preview.');
			return;
		}
		await logout();
		await goto(resolve('/auth/login'), { replaceState: true });
	}
</script>

<SidebarPanel>
	{#if sidebar.isMobile}
		<DrawerTitle class="sr-only">Navigation</DrawerTitle>
	{/if}
	<SidebarHeader class="border-hairline h-14 flex-none gap-2 border-b px-3 py-0">
		<a
			href={resolve('/home')}
			class="text-ink focus-visible:outline-mint flex w-full min-w-0 items-center gap-2 rounded-sm no-underline outline-none group-data-[state=collapsed]/sidebar-panel:w-auto group-data-[state=collapsed]/sidebar-panel:justify-center focus-visible:outline-2 focus-visible:outline-offset-2"
			aria-label="Gefifi home"
			onclick={handleNavigate}
		>
			<Logo size={24} />
			<SidebarLabel class="text-[15px] font-semibold tracking-[-0.02em]">Gefifi</SidebarLabel>
		</a>
		<Button
			variant="ghost"
			size="icon-sm"
			class="ms-auto lg:hidden"
			aria-label="Close navigation"
			onclick={() => sidebar.setOpenMobile(false)}
		>
			<XIcon aria-hidden="true" />
		</Button>
	</SidebarHeader>

	<SidebarContent class="px-2 py-3">
		<nav aria-label="Main" class="flex flex-none flex-col">
			{#each groups as group (group.label)}
				<SidebarGroup class="mb-3 last:mb-0">
					<SidebarGroupLabel class="eyebrow-mono px-2 pb-2">
						{group.label}
					</SidebarGroupLabel>
					<SidebarNavigationList class="gap-1">
						{#each group.items as item (item.href)}
							{@const active = isNavItemActive(item.href, activePath)}
							<SidebarNavigationItem>
								<SidebarTooltip content={item.label}>
									{#snippet children(tooltipProps)}
										<SidebarNavigationButton {...tooltipProps()} size="sm" class="body-sm" {active}>
											{#snippet asChild(buttonProps)}
												<a
													{...buttonProps()}
													href={resolve(item.href as '/home')}
													aria-current={active ? 'page' : undefined}
													onclick={handleNavigate}
												>
													<item.icon
														weight={active ? 'fill' : 'regular'}
														size={18}
														aria-hidden="true"
													/>
													<SidebarLabel>{item.label}</SidebarLabel>
												</a>
											{/snippet}
										</SidebarNavigationButton>
									{/snippet}
								</SidebarTooltip>
							</SidebarNavigationItem>
						{/each}
					</SidebarNavigationList>
				</SidebarGroup>
			{/each}
		</nav>
	</SidebarContent>

	<SidebarFooter class="flex w-full flex-none flex-col items-stretch gap-2 p-2">
		{#if sidebar.isMobile}
			<SidebarSeparator />
			<div class="grid w-full min-w-0 gap-2 px-1">
				<p class="eyebrow-mono px-1">Theme</p>
				<ThemeSegments />
			</div>
		{/if}
		<SidebarSeparator />
		<Menu
			portalled={!sidebar.isMobile}
			positioning={{
				placement: sidebar.isMobile ? 'top-start' : 'right-end',
				gutter: 8,
				flip: false
			}}
		>
			<MenuTrigger>
				{#snippet asChild(triggerProps)}
					<SidebarNavigationButton {...triggerProps()} size="lg" class="gap-2">
						<Avatar size="sm" data-sidebar-icon aria-hidden="true">
							{#if user?.profile?.avatarUrl}
								<AvatarImage src={user.profile.avatarUrl} alt="" />
							{/if}
							<AvatarFallback>{initials}</AvatarFallback>
						</Avatar>
						<SidebarLabel class="grid min-w-0 flex-1 text-start leading-tight">
							<span class="body-sm-strong text-ink truncate">{displayName}</span>
							<span class="caption text-muted-foreground truncate">{roleLabel}</span>
						</SidebarLabel>
						<CaretUpDownIcon
							class="text-muted-foreground ms-auto size-3.5 shrink-0 group-data-[state=collapsed]/sidebar-panel:hidden"
							aria-hidden="true"
						/>
					</SidebarNavigationButton>
				{/snippet}
			</MenuTrigger>
			<MenuPositioner>
				<MenuContent class="min-w-56 py-0">
					<MenuViewport class="p-1">
						<MenuItem value="profile">
							{#snippet asChild(itemProps)}
								<a
									{...itemProps()}
									href={resolve('/profile')}
									class="flex items-center gap-2"
									onclick={handleNavigate}
								>
									<UserCircleIcon aria-hidden="true" />
									Profile
								</a>
							{/snippet}
						</MenuItem>
						<MenuItem value="help">
							{#snippet asChild(itemProps)}
								<a
									{...itemProps()}
									href={resolve('/help')}
									class="flex items-center gap-2"
									onclick={handleNavigate}
								>
									<LifebuoyIcon aria-hidden="true" />
									Help
								</a>
							{/snippet}
						</MenuItem>
						<MenuSeparator />
						<MenuItem value="sign-out" tone="destructive" onSelect={handleSignOut}>
							<MenuItemText>
								<SignOutIcon aria-hidden="true" />
								Sign out
							</MenuItemText>
						</MenuItem>
					</MenuViewport>
				</MenuContent>
			</MenuPositioner>
		</Menu>
	</SidebarFooter>
</SidebarPanel>
