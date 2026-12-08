<script lang="ts">
	import { Button } from '@moduix/svelte-tailwind/button';
	import {
		Menu,
		MenuContent,
		MenuItemGroupLabel,
		MenuItemIndicator,
		MenuItemText,
		MenuPositioner,
		MenuRadioItem,
		MenuRadioItemGroup,
		MenuTrigger,
		MenuViewport
	} from '@moduix/svelte-tailwind/menu';
	import { CheckIcon, DesktopIcon, MoonIcon, SunIcon } from 'phosphor-svelte';
	import { setThemePreference, themeState, type ThemePreference } from '$lib/theme/theme.svelte';

	const options: { value: ThemePreference; label: string; hint: string }[] = [
		{ value: 'light', label: 'Light', hint: 'Bright sites and daylight' },
		{ value: 'dark', label: 'Dark', hint: 'Low-light and night work' },
		{ value: 'system', label: 'System', hint: 'Follow this device' }
	];
</script>

<Menu positioning={{ placement: 'bottom-end', gutter: 8 }}>
	<MenuTrigger>
		{#snippet asChild(props)}
			<Button
				{...props()}
				variant="ghost"
				size="icon-sm"
				aria-label={`Theme: ${themeState.preference}`}
			>
				{#if themeState.preference === 'dark'}
					<MoonIcon aria-hidden="true" />
				{:else if themeState.preference === 'system'}
					<DesktopIcon aria-hidden="true" />
				{:else}
					<SunIcon aria-hidden="true" />
				{/if}
			</Button>
		{/snippet}
	</MenuTrigger>
	<MenuPositioner>
		<MenuContent class="min-w-56">
			<MenuViewport>
				<MenuRadioItemGroup
					value={themeState.preference}
					onValueChange={(details) => {
						if (
							details.value === 'light' ||
							details.value === 'dark' ||
							details.value === 'system'
						) {
							setThemePreference(details.value);
						}
					}}
				>
					<MenuItemGroupLabel class="sr-only">Color theme</MenuItemGroupLabel>
					{#each options as option (option.value)}
						<MenuRadioItem value={option.value}>
							<MenuItemIndicator><CheckIcon aria-hidden="true" /></MenuItemIndicator>
							<MenuItemText>
								<span class="flex items-center gap-2">
									{#if option.value === 'light'}
										<SunIcon aria-hidden="true" />
									{:else if option.value === 'dark'}
										<MoonIcon aria-hidden="true" />
									{:else}
										<DesktopIcon aria-hidden="true" />
									{/if}
									<span class="grid">
										<span>{option.label}</span>
										<span class="caption text-muted-foreground">{option.hint}</span>
									</span>
								</span>
							</MenuItemText>
						</MenuRadioItem>
					{/each}
				</MenuRadioItemGroup>
			</MenuViewport>
		</MenuContent>
	</MenuPositioner>
</Menu>
