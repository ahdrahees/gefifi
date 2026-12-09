import { describe, expect, test } from 'bun:test';
import type { MaterialRequest, WorkRequest } from '../interfaces';
import { canViewWorkRequest } from './work-requests';
import { canViewMaterialRequest } from './material-requests';

const customerId = 'customer-1';
const expertId = 'expert-1';
const supplierId = 'supplier-1';

function workRequest(overrides: Partial<WorkRequest> = {}): WorkRequest {
	return {
		id: 'work-1',
		customerId,
		title: 'Bathroom waterproofing',
		description: 'Leak under the sink',
		images: [],
		location: 'HSR Layout',
		status: 'open',
		createdAt: '2026-12-01T00:00:00.000Z',
		updatedAt: '2026-12-01T00:00:00.000Z',
		...overrides
	};
}

function materialRequest(overrides: Partial<MaterialRequest> = {}): MaterialRequest {
	return {
		id: 'material-1',
		customerId,
		title: 'Cement and steel',
		description: '50 bags of OPC',
		deliveryLocation: 'HSR Layout',
		items: [{ itemName: 'OPC 53 grade', quantity: '50 bags' }],
		status: 'open',
		createdAt: '2026-12-01T00:00:00.000Z',
		updatedAt: '2026-12-01T00:00:00.000Z',
		...overrides
	};
}

describe('canViewWorkRequest', () => {
	test('experts can discover open, in discussion, and awaiting quotes requests', () => {
		const expert = { id: expertId, userType: 'expert' as const };

		for (const status of ['open', 'in_discussion', 'awaiting_quotes'] as const) {
			expect(canViewWorkRequest(workRequest({ status }), expert)).toBe(true);
		}
	});

	test('experts cannot discover contracted requests without interest or an invite', () => {
		const expert = { id: expertId, userType: 'expert' as const };

		expect(canViewWorkRequest(workRequest({ status: 'contracted' }), expert)).toBe(false);
	});

	test('experts keep access to requests they are interested in or invited to', () => {
		const expert = { id: expertId, userType: 'expert' as const };

		expect(
			canViewWorkRequest(
				workRequest({ status: 'contracted', interestedExperts: [expertId] }),
				expert
			)
		).toBe(true);
		expect(
			canViewWorkRequest(workRequest({ status: 'in_progress', invitedExperts: [expertId] }), expert)
		).toBe(true);
	});

	test('suppliers only get read-only access to open work requests', () => {
		const supplier = { id: supplierId, userType: 'supplier' as const };

		expect(canViewWorkRequest(workRequest({ status: 'open' }), supplier)).toBe(true);
		expect(canViewWorkRequest(workRequest({ status: 'in_discussion' }), supplier)).toBe(false);
		expect(canViewWorkRequest(workRequest({ status: 'awaiting_quotes' }), supplier)).toBe(false);
	});

	test('customers only see their own work requests', () => {
		const owner = { id: customerId, userType: 'customer' as const };
		const otherCustomer = { id: 'customer-2', userType: 'customer' as const };

		expect(canViewWorkRequest(workRequest(), owner)).toBe(true);
		expect(canViewWorkRequest(workRequest(), otherCustomer)).toBe(false);
	});
});

describe('canViewMaterialRequest', () => {
	test('suppliers can discover open and quoting material requests', () => {
		const supplier = { id: supplierId, userType: 'supplier' as const };

		expect(canViewMaterialRequest(materialRequest({ status: 'open' }), supplier)).toBe(true);
		expect(canViewMaterialRequest(materialRequest({ status: 'quoting' }), supplier)).toBe(true);
		expect(canViewMaterialRequest(materialRequest({ status: 'ordered' }), supplier)).toBe(false);
	});

	test('experts only get read-only access to open material requests', () => {
		const expert = { id: expertId, userType: 'expert' as const };

		expect(canViewMaterialRequest(materialRequest({ status: 'open' }), expert)).toBe(true);
		expect(canViewMaterialRequest(materialRequest({ status: 'quoting' }), expert)).toBe(false);
	});

	test('suppliers keep access to requests they are interested in or invited to', () => {
		const supplier = { id: supplierId, userType: 'supplier' as const };

		expect(
			canViewMaterialRequest(
				materialRequest({ status: 'ordered', interestedSuppliers: [supplierId] }),
				supplier
			)
		).toBe(true);
		expect(
			canViewMaterialRequest(
				materialRequest({ status: 'completed', invitedSuppliers: [supplierId] }),
				supplier
			)
		).toBe(true);
	});

	test('customers only see their own material requests', () => {
		const owner = { id: customerId, userType: 'customer' as const };
		const otherCustomer = { id: 'customer-2', userType: 'customer' as const };

		expect(canViewMaterialRequest(materialRequest(), owner)).toBe(true);
		expect(canViewMaterialRequest(materialRequest(), otherCustomer)).toBe(false);
	});
});
