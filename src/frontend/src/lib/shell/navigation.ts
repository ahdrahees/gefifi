import {
	ChatsCircleIcon,
	ClipboardTextIcon,
	CompassIcon,
	FileTextIcon,
	HouseIcon,
	LifebuoyIcon,
	SparkleIcon,
	UserCircleIcon,
	UsersThreeIcon
} from 'phosphor-svelte';

export type AppRole = 'customer' | 'expert' | 'supplier';
export type NavIcon = typeof HouseIcon;

export interface NavItem {
	label: string;
	/** Shorter label for the five-item mobile tab bar. */
	shortLabel?: string;
	href: string;
	icon: NavIcon;
	description?: string;
}

export interface NavGroup {
	label: string;
	items: NavItem[];
}

export const roleLabels: Record<AppRole, string> = {
	customer: 'Customer',
	expert: 'Expert',
	supplier: 'Supplier'
};

const home: NavItem = {
	label: 'Home',
	href: '/home',
	icon: HouseIcon,
	description: 'Your workspace overview'
};

const contracts: NavItem = {
	label: 'Contracts',
	href: '/contracts',
	icon: FileTextIcon,
	description: 'Agreements, revisions, and signatures'
};

const chats: NavItem = {
	label: 'Chats',
	href: '/chat',
	icon: ChatsCircleIcon,
	description: 'Conversations with your project partners'
};

const agent: NavItem = {
	label: 'Ask Gefifi',
	shortLabel: 'Ask',
	href: '/agent',
	icon: SparkleIcon,
	description: 'Draft requests, quotes, and contracts with AI'
};

const help: NavItem = {
	label: 'Help',
	href: '/help',
	icon: LifebuoyIcon,
	description: 'Guides and support'
};

const profile: NavItem = {
	label: 'Profile',
	href: '/profile',
	icon: UserCircleIcon,
	description: 'Your account and professional details'
};

const customerRequests: NavItem = {
	label: 'Requests',
	shortLabel: 'Requests',
	href: '/requests',
	icon: ClipboardTextIcon,
	description: 'Work and material requests you have posted'
};

export const findProfessionals: NavItem = {
	label: 'Find professionals',
	href: '/find-professionals',
	icon: UsersThreeIcon,
	description: 'Browse experts and suppliers'
};

export const opportunitiesNav: NavItem = {
	label: 'Opportunities',
	shortLabel: 'Browse',
	href: '/opportunities',
	icon: CompassIcon,
	description: 'Open work and material requests'
};

const customerNav: NavGroup[] = [
	{
		label: 'Workspace',
		items: [home, customerRequests, contracts, chats]
	},
	{
		label: 'Sourcing',
		items: [findProfessionals, agent]
	},
	{
		label: 'Account',
		items: [help, profile]
	}
];

const providerNav: NavGroup[] = [
	{
		label: 'Workspace',
		items: [home, opportunitiesNav, contracts, chats]
	},
	{
		label: 'Sourcing',
		items: [agent]
	},
	{
		label: 'Account',
		items: [help, profile]
	}
];

export const navByRole: Record<AppRole, NavGroup[]> = {
	customer: customerNav,
	expert: providerNav,
	supplier: providerNav
};

const customerMobilePrimary: NavItem[] = [home, customerRequests, agent, chats];

const providerMobilePrimary: NavItem[] = [home, opportunitiesNav, agent, chats];

export const mobilePrimaryByRole: Record<AppRole, NavItem[]> = {
	customer: customerMobilePrimary,
	expert: providerMobilePrimary,
	supplier: providerMobilePrimary
};

/** Active for the exact route or any nested route below it. */
export function isNavItemActive(href: string, pathname: string): boolean {
	const path = href.split('?')[0];
	if (path === '/home') return pathname === '/home';
	return pathname === path || pathname.startsWith(`${path}/`);
}
