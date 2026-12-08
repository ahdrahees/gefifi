import { browser } from '$app/environment';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'gefifi:theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const THEME_COLORS: Record<ResolvedTheme, string> = {
	light: '#F6F7F6',
	dark: '#0D1110'
};

export const themeState = $state<{
	preference: ThemePreference;
	resolved: ResolvedTheme;
}>({
	preference: 'light',
	resolved: 'light'
});

let mediaQuery: MediaQueryList | null = null;
let initialized = false;

export function isThemePreference(value: unknown): value is ThemePreference {
	return value === 'light' || value === 'dark' || value === 'system';
}

function systemTheme(): ResolvedTheme {
	return mediaQuery?.matches ? 'dark' : 'light';
}

function resolveTheme(preference: ThemePreference): ResolvedTheme {
	return preference === 'system' ? systemTheme() : preference;
}

function applyTheme(): void {
	if (!browser) return;

	const root = document.documentElement;
	root.dataset.themePreference = themeState.preference;
	root.dataset.moduixColorScheme = themeState.resolved;
	root.style.colorScheme = themeState.resolved;

	const color = THEME_COLORS[themeState.resolved];
	for (const name of ['theme-color', 'background-color']) {
		const meta = document.querySelector(`meta[name="${name}"]`);
		if (meta) meta.setAttribute('content', color);
	}
}

// Seed the rune state from the pre-paint script so the switcher icon is correct
// on the first render, not only after onMount.
if (browser) {
	const initialPreference = document.documentElement.dataset.themePreference;
	if (isThemePreference(initialPreference)) {
		themeState.preference = initialPreference;
	}

	const initialResolved = document.documentElement.dataset.moduixColorScheme;
	if (initialResolved === 'light' || initialResolved === 'dark') {
		themeState.resolved = initialResolved;
	}
}

/** Attach the system listener and sync the rune state with the pre-paint script. */
export function initTheme(): void {
	if (!browser || initialized) return;
	initialized = true;

	mediaQuery = window.matchMedia(DARK_QUERY);

	const currentPreference = document.documentElement.dataset.themePreference;
	if (isThemePreference(currentPreference)) {
		themeState.preference = currentPreference;
	}

	let stored: string | null = null;
	try {
		stored = localStorage.getItem(STORAGE_KEY);
	} catch {
		// Storage can be unavailable; the pre-paint script already chose light.
	}
	if (isThemePreference(stored)) {
		themeState.preference = stored;
	}

	themeState.resolved = resolveTheme(themeState.preference);
	applyTheme();

	mediaQuery.addEventListener('change', () => {
		if (themeState.preference !== 'system') return;
		themeState.resolved = systemTheme();
		applyTheme();
	});

	window.addEventListener('storage', (event) => {
		if (event.key !== STORAGE_KEY || !isThemePreference(event.newValue)) return;
		themeState.preference = event.newValue;
		themeState.resolved = resolveTheme(event.newValue);
		applyTheme();
	});
}

export function setThemePreference(preference: ThemePreference): void {
	themeState.preference = preference;
	themeState.resolved = resolveTheme(preference);

	if (browser) {
		try {
			localStorage.setItem(STORAGE_KEY, preference);
		} catch {
			// A failed write only loses persistence; the current session still updates.
		}
	}

	applyTheme();
}

export function themePreferenceLabel(preference: ThemePreference): string {
	switch (preference) {
		case 'dark':
			return 'Dark';
		case 'system':
			return 'System';
		default:
			return 'Light';
	}
}
