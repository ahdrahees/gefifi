import { browser } from '$app/environment';

export interface AuthTransitionState {
	active: boolean;
	label: string;
	detail: string;
}

export interface BeginAuthTransitionOptions {
	label?: string;
	detail?: string;
}

const DEFAULT_LABEL = 'Signing you in…';
const DEFAULT_DETAIL = 'Preparing your workspace';
const MIN_VISIBLE_MS = 700;

/**
 * Global auth transition state. The overlay lives in the root layout so it can
 * stay visible across the `/auth/google` request, Firebase sign-in and the
 * client-side route change that ends the login page.
 */
export const authTransition = $state<AuthTransitionState>({
	active: false,
	label: DEFAULT_LABEL,
	detail: DEFAULT_DETAIL
});

let startedAt = 0;
let hideTimer: ReturnType<typeof setTimeout> | null = null;

function clearHideTimer() {
	if (hideTimer !== null) {
		clearTimeout(hideTimer);
		hideTimer = null;
	}
}

export function beginAuthTransition(options: BeginAuthTransitionOptions = {}) {
	clearHideTimer();
	startedAt = Date.now();
	authTransition.label = options.label ?? DEFAULT_LABEL;
	authTransition.detail = options.detail ?? DEFAULT_DETAIL;
	authTransition.active = true;
}

/**
 * Hide after the overlay has been visible for at least ~700ms, so a fast
 * backend does not flash the loader for a single frame.
 */
export function endAuthTransition() {
	if (!authTransition.active) return;

	clearHideTimer();

	const remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - startedAt));
	if (!browser || remaining === 0) {
		authTransition.active = false;
		return;
	}

	hideTimer = setTimeout(() => {
		hideTimer = null;
		authTransition.active = false;
	}, remaining);
}

/**
 * Hide immediately so the login error is visible straight away.
 */
export function failAuthTransition() {
	clearHideTimer();
	authTransition.active = false;
}
