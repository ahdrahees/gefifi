import { describe, expect, it } from 'vitest';
import { formatMoney } from './format';

const digits = (value: string) => value.replace(/[^\d.]/g, '');

describe('formatMoney', () => {
	it('formats INR by default without dropping paise', () => {
		expect(formatMoney(145000)).toContain('₹');
		expect(digits(formatMoney(145000))).toBe('145000');
		expect(digits(formatMoney(145000.5))).toBe('145000.5');
	});

	it('formats a quote in its stored currency', () => {
		expect(formatMoney(5000, 'USD')).toContain('$');
		expect(formatMoney(5000, 'USD')).not.toContain('₹');
		expect(formatMoney(5000, 'EUR')).not.toContain('₹');
	});

	it('falls back to INR for an invalid currency code', () => {
		expect(formatMoney(5000, 'not-a-currency')).toContain('₹');
	});

	it('renders a dash for missing values', () => {
		expect(formatMoney(null)).toBe('—');
		expect(formatMoney(undefined)).toBe('—');
	});
});
