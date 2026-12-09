/**
 * One-tab handoff for an agent request draft.
 *
 * The approval card writes `{ action, payload }` to sessionStorage, then
 * navigates to `/requests/new?type=…&approvalId=…`. The form reads the draft
 * once. A draft is never a source of truth: the human edits the fields and
 * confirms through the normal create route, so a missing or malformed draft
 * simply falls back to a blank form.
 */

export type RequestDraftAction = 'work_request' | 'material_request';

export interface RequestDraft {
	action: RequestDraftAction;
	payload: Record<string, unknown>;
}

/** Drafts are short-lived; a stale tab should start from a blank form. */
export const REQUEST_DRAFT_TTL_MS = 30 * 60 * 1000;

const STORAGE_PREFIX = 'gefifi:request-draft:';

interface StoredDraft {
	savedAt: number;
	draft: RequestDraft;
}

function getSessionStorage(): Storage | null {
	try {
		if (typeof window === 'undefined') return null;
		return window.sessionStorage;
	} catch {
		// Storage can be blocked by privacy settings or an iframe policy.
		return null;
	}
}

function storageKey(approvalId: string): string {
	return `${STORAGE_PREFIX}${approvalId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRequestDraft(value: unknown): value is RequestDraft {
	if (!isRecord(value)) return false;
	const action = value.action;
	if (action !== 'work_request' && action !== 'material_request') return false;
	return isRecord(value.payload);
}

/**
 * Persist a draft for one approval id. Best-effort: a blocked or full
 * sessionStorage must not prevent the card from navigating to the form.
 */
export function saveRequestDraft(approvalId: string, draft: RequestDraft): void {
	if (!approvalId || !isRequestDraft(draft)) return;

	const storage = getSessionStorage();
	if (!storage) return;

	const stored: StoredDraft = { savedAt: Date.now(), draft };
	try {
		storage.setItem(storageKey(approvalId), JSON.stringify(stored));
	} catch {
		// The form still opens; it will show a blank request.
	}
}

/**
 * Read and remove a draft. Expired, malformed or missing drafts return `null`
 * and are cleared so a later open cannot reuse them by accident.
 */
export function takeRequestDraft(approvalId: string): RequestDraft | null {
	if (!approvalId) return null;

	const storage = getSessionStorage();
	if (!storage) return null;

	const key = storageKey(approvalId);
	let raw: string | null = null;
	try {
		raw = storage.getItem(key);
	} catch {
		return null;
	}
	if (!raw) return null;

	// A handoff is one-time, whether or not the stored value is usable.
	try {
		storage.removeItem(key);
	} catch {
		// Ignore storage failures; the draft is still validated below.
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(parsed)) return null;

	const { savedAt, draft } = parsed as Partial<StoredDraft>;
	if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null;

	const age = Date.now() - savedAt;
	// Reject future timestamps beyond a small clock-skew allowance.
	if (age < -60_000 || age > REQUEST_DRAFT_TTL_MS) return null;

	return isRequestDraft(draft) ? draft : null;
}
