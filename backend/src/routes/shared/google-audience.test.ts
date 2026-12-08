import { afterEach, describe, expect, test } from 'bun:test';
import { getGoogleAudiences, resolveGoogleAudiences } from './google-audience';

describe('resolveGoogleAudiences', () => {
	test('returns an empty list when nothing is configured', () => {
		expect(resolveGoogleAudiences(undefined, undefined)).toEqual([]);
		expect(resolveGoogleAudiences(null, '')).toEqual([]);
		expect(resolveGoogleAudiences('   ', '\n\t, ,')).toEqual([]);
	});

	test('accepts a single client', () => {
		expect(resolveGoogleAudiences('client-a', undefined)).toEqual(['client-a']);
	});

	test('trims whitespace and newlines from every entry', () => {
		expect(resolveGoogleAudiences(' client-a\n', ' client-b ,\n client-c ')).toEqual([
			'client-a',
			'client-b',
			'client-c'
		]);
	});

	test('accepts a comma-separated primary value as well', () => {
		expect(resolveGoogleAudiences('client-a, client-b', 'client-c')).toEqual([
			'client-a',
			'client-b',
			'client-c'
		]);
	});

	test('ignores empty entries', () => {
		expect(resolveGoogleAudiences('client-a', ',client-b,, ,client-c,')).toEqual([
			'client-a',
			'client-b',
			'client-c'
		]);
	});

	test('de-duplicates while preserving order', () => {
		expect(
			resolveGoogleAudiences(
				'client-a',
				'client-b,client-a, client-c,client-b',
				'client-c',
				'client-d'
			)
		).toEqual(['client-a', 'client-b', 'client-c', 'client-d']);
	});

	test('handles many clients', () => {
		const extras = Array.from({ length: 50 }, (_, index) => `client-${index}`).join(',');
		expect(resolveGoogleAudiences('primary', extras)).toHaveLength(51);
	});
});

describe('getGoogleAudiences', () => {
	const originalPrimary = process.env.GOOGLE_CLIENT_ID;
	const originalExtras = process.env.GOOGLE_CLIENT_IDS;

	afterEach(() => {
		if (originalPrimary === undefined) delete process.env.GOOGLE_CLIENT_ID;
		else process.env.GOOGLE_CLIENT_ID = originalPrimary;

		if (originalExtras === undefined) delete process.env.GOOGLE_CLIENT_IDS;
		else process.env.GOOGLE_CLIENT_IDS = originalExtras;
	});

	test('reads both environment variables at call time', () => {
		process.env.GOOGLE_CLIENT_ID = 'primary';
		process.env.GOOGLE_CLIENT_IDS = ' extra-a , extra-b \n';

		expect(getGoogleAudiences()).toEqual(['primary', 'extra-a', 'extra-b']);

		// A later change must be visible without reloading the module.
		process.env.GOOGLE_CLIENT_ID = 'primary-2';
		delete process.env.GOOGLE_CLIENT_IDS;
		expect(getGoogleAudiences()).toEqual(['primary-2']);
	});

	test('does not require either variable', () => {
		delete process.env.GOOGLE_CLIENT_ID;
		delete process.env.GOOGLE_CLIENT_IDS;
		expect(getGoogleAudiences()).toEqual([]);
	});
});
