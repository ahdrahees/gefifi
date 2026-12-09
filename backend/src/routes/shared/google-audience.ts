// Google ID tokens are audience-bound. The marketing frontend and the
// local/QA frontend use different OAuth web clients, so the backend can accept
// more than one audience.

/**
 * Resolve the Google OAuth client IDs accepted by the backend.
 *
 * Each source may itself be a comma-separated list. Values are trimmed (so
 * stray whitespace or newlines from `.env` files are ignored), empty entries
 * are dropped, and duplicates are removed while preserving order. The first
 * entry is the primary audience.
 */
export const resolveGoogleAudiences = (...sources: Array<string | null | undefined>): string[] => {
	const audiences: string[] = [];
	const seen = new Set<string>();

	for (const source of sources) {
		if (!source) continue;

		for (const candidate of source.split(',')) {
			const audience = candidate.trim();
			if (!audience || seen.has(audience)) continue;
			seen.add(audience);
			audiences.push(audience);
		}
	}

	return audiences;
};

/**
 * Read the configured audiences at call time rather than at module load. This
 * keeps the route correct regardless of when dotenv is initialized or how
 * imports are ordered.
 */
export const getGoogleAudiences = (): string[] =>
	resolveGoogleAudiences(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_IDS);
