import { describe, expect, it } from 'vitest';
import { safeUrl } from './safeUrl';

describe('safeUrl', () => {
	it('allows http, https, blob, and storage-relative paths', () => {
		expect(safeUrl('https://storage.example/file.pdf')).toBe('https://storage.example/file.pdf');
		expect(safeUrl('http://localhost:3000/file.pdf')).toBe('http://localhost:3000/file.pdf');
		expect(safeUrl('blob:https://app.example/123')).toBe('blob:https://app.example/123');
		expect(safeUrl('/uploads/file.pdf')).toBe('/uploads/file.pdf');
		expect(safeUrl('uploads/file.pdf')).toBe('uploads/file.pdf');
	});

	it('rejects script and data schemes', () => {
		expect(safeUrl('javascript:alert(1)')).toBeNull();
		expect(safeUrl('JavaScript:alert(1)')).toBeNull();
		expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
		expect(safeUrl('vbscript:msgbox(1)')).toBeNull();
		expect(safeUrl('//evil.example/file.pdf')).toBeNull();
	});

	it('rejects empty values', () => {
		expect(safeUrl(null)).toBeNull();
		expect(safeUrl(undefined)).toBeNull();
		expect(safeUrl('   ')).toBeNull();
	});
});
