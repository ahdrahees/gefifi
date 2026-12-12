// Street-level words that should never be shown as a coarse locality.
const STREET_DETAIL =
	/\b(street|road|avenue|lane|drive|court|place|block|plot|flats?|apartments?|floor|buildings?|bungalows?|houses?|near|opposite|behind|beside|acres?|layout|enclave|residency|residences|society|complex|villas?|heights|greens|gardens?|estates?|homes?|towers?|resorts?)\b/i;

/**
 * Returns a coarse locality for providers who have not been invited yet.
 *
 * The request forms accept free text, so a comma is not proof that the final
 * segment is a city. Only accept a bare, street-detail-free segment; otherwise
 * callers fall back to "Location shared after interest".
 */
export function coarseLocation(value: string | undefined): string {
	const trimmed = value?.trim() ?? '';
	if (!trimmed) return '';

	const parts = trimmed
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);
	// A third segment is usually a building, society, or landmark rather than
	// a verified city. Only the two-part "address, locality" form is safe.
	if (parts.length !== 2) return '';

	const candidate = parts[parts.length - 1];
	if (candidate.length < 2 || candidate.length > 40) return '';
	if (/\d/.test(candidate)) return '';
	if (STREET_DETAIL.test(candidate)) return '';

	return /^[A-Za-z][A-Za-z .'-]*$/.test(candidate) ? candidate : '';
}
