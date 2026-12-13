import { describe, expect, it } from 'vitest';
import { coarseLocation } from './location';

describe('coarseLocation', () => {
	it('keeps a bare two-part locality', () => {
		expect(coarseLocation('Koramangala, Bengaluru')).toBe('Bengaluru');
		expect(coarseLocation('Koramangala, New Delhi')).toBe('New Delhi');
		expect(coarseLocation('Koramangala, HSR Layout')).toBe('HSR Layout');
		expect(coarseLocation('Whitefield, Bengaluru, India')).toBe('Bengaluru');
		expect(coarseLocation('Koramangala, India')).toBe('');
		expect(coarseLocation('12 Main St, Koramangala, Bengaluru')).toBe('');
	});

	it('never falls back to a street-level segment', () => {
		expect(coarseLocation('Near park, 12 Main Street Apt 4 Bengaluru')).toBe('');
		expect(coarseLocation('Whitefield, Bengaluru, Sobha Dream Acres')).toBe('');
		expect(coarseLocation('Whitefield, Sobha Dream Acres')).toBe('');
		expect(coarseLocation('Rear entrance, 12 Main Street')).toBe('');
		expect(coarseLocation('Main gate, 12 Main Street')).toBe('');
		expect(coarseLocation('Koramangala, Bengaluru 560034')).toBe('');
	});

	it('rejects single-segment addresses and street detail words', () => {
		expect(coarseLocation('12 Main Street Apt 4 Bengaluru')).toBe('');
		expect(coarseLocation('Near park, Prestige Apartments')).toBe('');
		expect(coarseLocation('Gate 2, MG Road')).toBe('');
	});

	it('handles empty and whitespace-only values', () => {
		expect(coarseLocation(undefined)).toBe('');
		expect(coarseLocation('')).toBe('');
		expect(coarseLocation('   ')).toBe('');
	});
});
