import type { Contract, Quote } from '$lib/types';

export type RequestType = 'work' | 'material';

export type StatusAction = {
	value: string;
	label: string;
	description: string;
	destructive?: boolean;
};

type QuoteSelection = Pick<Quote, 'status' | 'expertSupplierId'>;
type ContractSelection = Pick<Contract, 'status' | 'expertSupplierId'>;

const SELECTED_CONTRACT_STATUSES = new Set(['signed', 'in_progress', 'completed', 'disputed']);

/** The accepted quote owner wins; otherwise use the signed-contract provider. */
export function selectedProviderId(
	quotes: readonly QuoteSelection[],
	contract: ContractSelection | null
): string | undefined {
	const accepted = quotes.find((quote) => quote.status === 'accepted')?.expertSupplierId;
	if (accepted) return accepted;
	if (contract && SELECTED_CONTRACT_STATUSES.has(contract.status)) {
		return contract.expertSupplierId;
	}
	return undefined;
}

/**
 * Builds the status actions a user may take. Provider actions require the user
 * to be the selected provider; association alone is not enough.
 */
export function buildStatusActions(input: {
	requestType: RequestType | null;
	status: string;
	userType: string | undefined;
	userId: string | undefined;
	selectedProviderId: string | undefined;
}): StatusAction[] {
	const { requestType, status, userType, userId, selectedProviderId: selectedId } = input;
	if (!requestType || !userType) return [];

	const actions: StatusAction[] = [];
	const add = (action: StatusAction) => {
		if (!actions.some((candidate) => candidate.value === action.value)) {
			actions.push(action);
		}
	};

	if (requestType === 'work') {
		if (userType === 'customer') {
			if (['open', 'in_discussion', 'awaiting_quotes'].includes(status)) {
				add({
					value: 'cancelled',
					label: 'Cancel request',
					description: 'This closes the request and stops new quotes. It cannot be undone.',
					destructive: true
				});
			}
			if (status === 'in_progress') {
				add({
					value: 'completed',
					label: 'Accept completion',
					description: 'This marks the work as completed and closes the active request.'
				});
				add({
					value: 'disputed',
					label: 'Report an issue',
					description: 'This pauses completion and marks the request as disputed.'
				});
			}
		}

		if (userType === 'expert' && selectedId === userId) {
			if (status === 'contracted') {
				add({
					value: 'in_progress',
					label: 'Start work',
					description: 'This tells the customer that work has started.'
				});
			}
			if (status === 'in_progress') {
				add({
					value: 'completed',
					label: 'Mark work completed',
					description: 'This asks the customer to review and accept the completed work.'
				});
				add({
					value: 'disputed',
					label: 'Report an issue',
					description: 'This pauses completion and marks the request as disputed.'
				});
			}
		}
	}

	if (requestType === 'material') {
		if (userType === 'customer') {
			if (['open', 'quoting', 'contracted'].includes(status)) {
				add({
					value: 'cancelled',
					label: 'Cancel request',
					description: 'This closes the material request and stops further quotes or delivery.'
				});
			}
			if (status === 'contracted') {
				add({
					value: 'completed',
					label: 'Mark received',
					description: 'This marks the materials as received and completes the request.'
				});
			}
		}

		if (userType === 'supplier' && selectedId === userId) {
			if (status === 'ordered') {
				add({
					value: 'contracted',
					label: 'Accept order',
					description: 'This confirms that you will fulfil the material order.'
				});
			}
			if (status === 'contracted') {
				add({
					value: 'completed',
					label: 'Mark delivered',
					description: 'This marks the order as delivered and asks the customer to confirm.'
				});
				add({
					value: 'cancelled',
					label: 'Cancel order',
					description: 'This closes the material request and stops delivery.'
				});
			}
		}
	}

	return actions;
}
