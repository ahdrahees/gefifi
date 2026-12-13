import { describe, expect, test } from 'bun:test';
import { canTransitionQuoteStatus, parseQuoteAmount, parseQuoteValidityDays } from './quotes';

describe('quote status transitions', () => {
	test('allows the normal customer decision path', () => {
		expect(canTransitionQuoteStatus('submitted', 'under_review')).toBe(true);
		expect(canTransitionQuoteStatus('submitted', 'accepted')).toBe(true);
		expect(canTransitionQuoteStatus('submitted', 'rejected')).toBe(true);
		expect(canTransitionQuoteStatus('under_review', 'accepted')).toBe(true);
		expect(canTransitionQuoteStatus('under_review', 'rejected')).toBe(true);
	});

	test('keeps accepted, rejected, expired, and revised quotes terminal', () => {
		expect(canTransitionQuoteStatus('accepted', 'submitted')).toBe(false);
		expect(canTransitionQuoteStatus('accepted', 'under_review')).toBe(false);
		expect(canTransitionQuoteStatus('accepted', 'rejected')).toBe(false);
		expect(canTransitionQuoteStatus('rejected', 'accepted')).toBe(false);
		expect(canTransitionQuoteStatus('rejected', 'submitted')).toBe(false);
		expect(canTransitionQuoteStatus('expired', 'submitted')).toBe(false);
		expect(canTransitionQuoteStatus('revised', 'submitted')).toBe(false);
	});

	test('only allows an idempotent accepted retry, never a new acceptance path', () => {
		expect(canTransitionQuoteStatus('accepted', 'accepted')).toBe(true);
	});
});

describe('quote amount validation', () => {
	test('treats missing and empty values as absent', () => {
		expect(parseQuoteAmount(undefined)).toBeUndefined();
		expect(parseQuoteAmount(null)).toBeUndefined();
		expect(parseQuoteAmount('')).toBeUndefined();
	});

	test('accepts zero and positive finite amounts', () => {
		expect(parseQuoteAmount(0)).toBe(0);
		expect(parseQuoteAmount('1250.50')).toBe(1250.5);
	});

	test('rejects negative, non-numeric, boolean, and non-finite amounts', () => {
		expect(parseQuoteAmount(-1)).toBeNull();
		expect(parseQuoteAmount('abc')).toBeNull();
		expect(parseQuoteAmount(true)).toBeNull();
		expect(parseQuoteAmount(Number.POSITIVE_INFINITY)).toBeNull();
	});
});

describe('quote validity validation', () => {
	test('treats missing values as absent', () => {
		expect(parseQuoteValidityDays(undefined)).toBeUndefined();
		expect(parseQuoteValidityDays('')).toBeUndefined();
	});

	test('accepts positive whole days', () => {
		expect(parseQuoteValidityDays('30')).toBe(30);
		expect(parseQuoteValidityDays(1)).toBe(1);
	});

	test('rejects zero, fractional, huge, boolean, and non-numeric values', () => {
		expect(parseQuoteValidityDays('0')).toBeNull();
		expect(parseQuoteValidityDays('1.5')).toBeNull();
		expect(parseQuoteValidityDays('-3')).toBeNull();
		expect(parseQuoteValidityDays('100000001')).toBeNull();
		expect(parseQuoteValidityDays(true)).toBeNull();
		expect(parseQuoteValidityDays('abc')).toBeNull();
	});
});
