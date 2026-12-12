import { contractsDB, quotesDB } from '../../data';
import type { Contract, Quote } from '../../interfaces';

type SelectionQuote = Pick<Quote, 'requestId' | 'requestType' | 'status' | 'expertSupplierId'>;
type SelectionContract = Pick<
	Contract,
	'workRequestId' | 'materialRequestId' | 'expertSupplierId' | 'status'
>;

const SELECTED_CONTRACT_STATUSES = new Set(['signed', 'in_progress', 'completed', 'disputed']);

type SelectionSnapshot = { docs: Array<{ data: () => unknown }> };
type SelectionStore = {
	getCollectionRef: () => {
		where: (
			field: string,
			operator: string,
			value: string
		) => { get: () => Promise<SelectionSnapshot> };
	};
};
type SelectionStores = { quotes: SelectionStore; contracts: SelectionStore };

const defaultSelectionStores: SelectionStores = {
	quotes: quotesDB as unknown as SelectionStore,
	contracts: contractsDB as unknown as SelectionStore
};

/**
 * The accepted quote owner wins. When the request was contracted without an
 * accepted quote, only the provider on its signed contract is selected;
 * interest or association alone never grants provider actions.
 */
export function isSelectedProviderFrom(
	requestId: string,
	requestType: 'work' | 'material',
	userId: string,
	quotes: readonly SelectionQuote[],
	contracts: readonly SelectionContract[]
): boolean {
	const acceptedQuote = quotes.find(
		(quote) =>
			quote.requestId === requestId &&
			quote.requestType === requestType &&
			quote.status === 'accepted'
	);
	if (acceptedQuote) return acceptedQuote.expertSupplierId === userId;

	return contracts.some((contract) => {
		const linkedRequestId =
			requestType === 'work' ? contract.workRequestId : contract.materialRequestId;
		return (
			linkedRequestId === requestId &&
			contract.expertSupplierId === userId &&
			SELECTED_CONTRACT_STATUSES.has(contract.status)
		);
	});
}

/** Loads only the quotes and contracts for one request, then applies the rule. */
export async function isSelectedProvider(
	requestId: string,
	requestType: 'work' | 'material',
	userId: string,
	stores: SelectionStores = defaultSelectionStores
): Promise<boolean> {
	const [quoteSnapshot, contractSnapshot] = await Promise.all([
		stores.quotes.getCollectionRef().where('requestId', '==', requestId).get(),
		requestType === 'work'
			? stores.contracts.getCollectionRef().where('workRequestId', '==', requestId).get()
			: stores.contracts.getCollectionRef().where('materialRequestId', '==', requestId).get()
	]);
	return isSelectedProviderFrom(
		requestId,
		requestType,
		userId,
		quoteSnapshot.docs.map((doc) => doc.data() as Quote),
		contractSnapshot.docs.map((doc) => doc.data() as Contract)
	);
}
