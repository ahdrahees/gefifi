<script lang="ts">
	import { Button } from '@moduix/svelte-tailwind/button';
	import { useSidebar } from '@moduix/svelte-tailwind/sidebar';
	import { SidebarSimpleIcon } from 'phosphor-svelte';

	const sidebar = useSidebar();
	const label = $derived(
		sidebar.isMobile ? 'Open navigation' : sidebar.collapsed ? 'Expand sidebar' : 'Collapse sidebar'
	);
	const expanded = $derived(sidebar.isMobile ? sidebar.openMobile : !sidebar.collapsed);
</script>

<Button
	variant="ghost"
	size="icon-sm"
	class="hidden lg:inline-flex"
	aria-label={label}
	aria-expanded={expanded}
	onclick={() => sidebar.toggleSidebar()}
>
	<SidebarSimpleIcon aria-hidden="true" />
</Button>
