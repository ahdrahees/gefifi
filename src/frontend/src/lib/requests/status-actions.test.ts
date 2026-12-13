import { describe, expect, it } from 'vitest';
import { buildStatusActions, selectedProviderId } from './status-actions';

const acceptedQuote = (expertSupplierId: string) => ({
	status: 'accepted' as const,
	expertSupplierId
});
const contract = (status: 'draft' | 'signed' | 'cancelled', expertSupplierId: string) => ({
	status,
	expertSupplierId
});

describe('selectedProviderId', () => {
	it('uses the accepted quote owner', () => {
		expect(selectedProviderId([acceptedQuote('expert-1')], contract('signed', 'expert-2'))).toBe(
			'expert-1'
		);
	});

	it('falls back to the signed-contract provider', () => {
		expect(selectedProviderId([], contract('signed', 'expert-2'))).toBe('expert-2');
	});

	it('does not select a draft or cancelled contract provider', () => {
		expect(selectedProviderId([], contract('draft', 'expert-2'))).toBeUndefined();
		expect(selectedProviderId([], contract('cancelled', 'expert-2'))).toBeUndefined();
	});

	it('does not select a provider from association alone', () => {
		expect(selectedProviderId([], null)).toBeUndefined();
	});
});

describe('buildStatusActions', () => {
	const actionsFor = (overrides: Partial<Parameters<typeof buildStatusActions>[0]> = {}) =>
		buildStatusActions({
			requestType: 'work',
			status: 'contracted',
			userType: 'expert',
			userId: 'expert-1',
			selectedProviderId: 'expert-1',
			...overrides
		});

	it('shows Start work to the expert on a signed contract', () => {
		const actions = actionsFor();
		expect(actions).toContainEqual(
			expect.objectContaining({ value: 'in_progress', label: 'Start work' })
		);
	});

	it('hides provider actions from an associated but unselected expert', () => {
		expect(actionsFor({ selectedProviderId: undefined })).toEqual([]);
		expect(actionsFor({ selectedProviderId: 'expert-2' })).toEqual([]);
	});

	it('shows delivery actions to the selected material supplier', () => {
		const actions = buildStatusActions({
			requestType: 'material',
			status: 'contracted',
			userType: 'supplier',
			userId: 'supplier-1',
			selectedProviderId: 'supplier-1'
		});
		expect(actions.map((action) => action.value)).toEqual(['completed', 'cancelled']);
	});

	it('keeps customer actions independent of provider selection', () => {
		const actions = buildStatusActions({
			requestType: 'work',
			status: 'in_progress',
			userType: 'customer',
			userId: 'customer-1',
			selectedProviderId: 'expert-1'
		});
		expect(actions.map((action) => action.value)).toEqual(['completed', 'disputed']);
	});
});
