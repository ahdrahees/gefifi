/**
 * Accept only URLs that cannot execute script when used in an href/src.
 *
 * Stored file paths are user-controlled. Relative storage paths and absolute
 * http(s) URLs are allowed; javascript:, data:, and every other scheme are not.
 */
export function safeUrl(value: string | null | undefined): string | null {
	if (!value) return null;
	const url = value.trim();
	if (!url) return null;
	if (/^(https?:|blob:)/i.test(url)) return url;
	if (/^\/(?!\/)/.test(url)) return url;
	if (!url.includes(':') && /^[\w.-]+(\/|$)/.test(url)) return url;
	return null;
}
