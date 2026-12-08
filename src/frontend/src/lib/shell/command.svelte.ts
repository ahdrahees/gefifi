/** Shell-level overlay state that more than one component needs to open. */
export const shellUi = $state({
	commandOpen: false
});

export function openCommandPalette(): void {
	shellUi.commandOpen = true;
}

export function closeCommandPalette(): void {
	shellUi.commandOpen = false;
}
