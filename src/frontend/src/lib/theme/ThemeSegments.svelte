<script lang="ts">
	import {
		SegmentGroup,
		SegmentGroupIndicator,
		SegmentGroupItem,
		SegmentGroupItemHiddenInput,
		SegmentGroupItemText
	} from '@moduix/svelte-tailwind/segment-group';
	import { DesktopIcon, MoonIcon, SunIcon } from 'phosphor-svelte';
	import {
		isThemePreference,
		setThemePreference,
		themeState,
		type ThemePreference
	} from './theme.svelte';

	const options: { value: ThemePreference; label: string; icon: typeof SunIcon }[] = [
		{ value: 'light', label: 'Light', icon: SunIcon },
		{ value: 'dark', label: 'Dark', icon: MoonIcon },
		{ value: 'system', label: 'System', icon: DesktopIcon }
	];
</script>

<SegmentGroup
	class="w-full min-w-0"
	size="sm"
	value={themeState.preference}
	aria-label="Theme"
	onValueChange={(details) => {
		if (isThemePreference(details.value)) setThemePreference(details.value);
	}}
>
	<SegmentGroupIndicator />
	{#each options as option (option.value)}
		<SegmentGroupItem value={option.value} class="min-w-0 flex-1">
			<SegmentGroupItemHiddenInput />
			<option.icon aria-hidden="true" />
			<SegmentGroupItemText>{option.label}</SegmentGroupItemText>
		</SegmentGroupItem>
	{/each}
</SegmentGroup>
