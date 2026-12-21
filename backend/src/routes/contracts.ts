import { Router, Request, Response } from 'express';
import { FirestoreCollection, getFirestoreClient } from '../data';
import { agentApprovalsDB, quotesDB } from '../data';
import {
	Contract,
	ContractComment,
	Attachment,
	User,
	WorkRequest,
	MaterialRequest,
	Quote
} from '../interfaces';
import { authenticateToken, AuthenticatedRequest, JwtPayload } from '../auth';
import { uploadEntityAttachment } from '../file-storage';
import { sendSystemMessage } from './shared/system-messages';
import { attachmentUpload } from './shared/middleware';
import crypto from 'crypto';

// Initialize databases
const contractsDB = new FirestoreCollection<Contract>('contracts');
const usersDB = new FirestoreCollection<User>('users');
const workRequestsDB = new FirestoreCollection<WorkRequest>('workRequests');
const materialRequestsDB = new FirestoreCollection<MaterialRequest>('materialRequests');

const router = Router();

export function validateContractTerms(body: {
	totalAmount?: unknown;
	advanceAmount?: unknown;
	startDate?: unknown;
	expectedCompletionDate?: unknown;
	contractDate?: unknown;
}): string | null {
	const toNumber = (value: unknown): number | null => {
		if (typeof value === 'number') return Number.isFinite(value) ? value : null;
		if (typeof value === 'string' && value.trim() !== '') {
			const parsed = Number(value);
			return Number.isFinite(parsed) ? parsed : null;
		}
		return null;
	};

	const total = toNumber(body.totalAmount);
	const advance = toNumber(body.advanceAmount);

	if (body.totalAmount !== undefined && body.totalAmount !== null && body.totalAmount !== '') {
		if (total === null || total < 0) {
			return 'Total amount must be a non-negative number.';
		}
	}
	if (
		body.advanceAmount !== undefined &&
		body.advanceAmount !== null &&
		body.advanceAmount !== ''
	) {
		if (advance === null || advance < 0) {
			return 'Advance amount must be a non-negative number.';
		}
		if (total !== null && advance > total) {
			return 'Advance amount cannot be greater than the total amount.';
		}
	}

	const start = body.startDate ? new Date(String(body.startDate)) : null;
	const completion = body.expectedCompletionDate
		? new Date(String(body.expectedCompletionDate))
		: null;
	const contractDate = body.contractDate ? new Date(String(body.contractDate)) : null;

	if (body.startDate && (!start || Number.isNaN(start.getTime()))) {
		return 'Start date must be a valid date.';
	}
	if (body.expectedCompletionDate && (!completion || Number.isNaN(completion.getTime()))) {
		return 'Expected completion date must be a valid date.';
	}
	if (body.contractDate && (!contractDate || Number.isNaN(contractDate.getTime()))) {
		return 'Contract date must be a valid date.';
	}
	if (start && completion && completion.getTime() < start.getTime()) {
		return 'Expected completion date cannot be before the start date.';
	}

	return null;
}

// --- Contract Endpoints ---
router.get('/contracts', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
	try {
		const user = req.user as JwtPayload;
		const contractsRef = contractsDB.getCollectionRef();
		const [customerContracts, providerContracts] = await Promise.all([
			contractsRef.where('customerId', '==', user.id).get(),
			contractsRef.where('expertSupplierId', '==', user.id).get()
		]);
		const contractsById = new Map<string, Contract>();
		for (const doc of [...customerContracts.docs, ...providerContracts.docs]) {
			const contract = doc.data() as Contract;
			contractsById.set(contract.id, contract);
		}
		const userContracts = [...contractsById.values()];
		userContracts.sort(
			(a: Contract, b: Contract) =>
				new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
		);
		res.status(200).json(userContracts);
	} catch (error: unknown) {
		console.error('Error fetching contracts:', error);
		const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
		res.status(500).json({ message: 'Failed to fetch contracts.', error: errorMessage });
	}
});

