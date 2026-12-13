/**
 * True when the user is on a touch-first device where the on-screen keyboard
 * is the primary input.
 *
 * On those devices Enter should insert a newline and the send button should
 * submit. Desktop keeps Enter-to-send. A fine pointer (mouse/trackpad) wins,
 * so a touchscreen laptop with a normal keyboard still sends on Enter.
 */
export function usesVirtualKeyboard(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;

	const coarse = window.matchMedia('(pointer: coarse)').matches;
	const anyFine = window.matchMedia('(any-pointer: fine)').matches;
	const touch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;

	return (coarse || touch) && !anyFine;
}

/**
 * Keep a component's hint text in sync with the current input device. Returns
 * an unsubscribe function, so it can be used directly from `onMount`.
 */
export function watchVirtualKeyboard(onChange: (usesVirtual: boolean) => void): () => void {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};

	const queries = ['(pointer: coarse)', '(any-pointer: fine)'].map((query) =>
		window.matchMedia(query)
	);
	const update = () => onChange(usesVirtualKeyboard());
	update();

	for (const query of queries) query.addEventListener('change', update);
	return () => {
		for (const query of queries) query.removeEventListener('change', update);
	};
}
