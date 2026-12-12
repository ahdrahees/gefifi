import { FirestoreCollection } from '../../data';
import type { Contract, Quote } from '../../interfaces';

type SelectionQuote = Pick<Quote, 'requestId' | 'requestType' | 'status' | 'expertSupplierId'>;
type SelectionContract = Pick<
	Contract,
	'workRequestId' | 'materialRequestId' | 'expertSupplierId' | 'status'
>;

const SELECTED_CONTRACT_STATUSES = new Set(['signed', 'in_progress', 'completed', 'disputed']);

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

const quotesDB = new FirestoreCollection<Quote>('quotes');
const contractsDB = new FirestoreCollection<Contract>('contracts');

/** Loads only the quotes and contracts for one request, then applies the rule. */
export async function isSelectedProvider(
	requestId: string,
	requestType: 'work' | 'material',
	userId: string
): Promise<boolean> {
	const [quoteSnapshot, contractSnapshot] = await Promise.all([
		quotesDB.getCollectionRef().where('requestId', '==', requestId).get(),
		requestType === 'work'
			? contractsDB.getCollectionRef().where('workRequestId', '==', requestId).get()
			: contractsDB.getCollectionRef().where('materialRequestId', '==', requestId).get()
	]);
	return isSelectedProviderFrom(
		requestId,
		requestType,
		userId,
		quoteSnapshot.docs.map((doc) => doc.data() as Quote),
		contractSnapshot.docs.map((doc) => doc.data() as Contract)
	);
}