// --- Get Single Contract by ID ---
router.get(
	'/contracts/:contractId',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const contractId = req.params.contractId;

			if (!contractId) {
				return res.status(400).json({ message: 'Contract ID parameter is required.' });
			}

			const contract = await contractsDB.findById(contractId);
			if (!contract) {
				return res.status(404).json({ message: 'Contract not found.' });
			}

			// Authorization: Ensure the current user is a party to this contract
			if (contract.customerId !== user.id && contract.expertSupplierId !== user.id) {
				return res
					.status(403)
					.json({ message: 'Forbidden. You are not authorized to view this contract.' });
			}

			res.status(200).json(contract);
		} catch (error: unknown) {
			console.error(`Error fetching contract ${req.params.contractId}:`, error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to fetch contract details.', error: errorMessage });
		}
	}
);

router.post('/contracts', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
	try {
		const initiator = req.user as JwtPayload;
		const {
			workRequestId,
			materialRequestId,
			customerId,
			expertSupplierId,
			workDetails,
			agreementSummary,
			contractDate,
			// New optional fields
			totalAmount,
			paymentTerms,
			advanceAmount,
			startDate,
			expectedCompletionDate,
			termsAndConditions,
			warrantyPeriod,
			cancellationPolicy,
			approvalId
		} = req.body;

		const termError = validateContractTerms({
			totalAmount,
			advanceAmount,
			startDate,
			expectedCompletionDate,
			contractDate
		});
		if (termError) {
			return res.status(400).json({ message: termError });
		}

		// --- Validation ---
		if (
			(!workRequestId && !materialRequestId) ||
			(workRequestId && materialRequestId) ||
			!customerId ||
			!expertSupplierId ||
			!workDetails ||
			!agreementSummary
		) {
			return res.status(400).json({
				message:
					'Exactly one of workRequestId or materialRequestId must be provided, along with all other required fields.'
			});
		}

		const requestType = workRequestId ? 'work' : 'material';
		const contractType = requestType === 'work' ? 'expert_contract' : 'material_contract';
		const requestId = workRequestId || materialRequestId;

		// Agent approval cards supply an idempotency key. A retry after a
		// lost response must return the already-created draft instead of
		// creating a second contract.
		if (approvalId !== undefined) {
			if (typeof approvalId !== 'string' || !approvalId) {
				return res.status(400).json({ message: 'approvalId must be a non-empty string.' });
			}
			const approval = await agentApprovalsDB.findById(approvalId);
			if (!approval || approval.userId !== initiator.id || approval.action !== 'contract') {
				return res.status(403).json({ message: 'Invalid approval reference.' });
			}
			const existingSnapshot = await contractsDB
				.getCollectionRef()
				.where('approvalId', '==', approvalId)
				.limit(1)
				.get();
			const existing = existingSnapshot.empty
				? undefined
				: (existingSnapshot.docs[0].data() as Contract);
			if (existing) {
				return res.status(200).json(existing);
			}
		}

		// Validate that the request exists and get request data for participant validation
		let requestData: any = null;
		if (requestType === 'work') {
			const workRequest = await workRequestsDB.findById(requestId);
			if (!workRequest)
				return res.status(404).json({ message: `Work request with ID ${requestId} not found.` });
			if (workRequest.customerId !== customerId) {
				return res.status(400).json({
					message: 'Mismatch: workRequest.customerId does not match provided customerId.'
				});
			}
			// Accepting a quote moves the request to 'contracted' before the
			// contract record exists. Allow that state; the existing active
			// contract check below still prevents duplicates.
			if (
				!['open', 'in_discussion', 'awaiting_quotes', 'contracted'].includes(workRequest.status)
			) {
				return res.status(400).json({
					message: `Work request must be in 'open', 'in_discussion', 'awaiting_quotes', or 'contracted' status to create a contract. Current status: ${workRequest.status}`
				});
			}
			requestData = workRequest;
		} else {
			// requestType === 'material'
			const materialRequest = await materialRequestsDB.findById(requestId);
			if (!materialRequest)
				return res
					.status(404)
					.json({ message: `Material request with ID ${requestId} not found.` });
			if (materialRequest.customerId !== customerId) {
				return res.status(400).json({
					message: 'Mismatch: materialRequest.customerId does not match provided customerId.'
				});
			}
			// Accepting a quote moves the request to 'contracted' before the
			// contract record exists. Allow that state; the existing active
			// contract check below still prevents duplicates.
			if (!['open', 'quoting', 'contracted'].includes(materialRequest.status)) {
				return res.status(400).json({
					message: `Material request must be in 'open', 'quoting', or 'contracted' status to create a contract. Current status: ${materialRequest.status}`
				});
			}
			requestData = materialRequest;
		}

		// Validate users exist and are active
		const customer = await usersDB.findById(customerId);
		const provider = await usersDB.findById(expertSupplierId);
		if (!customer || !customer.isActive)
			return res
				.status(404)
				.json({ message: `Customer with ID ${customerId} not found or inactive.` });
		if (!provider || !provider.isActive)
			return res
				.status(404)
				.json({ message: `Expert/Supplier with ID ${expertSupplierId} not found or inactive.` });
		if (provider.userType !== 'expert' && provider.userType !== 'supplier') {
			return res
				.status(400)
				.json({ message: 'expertSupplierId must belong to an expert or supplier user.' });
		}

		// Enhanced participant validation - check both interested and invited users
		const isProviderEligible = (() => {
			if (requestType === 'work') {
				// For work requests, check if provider is expert and is either interested or invited
				if (provider.userType === 'expert') {
					const interestedExperts = requestData.interestedExperts || [];
					const invitedExperts = requestData.invitedExperts || [];
					return (
						interestedExperts.includes(expertSupplierId) ||
						invitedExperts.includes(expertSupplierId)
					);
				}
				// Suppliers can also work on work requests in some cases
				if (provider.userType === 'supplier') {
					const interestedSuppliers = requestData.interestedSuppliers || [];
					const invitedSuppliers = requestData.invitedSuppliers || [];
					return (
						interestedSuppliers.includes(expertSupplierId) ||
						invitedSuppliers.includes(expertSupplierId)
					);
				}
				return false;
			} else {
				// For material requests, check if provider is supplier and is either interested or invited
				if (provider.userType === 'supplier') {
					const interestedSuppliers = requestData.interestedSuppliers || [];
					const invitedSuppliers = requestData.invitedSuppliers || [];
					return (
						interestedSuppliers.includes(expertSupplierId) ||
						invitedSuppliers.includes(expertSupplierId)
					);
				}
				return false;
			}
		})();

		if (!isProviderEligible) {
			return res.status(403).json({
				message: `The ${provider.userType} must be either interested in or invited to this ${requestType} request to create a contract.`
			});
		}

		// If a quote was accepted, the request is contracted for that provider.
		// A rejected/interested provider must not be able to draft a competing
		// contract and block the accepted provider.
		if (requestData.status === 'contracted') {
			const acceptedQuotesSnapshot = await quotesDB
				.getCollectionRef()
				.where('requestId', '==', requestId)
				.get();
			const acceptedQuote = acceptedQuotesSnapshot.docs
				.map((doc) => doc.data() as Quote)
				.find(
					(quote) =>
						quote.requestId === requestId &&
						quote.requestType === requestType &&
						quote.status === 'accepted'
				);
			if (acceptedQuote && acceptedQuote.expertSupplierId !== expertSupplierId) {
				return res.status(403).json({
					message:
						'This request was contracted with a different provider. The accepted quote provider must create the contract.'
				});
			}
		}

		// Authorization check - contract creator must be either customer or the eligible provider
		if (initiator.id !== customerId && initiator.id !== expertSupplierId) {
			return res.status(403).json({
				message:
					'Forbidden. Contract creator must be the customer or the designated expert/supplier.'
			});
		}

		const now = new Date().toISOString();
		const contractId = approvalId || crypto.randomUUID();

		// Construct contract object with all fields
		const newContract: Partial<Contract> = {
			id: contractId,
			customerId,
			expertSupplierId,
			workDetails,
			agreementSummary,
			contractDate: contractDate || now,
			customerSigned: false,
			expertSupplierSigned: false,
			requestType: requestType,
			contractType: contractType,
			status: 'draft',
			createdAt: now,
			updatedAt: now
		};

		// Add optional financial fields if provided
		if (totalAmount !== undefined) newContract.totalAmount = totalAmount;
		if (paymentTerms) newContract.paymentTerms = paymentTerms;
		if (advanceAmount !== undefined) newContract.advanceAmount = advanceAmount;

		// Add optional timeline fields if provided
		if (startDate) newContract.startDate = startDate;
		if (expectedCompletionDate) newContract.expectedCompletionDate = expectedCompletionDate;

		// Add optional legal fields if provided
		if (termsAndConditions) newContract.termsAndConditions = termsAndConditions;
		if (warrantyPeriod) newContract.warrantyPeriod = warrantyPeriod;
		if (cancellationPolicy) newContract.cancellationPolicy = cancellationPolicy;

		if (workRequestId) newContract.workRequestId = workRequestId;
		if (materialRequestId) newContract.materialRequestId = materialRequestId;
		if (approvalId) newContract.approvalId = approvalId;

		console.log(
			'[POST /api/contracts] Attempting to create contract with data:',
			JSON.stringify(newContract, null, 2)
		);

		// The active-contract check and create must share one datastore
		// transaction. An in-process lock is not enough when Cloud Run scales
		// to more than one instance.
		const requestCollection = requestType === 'work' ? workRequestsDB : materialRequestsDB;

		type ContractOutcome =
			| { kind: 'approval'; contract: Contract }
			| { kind: 'mismatch' }
			| { kind: 'conflict'; contract: Contract }
			| { kind: 'missing' }
			| { kind: 'closed'; status: string }
			| { kind: 'created'; contract: Contract };

		const outcome = await getFirestoreClient().runTransaction(
			async (transaction): Promise<ContractOutcome> => {
				const contractsRef = contractsDB.getCollectionRef();

				// A retry after a lost response must return the existing draft.
				// Reading the deterministic document id also makes concurrent
				// retries serialize instead of racing the query below.
				if (approvalId) {
					const approvalDoc = await transaction.get(contractsDB.getDocumentRef(approvalId));
					if (approvalDoc.exists) {
						return { kind: 'approval', contract: approvalDoc.data() as Contract };
					}
					const approvalSnapshot = await transaction.get(
						contractsRef.where('approvalId', '==', approvalId)
					);
					const existingByApproval = approvalSnapshot.docs
						.map((doc) => doc.data() as Contract)
						.find((contract) => contract.approvalId === approvalId);
					if (existingByApproval) {
						return { kind: 'approval', contract: existingByApproval };
					}
				}

				const requestDoc = await transaction.get(requestCollection.getDocumentRef(requestId));
				if (!requestDoc.exists) return { kind: 'missing' };
				const currentRequest = requestDoc.data() as WorkRequest | MaterialRequest;
				const allowedStatuses =
					requestType === 'work'
						? ['open', 'in_discussion', 'awaiting_quotes', 'contracted']
						: ['open', 'quoting', 'contracted'];
				if (!allowedStatuses.includes(currentRequest.status)) {
					return { kind: 'closed', status: currentRequest.status };
				}

				// The accepted quote owns the award regardless of the request's
				// current status. A customer may reopen a request while the winning
				// quote remains accepted, so checking the status alone is not enough.
				const quoteSnapshot = await transaction.get(
					quotesDB.getCollectionRef().where('requestId', '==', requestId)
				);
				const acceptedQuote = quoteSnapshot.docs
					.map((doc) => doc.data() as Quote)
					.find(
						(quote) =>
							quote.requestId === requestId &&
							quote.requestType === requestType &&
							quote.status === 'accepted'
					);
				if (acceptedQuote && acceptedQuote.expertSupplierId !== expertSupplierId) {
					return { kind: 'mismatch' };
				}

				const requestContractsSnapshot = await transaction.get(
					requestType === 'work'
						? contractsRef.where('workRequestId', '==', requestId)
						: contractsRef.where('materialRequestId', '==', requestId)
				);
				const allContracts = requestContractsSnapshot.docs.map((doc) => doc.data() as Contract);
				const activeContract = allContracts.find(
					(contract) => !['cancelled', 'terminated'].includes(contract.status)
				);
				if (activeContract) {
					transaction.update(requestCollection.getDocumentRef(requestId), {
						activeContractId: activeContract.id,
						updatedAt: now
					});
					return { kind: 'conflict', contract: activeContract };
				}

				// Two concurrent creations can both miss each other in the query
				// above because Firestore queries are not part of the transaction
				// read set for inserts. The request document is, so use its
				// activeContractId as the per-request award lock.
				if (currentRequest.activeContractId) {
					const lockedDoc = await transaction.get(
						contractsDB.getDocumentRef(currentRequest.activeContractId)
					);
					const locked = lockedDoc.data() as Contract | undefined;
					if (locked && !['cancelled', 'terminated'].includes(locked.status)) {
						return { kind: 'conflict', contract: locked };
					}
				}

				transaction.create(contractsDB.getDocumentRef(contractId), newContract as Contract);
				transaction.update(requestCollection.getDocumentRef(requestId), {
					activeContractId: contractId,
					updatedAt: now
				});
				return { kind: 'created', contract: newContract as Contract };
			}
		);

		if (outcome.kind === 'approval') {
			return res.status(200).json(outcome.contract);
		}
		if (outcome.kind === 'missing') {
			return res.status(404).json({ message: `Linked ${requestType} request not found.` });
		}
		if (outcome.kind === 'closed') {
			return res.status(400).json({
				message: `The linked ${requestType} request is in '${outcome.status}' status and cannot accept a new contract.`
			});
		}
		if (outcome.kind === 'mismatch') {
			return res.status(403).json({
				message:
					'This request was contracted with a different provider. The accepted quote provider must create the contract.'
			});
		}
		if (outcome.kind === 'conflict') {
			return res.status(409).json({
				message: `An active contract already exists for this ${requestType} request. Contract ID: ${outcome.contract.id}`
			});
		}
		const draftContract = outcome.contract;

		console.log('[POST /api/contracts] Successfully created contract in DB, ID:', draftContract.id);

		// Send a system message to the chat
		await sendSystemMessage(
			draftContract.customerId,
			draftContract.expertSupplierId,
			`A new contract draft (ID: ${draftContract.id.substring(
				0,
				8
			)}) has been created and is ready for review.`,
			{
				contractId: draftContract.id,
				workRequestId,
				materialRequestId
			}
		);

		// A draft contract does not make the request contracted. The request is
		// only marked contracted after both parties sign (contracts-signing.ts).

		res.status(201).json(draftContract);
	} catch (error: unknown) {
		console.error('Error in POST /api/contracts route:', error); // More specific error origin
		const errorMessage =
			error instanceof Error
				? error.message
				: 'An unknown error occurred during contract creation.';
		if (errorMessage.includes('already exists')) {
			return res.status(409).json({ message: errorMessage });
		}
		res.status(500).json({ message: 'Failed to create contract.', error: errorMessage });
	}
});

export default router;
