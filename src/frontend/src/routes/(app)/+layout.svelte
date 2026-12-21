<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { Spinner } from '@moduix/svelte-tailwind/spinner';
	import { authState, setAuthUser } from '$lib/states/auth.svelte';
	import { isSignedStorageUrl, secureUrls } from '$lib/services/secureUrls';
	import AppShell from '$lib/shell/AppShell.svelte';
	import AppCommandPalette from '$lib/shell/AppCommandPalette.svelte';
	import AgentDrawer from '$lib/agent/AgentDrawer.svelte';
	import { setAgentContext } from '$lib/agent/agentUi.svelte';
	import type { AgentContext, AgentRequestType } from '$lib/agent/types';
	import type { AppRole } from '$lib/shell/navigation';
	import type { Breadcrumb } from '$lib/shell/types';

	let { children } = $props();

	function toRole(userType: string | null | undefined): AppRole {
		if (userType === 'expert' || userType === 'supplier') return userType;
		return 'customer';
	}

	const role = $derived(toRole(authState.user?.userType));
	const path = $derived(page.url.pathname);
	const routeId = $derived(page.params.id ?? page.params.chatId ?? page.params.sessionId ?? '');
	const immersive = $derived(path.startsWith('/chat/') && path !== '/chat');

	const requestType = $derived.by((): AgentRequestType | undefined => {
		if (
			!path.startsWith('/requests') &&
			!path.startsWith('/my-requests') &&
			!path.startsWith('/work-requests') &&
			!path.startsWith('/material-requests')
		)
			return undefined;
		const value = page.url.searchParams.get('type');
		return value === 'work' || value === 'material' ? value : undefined;
	});

	const meta = $derived.by((): { title: string; breadcrumbs: Breadcrumb[] } => {
		const current = path;
		const id = page.params.id ?? page.params.chatId ?? page.params.sessionId ?? '';

		if (current === '/home') return { title: 'Home', breadcrumbs: [] };
		if (current === '/requests') return { title: 'Requests', breadcrumbs: [{ label: 'Requests' }] };
		if (current === '/requests/new')
			return {
				title: 'New request',
				breadcrumbs: [{ label: 'Requests', href: '/requests' }, { label: 'New request' }]
			};
		if (current.startsWith('/requests/'))
			return {
				title: 'Request',
				breadcrumbs: [{ label: 'Requests', href: '/requests' }, { label: 'Request' }]
			};
		if (current === '/my-requests')
			return { title: 'Requests', breadcrumbs: [{ label: 'Requests' }] };
		if (current.startsWith('/my-requests/'))
			return {
				title: 'Request',
				breadcrumbs: [{ label: 'Requests', href: '/my-requests' }, { label: 'Request' }]
			};
		if (current.startsWith('/work-requests/') || current.startsWith('/material-requests/'))
			return {
				title: 'Request',
				breadcrumbs: [{ label: 'Requests', href: '/my-requests' }, { label: 'Request' }]
			};
		if (current === '/contracts')
			return { title: 'Contracts', breadcrumbs: [{ label: 'Contracts' }] };
		if (current.startsWith('/contracts/'))
			return {
				title: 'Contract',
				breadcrumbs: [{ label: 'Contracts', href: '/contracts' }, { label: 'Contract' }]
			};
		if (current === '/chat') return { title: 'Chats', breadcrumbs: [{ label: 'Chats' }] };
		if (current.startsWith('/chat/'))
			return {
				title: 'Chat',
				breadcrumbs: [{ label: 'Chats', href: '/chat' }, { label: 'Chat' }]
			};
		if (current === '/agent') return { title: 'Ask Gefifi', breadcrumbs: [] };
		if (current.startsWith('/agent/'))
			return {
				title: 'Ask Gefifi',
				breadcrumbs: [{ label: 'Ask Gefifi', href: '/agent' }, { label: 'Session' }]
			};
		if (current === '/opportunities')
			return { title: 'Opportunities', breadcrumbs: [{ label: 'Opportunities' }] };
		if (current === '/find-professionals')
			return { title: 'Find professionals', breadcrumbs: [{ label: 'Find professionals' }] };
		if (current === '/profile') return { title: 'Profile', breadcrumbs: [{ label: 'Profile' }] };
		if (current === '/help') return { title: 'Help', breadcrumbs: [{ label: 'Help' }] };
		if (id) return { title: 'Workspace', breadcrumbs: [{ label: 'Workspace' }] };
		return { title: 'Workspace', breadcrumbs: [] };
	});

	/** Give the agent the record the user is looking at. */
	function contextForPath(pathname: string, requestTypeParam?: AgentRequestType): AgentContext {
		const id = routeId;
		if (pathname.startsWith('/chat'))
			return { surface: 'chat', entityType: 'chat', entityId: id || undefined, title: 'Chat' };
		if (pathname === '/contracts/create')
			return { surface: 'contract', entityType: 'contract', title: 'New contract' };
		if (pathname.startsWith('/contracts'))
			return {
				surface: 'contract',
				entityType: 'contract',
				entityId: id || undefined,
				title: 'Contract'
			};
		if (pathname === '/requests/new')
			return {
				surface: 'request',
				entityType: 'request',
				requestType: requestTypeParam ?? 'work',
				title: 'New request'
			};
		if (
			pathname.startsWith('/requests') ||
			pathname.startsWith('/my-requests') ||
			pathname.startsWith('/work-requests') ||
			pathname.startsWith('/material-requests')
		)
			return {
				surface: 'request',
				entityType: 'request',
				entityId: id || undefined,
				...(requestTypeParam && id ? { requestType: requestTypeParam } : {}),
				title: 'Request'
			};
		if (pathname.startsWith('/agent')) return { surface: 'home' };
		if (pathname.startsWith('/opportunities'))
			return { surface: 'opportunity', title: 'Opportunities' };
		if (pathname.startsWith('/profile')) return { surface: 'profile', title: 'Profile' };
		return { surface: 'home' };
	}

	$effect(() => {
		setAgentContext(contextForPath(path, requestType));
	});

	// The login response is a mutation, so the API response rewriter does not
	// sign its avatar URL. Resolve it here and keep the public source URL so it
	// can be renewed before the signed URL expires.
	let avatarSourceUrl = '';
	let lastAvatarKey = '';
	let pendingAvatarKey = '';

	async function refreshAvatar(successKey?: string): Promise<void> {
		const userId = authState.user?.id;
		const currentUrl = authState.user?.profile?.avatarUrl;
		if (!userId || !currentUrl) {
			if (successKey) pendingAvatarKey = '';
			return;
		}

		if (isSignedStorageUrl(currentUrl)) {
			avatarSourceUrl ||= currentUrl.split('?')[0];
		} else {
			avatarSourceUrl = currentUrl;
		}
		const source = avatarSourceUrl;
		if (!source) {
			if (successKey) pendingAvatarKey = '';
			return;
		}

		const signed = await secureUrls([source]);
		const next = signed[source];
		if (!next || next === source) {
			if (successKey) pendingAvatarKey = '';
			return;
		}

		if (authState.user?.id === userId && authState.user.profile?.avatarUrl === currentUrl) {
			setAuthUser({
				...authState.user,
				profile: { ...authState.user.profile, avatarUrl: next }
			});
		}
		if (successKey) {
			lastAvatarKey = successKey;
			pendingAvatarKey = '';
		}
	}

	$effect(() => {
		const userId = authState.user?.id;
		const url = authState.user?.profile?.avatarUrl;
		if (!userId || !url) {
			avatarSourceUrl = '';
			lastAvatarKey = '';
			pendingAvatarKey = '';
			return;
		}
		const source = isSignedStorageUrl(url) ? avatarSourceUrl || url.split('?')[0] : url;
		if (!source) return;
		const key = `${userId}:${source}`;
		if (key === lastAvatarKey || key === pendingAvatarKey) return;
		pendingAvatarKey = key;
		void refreshAvatar(key);
	});

	onMount(() => {
		// Signed URLs last one hour; refresh well before expiry, and again if
		// the browser reports a load failure via the avatar image error handler.
		const timer = setInterval(() => void refreshAvatar(), 45 * 60 * 1000);
		return () => clearInterval(timer);
	});
</script>

{#if authState.user}
	<AppShell
		{role}
		user={authState.user}
		title={meta.title}
		breadcrumbs={meta.breadcrumbs}
		activePath={path}
		{immersive}
	>
		{@render children?.()}
	</AppShell>

	<AgentDrawer />
	<AppCommandPalette />
{:else}
	<div class="bg-canvas grid min-h-dvh place-items-center">
		<div class="text-muted-foreground flex items-center gap-3">
			<Spinner size="sm" />
			<span class="eyebrow-mono">Loading workspace</span>
		</div>
	</div>
{/if}
