/**
 * Serialize async work by key within this process.
 *
 * The demo backend runs as a single Cloud Run instance, so this closes the
 * check-then-create windows in quote acceptance and contract drafts. If the
 * service is ever scaled horizontally, replace these guards with Firestore
 * transactions or a leased lock document.
 */
const tails = new Map<string, Promise<void>>();

export async function acquireKeyLock(key: string): Promise<() => void> {
	const previous = tails.get(key) ?? Promise.resolve();
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const tail = previous.then(() => gate);
	tails.set(key, tail);

	await previous;

	let released = false;
	return () => {
		if (released) return;
		released = true;
		release();
		if (tails.get(key) === tail) tails.delete(key);
	};
}
