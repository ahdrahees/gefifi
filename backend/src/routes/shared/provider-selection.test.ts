import { describe, expect, test } from 'bun:test';
import { isSelectedProvider, isSelectedProviderFrom } from './provider-selection';

const quote = (
	requestId: string,
	status: 'accepted' | 'submitted',
	expertSupplierId: string,
	requestType: 'work' | 'material' = 'work'
) => ({ requestId, requestType, status, expertSupplierId });

const contract = (
	requestId: string,
	status: 'draft' | 'awaiting_signatures' | 'signed' | 'cancelled',
	expertSupplierId: string,
	requestType: 'work' | 'material' = 'work'
) => ({
	workRequestId: requestType === 'work' ? requestId : undefined,
	materialRequestId: requestType === 'material' ? requestId : undefined,
	status,
	expertSupplierId
});

describe('isSelectedProviderFrom', () => {
	test('allows the expert on a signed contract when no quote was accepted', () => {
		expect(
			isSelectedProviderFrom(
				'wr-1',
				'work',
				'expert-1',
				[],
				[contract('wr-1', 'signed', 'expert-1')]
			)
		).toBe(true);
	});

	test('denies a provider who is only associated with the request', () => {
		expect(isSelectedProviderFrom('wr-1', 'work', 'expert-1', [], [])).toBe(false);
	});

	test('denies a draft contract and a cancelled contract', () => {
		expect(
			isSelectedProviderFrom(
				'wr-1',
				'work',
				'expert-1',
				[],
				[contract('wr-1', 'draft', 'expert-1')]
			)
		).toBe(false);
		expect(
			isSelectedProviderFrom(
				'wr-1',
				'work',
				'expert-1',
				[],
				[contract('wr-1', 'cancelled', 'expert-1')]
			)
		).toBe(false);
	});

	test('lets the accepted quote take precedence over another signed contract', () => {
		expect(
			isSelectedProviderFrom(
				'wr-1',
				'work',
				'expert-2',
				[quote('wr-1', 'accepted', 'expert-1')],
				[contract('wr-1', 'signed', 'expert-2')]
			)
		).toBe(false);
		expect(
			isSelectedProviderFrom(
				'wr-1',
				'work',
				'expert-1',
				[quote('wr-1', 'accepted', 'expert-1')],
				[contract('wr-1', 'signed', 'expert-2')]
			)
		).toBe(true);
	});

	test('ignores a signed contract for a different request', () => {
		expect(
			isSelectedProviderFrom(
				'wr-1',
				'work',
				'expert-1',
				[],
				[contract('wr-2', 'signed', 'expert-1')]
			)
		).toBe(false);
	});

	test('applies the same rule to material contracts', () => {
		expect(
			isSelectedProviderFrom(
				'mr-1',
				'material',
				'supplier-1',
				[],
				[contract('mr-1', 'signed', 'supplier-1', 'material')]
			)
		).toBe(true);
		expect(
			isSelectedProviderFrom(
				'mr-1',
				'material',
				'supplier-2',
				[quote('mr-1', 'accepted', 'supplier-1', 'material')],
				[contract('mr-1', 'signed', 'supplier-2', 'material')]
			)
		).toBe(false);
	});
});


function fakeStore(documents: unknown[], queried: string[]) {
	return {
		getCollectionRef: () => ({
			where: (field: string, _operator: string, value: string) => {
				queried.push(`${field}=${value}`);
				return {
					get: async () => ({ docs: documents.map((data) => ({ data: () => data })) })
				};
			}
		})
	};
}

describe('isSelectedProvider loader', () => {
	test('queries and selects the accepted quote owner for a work request', async () => {
		const queried: string[] = [];
		const selected = await isSelectedProvider('wr-1', 'work', 'expert-1', {
			quotes: fakeStore([quote('wr-1', 'accepted', 'expert-1')], queried),
			contracts: fakeStore([], queried)
		});
		expect(selected).toBe(true);
		expect(queried).toContain('requestId=wr-1');
		expect(queried).toContain('workRequestId=wr-1');
	});

	test('queries material contracts by materialRequestId', async () => {
		const queried: string[] = [];
		const selected = await isSelectedProvider('mr-1', 'material', 'supplier-1', {
			quotes: fakeStore([], queried),
			contracts: fakeStore(
				[contract('mr-1', 'signed', 'supplier-1', 'material')],
				queried
			)
		});
		expect(selected).toBe(true);
		expect(queried).toContain('materialRequestId=mr-1');
	});

	test('denies association-only providers with no quote or contract', async () => {
		const queried: string[] = [];
		const selected = await isSelectedProvider('wr-1', 'work', 'expert-1', {
			quotes: fakeStore([], queried),
			contracts: fakeStore([], queried)
		});
		expect(selected).toBe(false);
	});
});
