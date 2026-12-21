import { Router, Request, Response } from 'express';
import { FieldValue } from '@google-cloud/firestore';
import { authenticateToken, AuthenticatedRequest, JwtPayload } from '../auth';
import { Quote, WorkRequest, MaterialRequest, User, Message, Contract, Chat } from '../interfaces';
import {
	FileValidationError,
	assertFileContentType,
	deleteUploadedFile,
	uploadFile
} from '../file-storage';
import { attachmentUpload } from './shared/middleware';
import { v4 as uuidv4 } from 'uuid';
// Import the existing db instance from data.ts
import {
	getFirestoreClient,
	usersDB,
	workRequestsDB,
	materialRequestsDB,
	quotesDB,
	chatsDB,
	contractsDB
} from '../data';

const router = Router();

console.log('[QUOTES] Quotes router initialized!');

const QUOTE_STATUSES: readonly Quote['status'][] = [
	'draft',
	'submitted',
	'under_review',
	'accepted',
	'rejected',
	'expired',
	'revised'
];

// Customer-driven status changes. Revisions and expiries are handled by their
// own routes; a quote that reached a terminal state must not move backwards.
const CUSTOMER_STATUS_TRANSITIONS: Record<Quote['status'], readonly Quote['status'][]> = {
	draft: ['submitted', 'under_review', 'expired'],
	submitted: ['under_review', 'accepted', 'rejected', 'expired'],
	under_review: ['accepted', 'rejected', 'expired'],
	accepted: ['accepted'],
	rejected: [],
	expired: [],
	revised: []
};

export function canTransitionQuoteStatus(from: Quote['status'], to: Quote['status']): boolean {
	return CUSTOMER_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Returns undefined when absent, null when invalid, or the parsed number. */
export function parseQuoteAmount(value: unknown): number | undefined | null {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'number') {
		return Number.isFinite(value) && value >= 0 ? value : null;
	}
	if (typeof value !== 'string') return null;
	const text = value.trim();
	if (!text) return undefined;
	const parsed = Number(text);
	if (!Number.isFinite(parsed) || parsed < 0) return null;
	return parsed;
}

const MAX_QUOTE_VALIDITY_DAYS = 3650;

/** Returns undefined when absent, null when invalid, or the parsed integer. */
export function parseQuoteValidityDays(value: unknown): number | undefined | null {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'number') {
		return Number.isInteger(value) && value >= 1 && value <= MAX_QUOTE_VALIDITY_DAYS ? value : null;
	}
	if (typeof value !== 'string') return null;
	const text = value.trim();
	if (!text) return undefined;
	const parsed = Number(text);
	if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_QUOTE_VALIDITY_DAYS) return null;
	return parsed;
}

function validityDateFromDays(days: number): string {
	const date = new Date();
	date.setDate(date.getDate() + days);
	return date.toISOString();
}

function isQuotingStatus(requestType: 'work' | 'material', status: string): boolean {
	const statuses =
		requestType === 'work' ? ['open', 'in_discussion', 'awaiting_quotes'] : ['open', 'quoting'];
	return statuses.includes(status);
}
/**
 * Status notifications are idempotent per quote and target status. A retry
 * after the status write succeeded but the chat write failed can deliver the
 * missing message without duplicating one already saved.
 */
async function sendQuoteStatusNotification(quote: Quote, status: Quote['status']): Promise<void> {
	if (!quote.chatId) return;
	const messageId = `quote-status-${quote.id}-${status}`;
	const existing = await chatsDB.findByIdInSubcollection<Message>(
		quote.chatId,
		'messages',
		messageId
	);
	if (existing) {
		// The message may have been saved in a previous attempt while the chat
		// last-message update failed. Repair only the parts that are stale, in
		// one transaction, so newer activity is never moved backwards.
		const chatId = quote.chatId;
		const existingTime = new Date(existing.timestamp).getTime();
		await getFirestoreClient().runTransaction(async (transaction) => {
			const chatRef = chatsDB.getDocumentRef(chatId);
			const chatDoc = await transaction.get(chatRef);
			if (!chatDoc.exists) return;
			const chat = chatDoc.data() as Chat;

			const lastTime = chat.lastMessage?.timestamp
				? new Date(chat.lastMessage.timestamp).getTime()
				: 0;
			const updatedTime = chat.updatedAt ? new Date(chat.updatedAt).getTime() : 0;
			const needsSummary = !chat.lastMessage || existingTime >= lastTime;
			const needsActivity = updatedTime < existingTime;
			if (!needsSummary && !needsActivity) return;

			const updates: { lastMessage?: Chat['lastMessage']; updatedAt?: string } = {};
			if (needsSummary) {
				updates.lastMessage = {
					id: existing.id,
					content: existing.content,
					timestamp: existing.timestamp,
					senderId: 'system'
				};
			}
			if (needsActivity) updates.updatedAt = existing.timestamp;
			transaction.update(chatRef, updates);
		});
		return;
	}

	let content = '';
	switch (status) {
		case 'accepted':
			content = `[System] Quote "${quote.title}" has been accepted. The request is now contracted.`;
			break;
		case 'rejected':
			content = `[System] Quote "${quote.title}" has been rejected.`;
			break;
		case 'under_review':
			content = `[System] Quote "${quote.title}" is now under review.`;
			break;
		case 'expired':
			content = `[System] Quote "${quote.title}" has expired.`;
			break;
		case 'revised':
			content = `[System] Quote "${quote.title}" has been revised.`;
			break;
		default:
			content = `[System] Quote "${quote.title}" status updated to ${status}.`;
	}

	const timestamp = new Date().toISOString();
	const message: Message = {
		id: messageId,
		senderId: 'system',
		content,
		timestamp,
		messageType: 'text'
	};
	await chatsDB.createInSubcollection(quote.chatId, 'messages', message);
	await chatsDB.update(quote.chatId, {
		lastMessage: {
			id: messageId,
			content,
			timestamp,
			senderId: 'system'
		},
		updatedAt: timestamp
	});
}

// Helper function to validate user access to request
async function validateRequestAccess(
	requestId: string,
	requestType: 'work' | 'material',
	userId: string,
	userType: 'customer' | 'expert' | 'supplier'
): Promise<{ request: WorkRequest | MaterialRequest; hasAccess: boolean }> {
	try {
		let request: WorkRequest | MaterialRequest | null = null;

		if (requestType === 'work') {
			request = (await workRequestsDB.findById(requestId)) || null;
		} else {
			request = (await materialRequestsDB.findById(requestId)) || null;
		}

		if (!request) {
			return { request: null as any, hasAccess: false };
		}

		// Check if user has access to this request
		const hasAccess =
			request.customerId === userId || // Customer owns the request
			(requestType === 'work' &&
				userType === 'expert' &&
				((request as WorkRequest).interestedExperts?.includes(userId) ||
					(request as WorkRequest).invitedExperts?.includes(userId))) ||
			(requestType === 'material' &&
				userType === 'supplier' &&
				((request as MaterialRequest).interestedSuppliers?.includes(userId) ||
					(request as MaterialRequest).invitedSuppliers?.includes(userId)));

		return { request, hasAccess: !!hasAccess };
	} catch (error) {
		console.error('Error validating request access:', error);
		return { request: null as any, hasAccess: false };
	}
}

// Helper function to check if user can submit quote
async function canSubmitQuote(
	requestId: string,
	requestType: 'work' | 'material',
	userId: string,
	userType: 'customer' | 'expert' | 'supplier'
): Promise<{ canSubmit: boolean; reason?: string }> {
	// Customers cannot submit quotes
	if (userType === 'customer') {
		return { canSubmit: false, reason: 'Customers cannot submit quotes' };
	}

	// Check if user type matches request type
	if (requestType === 'work' && userType !== 'expert') {
		return { canSubmit: false, reason: 'Only experts can quote on work requests' };
	}
	if (requestType === 'material' && userType !== 'supplier') {
		return { canSubmit: false, reason: 'Only suppliers can quote on material requests' };
	}

	// Check if user has access to the request
	const { request, hasAccess } = await validateRequestAccess(
		requestId,
		requestType,
		userId,
		userType
	);
	if (!hasAccess || !request) {
		return { canSubmit: false, reason: 'You do not have access to this request' };
	}

	// New quotes are only accepted while a request is still being sourced.
	// Contracted/ordered/in-progress requests use the revision flow instead.
	if (!isQuotingStatus(requestType, request.status)) {
		return {
			canSubmit: false,
			reason: 'This request is no longer accepting new quotes'
		};
	}

	return { canSubmit: true };
}

// POST /api/quotes - Submit a new quote
router.post(
	'/quotes',
	authenticateToken,
	attachmentUpload.array('files', 10),
	async (req: AuthenticatedRequest, res: Response) => {
		const uploadedFilePaths: string[] = [];
		let quotePersisted = false;
		try {
			const {
				requestId,
				requestType,
				title,
				description,
				amount,
				currency = 'INR',
				validityDays = 30,
				additionalTerms
			} = req.body;

			const userId = req.user!.id;
			const userType = req.user!.userType;

			// Validate required fields
			if (!requestId || !requestType || !title) {
				return res
					.status(400)
					.json({ message: 'Missing required fields: requestId, requestType, title' });
			}

			// Check if user can submit quote
			const { canSubmit, reason } = await canSubmitQuote(requestId, requestType, userId, userType);
			if (!canSubmit) {
				return res.status(403).json({ message: reason });
			}

			// Get request details
			const { request } = await validateRequestAccess(requestId, requestType, userId, userType);

			const parsedValidityDays = parseQuoteValidityDays(validityDays);
			if (parsedValidityDays === null) {
				return res.status(400).json({ message: 'validityDays must be a positive number.' });
			}
			const effectiveValidityDays = parsedValidityDays ?? 30;
			const parsedAmount = parseQuoteAmount(amount);
			if (parsedAmount === null) {
				return res.status(400).json({ message: 'amount must be a non-negative number.' });
			}

			// Calculate validity date
			const validityDate = new Date();
			validityDate.setDate(validityDate.getDate() + effectiveValidityDays);

			// Process uploaded files
			const files = [];
			if (req.files && Array.isArray(req.files)) {
				for (const file of req.files) assertFileContentType(file);
				for (const file of req.files) {
					const { filePath, fileName } = await uploadFile(file);
					uploadedFilePaths.push(filePath);
					files.push({
						fileName: file.originalname,
						filePath: filePath,
						fileType: file.mimetype,
						size: file.size
					});
				}
			}

			// Create quote object
			const quoteId = uuidv4();
			const quote: Quote = {
				id: quoteId,
				requestId,
				requestType,
				expertSupplierId: userId,
				customerId: request.customerId,
				status: 'submitted',
				title: title.trim(),
				currency,
				validityDays: effectiveValidityDays,
				validityDate: validityDate.toISOString(),
				files,
				submittedAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
				version: 1
			};

			const trimmedDescription = typeof description === 'string' ? description.trim() : '';
			if (trimmedDescription) quote.description = trimmedDescription;
			if (parsedAmount !== undefined) quote.amount = parsedAmount;
			const trimmedTerms = typeof additionalTerms === 'string' ? additionalTerms.trim() : '';
			if (trimmedTerms) quote.additionalTerms = trimmedTerms;

			// Publish the quote and its request link in one transaction. A quote
			// document must never be readable for acceptance before the request
			// references it.
			const requestRef = requestType === 'work' ? workRequestsDB : materialRequestsDB;
			const publishOutcome = await getFirestoreClient().runTransaction(
				async (transaction): Promise<'published' | 'conflict'> => {
					const requestDoc = await transaction.get(requestRef.getDocumentRef(requestId));
					if (!requestDoc.exists) return 'conflict';
					const currentRequest = requestDoc.data() as WorkRequest | MaterialRequest;
					if (!isQuotingStatus(requestType, currentRequest.status)) return 'conflict';

					transaction.create(quotesDB.getDocumentRef(quoteId), quote);
					const nextStatus =
						currentRequest.status === 'open'
							? requestType === 'work'
								? 'awaiting_quotes'
								: 'quoting'
							: currentRequest.status;
					transaction.update(requestRef.getDocumentRef(requestId), {
						quotes: FieldValue.arrayUnion(quoteId),
						status: nextStatus,
						updatedAt: new Date().toISOString()
					});
					return 'published';
				}
			);

			if (publishOutcome === 'conflict') {
				await Promise.allSettled(uploadedFilePaths.map((filePath) => deleteUploadedFile(filePath)));
				return res.status(409).json({ message: 'This request is no longer accepting new quotes.' });
			}
			quotePersisted = true;

			try {
				// Send system message for non-chat quote submissions
				// Find chat between customer and expert/supplier to send notification
				const candidateChats = await chatsDB
					.getCollectionRef()
					.where('participants', 'array-contains', request.customerId)
					.get();
				const participantChats = candidateChats.docs
					.map((doc) => doc.data() as Chat)
					.filter(
						(chat) =>
							chat.participants.includes(request.customerId) && chat.participants.includes(userId)
					);
				const relevantChat =
					participantChats.find((chat) =>
						requestType === 'work'
							? chat.workRequestId === requestId
							: chat.materialRequestId === requestId
					) ?? participantChats[0];

				if (relevantChat) {
					const systemMessageId = uuidv4();
					const systemMessageTimestamp = new Date().toISOString();
					const systemMessage: Message = {
						id: systemMessageId,
						senderId: 'system',
						content: `[System] A new quote "${title}" has been submitted for "${request.title}".`,
						timestamp: systemMessageTimestamp,
						messageType: 'text',
						// Add quoteRequestId for clickable system message
						quoteRequestId: requestId
					} as any;

					// Save system message to chat
					await chatsDB.createInSubcollection(relevantChat.id, 'messages', systemMessage);

					// Update chat's last message
					await chatsDB.update(relevantChat.id, {
						lastMessage: {
							id: systemMessageId,
							content: systemMessage.content,
							timestamp: systemMessageTimestamp,
							senderId: 'system'
						},
						updatedAt: systemMessageTimestamp
					});
				}
			} catch (notificationError: unknown) {
				console.warn(
					'Quote saved but the system notification failed:',
					notificationError instanceof Error ? notificationError.message : 'unknown error'
				);
			}

			res.status(201).json({
				message: 'Quote submitted successfully',
				quote: {
					...quote,
					// Add enriched data for response
					expertSupplier: {
						id: userId,
						email: req.user!.email,
						userType: req.user!.userType,
						profile: {}
					},
					request: {
						id: request.id,
						title: request.title,
						status: request.status
					}
				}
			});
		} catch (error) {
			if (!quotePersisted) {
				await Promise.allSettled(uploadedFilePaths.map((filePath) => deleteUploadedFile(filePath)));
			}
			console.error('Error submitting quote:', error);
			if (error instanceof FileValidationError) {
				return res.status(400).json({ message: error.message });
			}
			res.status(500).json({ message: 'Failed to submit quote' });
		}
	}
);

// GET /api/quotes/request/:requestId - Get quotes for a specific request
router.get(
	'/quotes/request/:requestId',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const { requestId } = req.params;
			const { requestType } = req.query;
			const userId = req.user!.id;
			const userType = req.user!.userType;

			if (!requestType || !['work', 'material'].includes(requestType as string)) {
				return res
					.status(400)
					.json({ message: 'Invalid requestType. Must be "work" or "material"' });
			}

			// Check if user has access to this request
			const { request, hasAccess } = await validateRequestAccess(
				requestId,
				requestType as 'work' | 'material',
				userId,
				userType
			);

			if (!hasAccess || !request) {
				return res.status(403).json({ message: 'You do not have access to this request' });
			}

			// Get quotes for this request
			const quotesSnapshot = await quotesDB
				.getCollectionRef()
				.where('requestId', '==', requestId)
				.get();
			const quotes = quotesSnapshot.docs
				.map((doc) => doc.data() as Quote)
				.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
				.filter((quote) => {
					// Filter quotes based on user type
					if (userType === 'customer') {
						// Customers can see all quotes
						return true;
					} else if (quote.expertSupplierId === userId) {
						// Experts/Suppliers can only see their own quotes
						return true;
					}
					return false;
				});

			// Enrich quotes with user data, fetching each referenced user once.
			const userIds = [
				...new Set(
					quotes
						.flatMap((quote) => [quote.expertSupplierId, quote.customerId])
						.filter((id): id is string => typeof id === 'string' && id.length > 0)
				)
			];
			const usersById = new Map<string, User>();
			try {
				const users = await usersDB.getByIds(userIds);
				for (const user of users) usersById.set(user.id, user);
			} catch (error) {
				console.error('Error enriching quotes:', error);
			}

			const enrichedQuotes = quotes.map((quote) => {
				const expertSupplier = usersById.get(quote.expertSupplierId);
				const customer = usersById.get(quote.customerId);

				return {
					...quote,
					expertSupplier: expertSupplier
						? {
								id: expertSupplier.id,
								email: expertSupplier.email,
								userType: expertSupplier.userType,
								profile: expertSupplier.profile
							}
						: null,
					customer: customer
						? {
								id: customer.id,
								email: customer.email,
								userType: customer.userType,
								profile: customer.profile
							}
						: null,
					request: {
						id: request.id,
						title: request.title,
						status: request.status
					}
				};
			});

			res.json({ quotes: enrichedQuotes });
		} catch (error) {
			console.error('Error fetching quotes:', error);
			res.status(500).json({ message: 'Failed to fetch quotes' });
		}
	}
);

// PUT /api/quotes/:quoteId - Update a quote
router.put(
	'/quotes/:quoteId',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const { quoteId } = req.params;
			const userId = req.user!.id;
			const userType = req.user!.userType;
			const body = req.body ?? {};

			// Get existing quote
			const existingQuote = await quotesDB.findById(quoteId);
			if (!existingQuote) {
				return res.status(404).json({ message: 'Quote not found' });
			}

			// Check if user can update this quote
			if (existingQuote.expertSupplierId !== userId) {
				return res.status(403).json({ message: 'You can only update your own quotes' });
			}

			// Status and lifecycle fields belong to the dedicated status/revision
			// routes. In particular, a provider must never be able to accept its
			// own quote by spreading it into a generic update.
			const protectedFields = [
				'id',
				'requestId',
				'requestType',
				'expertSupplierId',
				'customerId',
				'submittedAt',
				'version',
				'parentQuoteId',
				'status',
				'chatId',
				'messageId',
				'files'
			];
			const attemptedProtectedField = protectedFields.find((field) =>
				Object.prototype.hasOwnProperty.call(body, field)
			);
			if (attemptedProtectedField) {
				return res
					.status(400)
					.json({ message: `${attemptedProtectedField} cannot be updated here.` });
			}

			// Only live, editable quotes can be changed. Terminal quotes must go
			// through the revision flow (which creates a new quote record).
			if (!['draft', 'submitted', 'under_review'].includes(existingQuote.status)) {
				return res
					.status(400)
					.json({ message: 'This quote can no longer be edited. Submit a revision instead.' });
			}

			const { canSubmit, reason } = await canSubmitQuote(
				existingQuote.requestId,
				existingQuote.requestType,
				userId,
				userType
			);
			if (!canSubmit) {
				return res.status(400).json({ message: reason || 'This request is not accepting quotes.' });
			}

			const updateData: Partial<Quote> = {
				updatedAt: new Date().toISOString()
			};

			if (Object.prototype.hasOwnProperty.call(body, 'title')) {
				const title = typeof body.title === 'string' ? body.title.trim() : '';
				if (!title) {
					return res.status(400).json({ message: 'title must be a non-empty string.' });
				}
				updateData.title = title;
			}

			if (Object.prototype.hasOwnProperty.call(body, 'description')) {
				updateData.description =
					typeof body.description === 'string' ? body.description.trim() : '';
			}

			if (Object.prototype.hasOwnProperty.call(body, 'amount')) {
				const parsedAmount = parseQuoteAmount(body.amount);
				if (parsedAmount === null) {
					return res.status(400).json({ message: 'amount must be a non-negative number.' });
				}
				if (parsedAmount !== undefined) updateData.amount = parsedAmount;
			}

			if (Object.prototype.hasOwnProperty.call(body, 'currency')) {
				const currency = typeof body.currency === 'string' ? body.currency.trim() : '';
				if (!currency) {
					return res.status(400).json({ message: 'currency must be a non-empty string.' });
				}
				updateData.currency = currency;
			}

			if (Object.prototype.hasOwnProperty.call(body, 'validityDays')) {
				const validityDays = parseQuoteValidityDays(body.validityDays);
				if (validityDays === null || validityDays === undefined) {
					return res.status(400).json({ message: 'validityDays must be a positive integer.' });
				}
				updateData.validityDays = validityDays;
				updateData.validityDate = validityDateFromDays(validityDays);
			}

			if (Object.prototype.hasOwnProperty.call(body, 'additionalTerms')) {
				updateData.additionalTerms =
					typeof body.additionalTerms === 'string' ? body.additionalTerms.trim() : '';
			}

			if (Object.keys(updateData).length === 1) {
				return res.status(400).json({ message: 'No editable fields were provided.' });
			}

			// Recheck editability in the same transaction as the write. A quote
			// accepted between the checks above and this point must not have its
			// agreed terms overwritten by an in-flight edit.
			const requestRef = existingQuote.requestType === 'work' ? workRequestsDB : materialRequestsDB;
			type EditOutcome =
				{ kind: 'updated' } | { kind: 'conflict'; status: number; message: string };
			const editOutcome = await getFirestoreClient().runTransaction(
				async (transaction): Promise<EditOutcome> => {
					const quoteDoc = await transaction.get(quotesDB.getDocumentRef(quoteId));
					if (!quoteDoc.exists) {
						return { kind: 'conflict', status: 404, message: 'Quote not found' };
					}
					const currentQuote = quoteDoc.data() as Quote;
					if (!['draft', 'submitted', 'under_review'].includes(currentQuote.status)) {
						return {
							kind: 'conflict',
							status: 409,
							message: 'This quote can no longer be edited. Submit a revision instead.'
						};
					}

					const requestDoc = await transaction.get(
						requestRef.getDocumentRef(currentQuote.requestId)
					);
					if (!requestDoc.exists) {
						return { kind: 'conflict', status: 404, message: 'Linked request not found' };
					}
					const currentRequest = requestDoc.data() as WorkRequest | MaterialRequest;
					if (!isQuotingStatus(currentQuote.requestType, currentRequest.status)) {
						return {
							kind: 'conflict',
							status: 409,
							message: 'This request is no longer accepting quote edits.'
						};
					}

					transaction.update(quotesDB.getDocumentRef(quoteId), updateData);
					return { kind: 'updated' };
				}
			);

			if (editOutcome.kind === 'conflict') {
				return res.status(editOutcome.status).json({ message: editOutcome.message });
			}

			// Get updated quote
			const updatedQuote = await quotesDB.findById(quoteId);

			res.json({
				message: 'Quote updated successfully',
				quote: updatedQuote
			});
		} catch (error) {
			console.error('Error updating quote:', error);
			res.status(500).json({ message: 'Failed to update quote' });
		}
	}
);

// PUT /api/quotes/:quoteId/status - Update quote status
router.put(
	'/quotes/:quoteId/status',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const { quoteId } = req.params;
			const { status } = req.body;
			const userId = req.user!.id;

			// Validate status
			const validStatuses: readonly string[] = QUOTE_STATUSES.filter(
				(candidate) => candidate !== 'draft' && candidate !== 'revised'
			);
			if (typeof status !== 'string' || !validStatuses.includes(status)) {
				return res.status(400).json({ message: 'Invalid status' });
			}
			const nextStatus = status as Quote['status'];

			// Get existing quote
			const existingQuote = await quotesDB.findById(quoteId);
			if (!existingQuote) {
				return res.status(404).json({ message: 'Quote not found' });
			}

			// Only the customer owns quote decisions. Providers can revise their
			// own quote through the revision endpoint, not by setting a status.
			if (existingQuote.customerId !== userId) {
				return res
					.status(403)
					.json({ message: 'You do not have permission to update this quote status' });
			}

			// A retry of the same acceptance should be allowed to finish the
			// follow-up writes (reject siblings, contract request) if a previous
			// attempt failed midway.
			const isAcceptRetry = nextStatus === 'accepted' && existingQuote.status === 'accepted';

			if (nextStatus === existingQuote.status && !isAcceptRetry) {
				try {
					await sendQuoteStatusNotification(existingQuote, nextStatus);
				} catch (notificationError: unknown) {
					console.warn(
						'Quote status notification failed:',
						notificationError instanceof Error ? notificationError.message : 'unknown error'
					);
				}
				return res.json({
					message: 'Quote status updated successfully',
					status: nextStatus
				});
			}

			if (!isAcceptRetry && !canTransitionQuoteStatus(existingQuote.status, nextStatus)) {
				return res.status(400).json({
					message: `A quote with status ${existingQuote.status} cannot be changed to ${nextStatus}.`
				});
			}

			const requestRef = existingQuote.requestType === 'work' ? workRequestsDB : materialRequestsDB;
			const request = await requestRef.findById(existingQuote.requestId);
			if (!request) {
				return res.status(404).json({ message: 'Linked request not found' });
			}

			const terminalStatuses = ['cancelled', 'completed', 'closed', 'expired'];
			if (terminalStatuses.includes(request.status) && !isAcceptRetry) {
				return res.status(400).json({
					message: `Cannot change a quote on a request in '${request.status}' status.`
				});
			}

			// Once the request is contracted, only the accepted quote can be
			// touched (and only as an idempotent retry). Sibling quotes must not
			// be resurrected into the live quote list.
			if (request.status === 'contracted' && nextStatus !== 'accepted') {
				return res.status(400).json({
					message: 'This request is already contracted, so other quote statuses are locked.'
				});
			}

			if (nextStatus === 'accepted' && !isAcceptRetry) {
				if (!isQuotingStatus(existingQuote.requestType, request.status)) {
					return res.status(409).json({
						message: 'This request is no longer accepting quote acceptance.'
					});
				}
				if (!['submitted', 'under_review'].includes(existingQuote.status)) {
					return res.status(400).json({
						message: 'Only submitted quotes can be accepted.'
					});
				}
			}

			if (nextStatus === 'rejected' && existingQuote.status === 'accepted') {
				return res.status(400).json({ message: 'An accepted quote cannot be rejected.' });
			}

			if (nextStatus === 'accepted') {
				const now = new Date().toISOString();

				type AcceptanceOutcome =
					{ kind: 'accepted' } | { kind: 'conflict'; status: number; message: string };

				// The winning quote, the request transition, and the rejection of
				// every other live or previously accepted sibling commit together.
				// Returning the outcome from the callback also means a retried
				// Firestore attempt cannot leave a stale conflict flag behind.
				const outcome = await getFirestoreClient().runTransaction(
					async (transaction): Promise<AcceptanceOutcome> => {
						const requestDoc = await transaction.get(
							requestRef.getDocumentRef(existingQuote.requestId)
						);
						const quoteDoc = await transaction.get(quotesDB.getDocumentRef(quoteId));
						// Firestore requires every read before the first write. Read
						// the sibling quotes up front because they decide the cleanup
						// writes below.
						const quoteSnapshot = await transaction.get(
							quotesDB.getCollectionRef().where('requestId', '==', existingQuote.requestId)
						);
						if (!requestDoc.exists) {
							return { kind: 'conflict', status: 404, message: 'Linked request not found' };
						}
						if (!quoteDoc.exists) {
							return {
								kind: 'conflict',
								status: 409,
								message: 'This quote no longer exists.'
							};
						}

						const currentRequest = requestDoc.data() as WorkRequest | MaterialRequest;
						const currentQuote = quoteDoc.data() as Quote;

						if (isAcceptRetry) {
							if (currentRequest.status !== 'contracted' || currentQuote.status !== 'accepted') {
								return {
									kind: 'conflict',
									status: 409,
									message: 'This request has moved on from that acceptance. Refresh the quote list.'
								};
							}
						} else {
							if (!isQuotingStatus(existingQuote.requestType, currentRequest.status)) {
								return {
									kind: 'conflict',
									status: 409,
									message: 'Another quote was accepted for this request. Refresh the quote list.'
								};
							}
							if (!['submitted', 'under_review'].includes(currentQuote.status)) {
								return {
									kind: 'conflict',
									status: 400,
									message: 'Only submitted quotes can be accepted.'
								};
							}

							const contractsSnapshot = await transaction.get(
								existingQuote.requestType === 'work'
									? contractsDB
											.getCollectionRef()
											.where('workRequestId', '==', existingQuote.requestId)
									: contractsDB
											.getCollectionRef()
											.where('materialRequestId', '==', existingQuote.requestId)
							);
							const activeContract = contractsSnapshot.docs
								.map((doc) => doc.data() as Contract)
								.find(
									(contract: Contract) => !['cancelled', 'terminated'].includes(contract.status)
								);
							if (
								activeContract &&
								activeContract.expertSupplierId !== currentQuote.expertSupplierId
							) {
								return {
									kind: 'conflict',
									status: 400,
									message:
										'An active contract already exists with a different provider. Resolve it before accepting this quote.'
								};
							}

							transaction.update(requestRef.getDocumentRef(existingQuote.requestId), {
								status: 'contracted',
								updatedAt: now
							});
							transaction.update(quotesDB.getDocumentRef(quoteId), {
								status: 'accepted',
								updatedAt: now
							});
						}

						// A reopened request may still hold an old accepted quote.
						// Reject that quote with the live siblings so exactly one
						// current award remains.
						for (const doc of quoteSnapshot.docs) {
							const sibling = doc.data() as Quote;
							if (
								sibling.id !== quoteId &&
								sibling.requestId === existingQuote.requestId &&
								sibling.requestType === existingQuote.requestType &&
								['submitted', 'under_review', 'accepted'].includes(sibling.status)
							) {
								transaction.update(doc.ref, { status: 'rejected', updatedAt: now });
							}
						}

						return { kind: 'accepted' };
					}
				);

				if (outcome.kind === 'conflict') {
					return res.status(outcome.status).json({ message: outcome.message });
				}
			} else {
				// A rejection or expiry must not overwrite a winning quote if
				// acceptance committed after the checks above.
				type StatusOutcome =
					{ kind: 'updated' } | { kind: 'conflict'; status: number; message: string };
				const statusOutcome = await getFirestoreClient().runTransaction(
					async (transaction): Promise<StatusOutcome> => {
						const quoteDoc = await transaction.get(quotesDB.getDocumentRef(quoteId));
						if (!quoteDoc.exists) {
							return { kind: 'conflict', status: 404, message: 'Quote not found' };
						}
						const currentQuote = quoteDoc.data() as Quote;

						const requestDoc = await transaction.get(
							requestRef.getDocumentRef(existingQuote.requestId)
						);
						if (!requestDoc.exists) {
							return { kind: 'conflict', status: 404, message: 'Linked request not found' };
						}
						const currentRequest = requestDoc.data() as WorkRequest | MaterialRequest;

						if (currentRequest.status === 'contracted') {
							return {
								kind: 'conflict',
								status: 400,
								message: 'This request is already contracted, so other quote statuses are locked.'
							};
						}
						if (terminalStatuses.includes(currentRequest.status)) {
							return {
								kind: 'conflict',
								status: 400,
								message: `Cannot change a quote on a request in '${currentRequest.status}' status.`
							};
						}
						if (currentQuote.status === nextStatus) {
							return { kind: 'updated' };
						}
						if (!canTransitionQuoteStatus(currentQuote.status, nextStatus)) {
							return {
								kind: 'conflict',
								status: 400,
								message: `A quote with status ${currentQuote.status} cannot be changed to ${nextStatus}.`
							};
						}

						transaction.update(quotesDB.getDocumentRef(quoteId), {
							status: nextStatus,
							updatedAt: new Date().toISOString()
						});
						return { kind: 'updated' };
					}
				);

				if (statusOutcome.kind === 'conflict') {
					return res.status(statusOutcome.status).json({ message: statusOutcome.message });
				}
			}

			try {
				await sendQuoteStatusNotification(existingQuote, nextStatus);
			} catch (notificationError: unknown) {
				console.warn(
					'Quote status committed but the notification failed:',
					notificationError instanceof Error ? notificationError.message : 'unknown error'
				);
			}

			res.json({
				message: 'Quote status updated successfully',
				status
			});
		} catch (error) {
			console.error('Error updating quote status:', error);
			res.status(500).json({ message: 'Failed to update quote status' });
		}
	}
);

// POST /api/quotes/:quoteId/revise - Create a quote revision
router.post(
	'/quotes/:quoteId/revise',
	authenticateToken,
	attachmentUpload.array('files', 10),
	async (req: AuthenticatedRequest, res: Response) => {
		const uploadedFilePaths: string[] = [];
		let revisionPersisted = false;
		try {
			const { quoteId } = req.params;
			const userId = req.user!.id;
			const userType = req.user!.userType;

			// Get existing quote
			const existingQuote = await quotesDB.findById(quoteId);
			if (!existingQuote) {
				return res.status(404).json({ message: 'Quote not found' });
			}

			// Check if user can revise this quote
			if (existingQuote.expertSupplierId !== userId) {
				return res.status(403).json({ message: 'You can only revise your own quotes' });
			}

			// Accepted, expired, and superseded quotes are terminal. Rejected
			// quotes may be resubmitted only while the request is still sourcing.
			if (['accepted', 'expired', 'revised'].includes(existingQuote.status)) {
				return res
					.status(400)
					.json({ message: 'Cannot revise accepted, expired, or already-revised quotes' });
			}

			// The revision must obey the same request-state rules as a new
			// quote; otherwise a losing provider can resurrect a quote after the
			// request has been contracted.
			const { canSubmit, reason } = await canSubmitQuote(
				existingQuote.requestId,
				existingQuote.requestType,
				userId,
				userType
			);
			if (!canSubmit) {
				return res.status(400).json({ message: reason || 'This request is not accepting quotes.' });
			}

			// Validate editable fields before writing anything.
			const parsedAmount = parseQuoteAmount(req.body.amount);
			if (parsedAmount === null) {
				return res.status(400).json({ message: 'amount must be a non-negative number.' });
			}
			const parsedValidityDays = parseQuoteValidityDays(req.body.validityDays);
			if (parsedValidityDays === null) {
				return res.status(400).json({ message: 'validityDays must be a positive integer.' });
			}

			// Process uploaded files
			const files = [];
			if (req.files && Array.isArray(req.files)) {
				for (const file of req.files) assertFileContentType(file);
				for (const file of req.files) {
					const { filePath, fileName } = await uploadFile(file);
					uploadedFilePaths.push(filePath);
					files.push({
						fileName: file.originalname,
						filePath: filePath,
						fileType: file.mimetype,
						size: file.size
					});
				}
			}

			// Create new quote revision. Optional fields are assigned only when
			// defined; Firestore rejects documents containing `undefined`.
			const newQuoteId = uuidv4();
			const revisionQuote: Quote = {
				id: newQuoteId,
				requestId: existingQuote.requestId,
				requestType: existingQuote.requestType,
				expertSupplierId: existingQuote.expertSupplierId,
				customerId: existingQuote.customerId,
				status: 'submitted',
				title: (typeof req.body.title === 'string' && req.body.title.trim()) || existingQuote.title,
				currency:
					(typeof req.body.currency === 'string' && req.body.currency.trim()) ||
					existingQuote.currency ||
					'INR',
				files: files.length > 0 ? files : (existingQuote.files ?? []),
				submittedAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
				version: (existingQuote.version ?? 0) + 1,
				parentQuoteId: quoteId
			};

			if (typeof req.body.description === 'string') {
				const description = req.body.description.trim();
				if (description) revisionQuote.description = description;
			} else if (existingQuote.description) {
				revisionQuote.description = existingQuote.description;
			}

			if (parsedAmount !== undefined) {
				revisionQuote.amount = parsedAmount;
			} else if (existingQuote.amount !== undefined) {
				revisionQuote.amount = existingQuote.amount;
			}

			if (parsedValidityDays !== undefined) {
				revisionQuote.validityDays = parsedValidityDays;
				revisionQuote.validityDate = validityDateFromDays(parsedValidityDays);
			} else {
				if (existingQuote.validityDays !== undefined) {
					revisionQuote.validityDays = existingQuote.validityDays;
				}
				if (existingQuote.validityDate !== undefined) {
					revisionQuote.validityDate = existingQuote.validityDate;
				}
			}

			if (typeof req.body.additionalTerms === 'string') {
				revisionQuote.additionalTerms = req.body.additionalTerms.trim();
			} else if (existingQuote.additionalTerms !== undefined) {
				revisionQuote.additionalTerms = existingQuote.additionalTerms;
			}

			// Create the child, append its request link, and mark the parent
			// revised in one transaction. If the parent was accepted meanwhile,
			// the whole revision is refused; a revision can never overwrite an
			// accepted quote or leave a half-linked child.
			const requestRef = existingQuote.requestType === 'work' ? workRequestsDB : materialRequestsDB;
			const revisionOutcome = await getFirestoreClient().runTransaction(
				async (transaction): Promise<'created' | 'conflict'> => {
					const requestDoc = await transaction.get(
						requestRef.getDocumentRef(existingQuote.requestId)
					);
					const parentDoc = await transaction.get(quotesDB.getDocumentRef(quoteId));
					if (!requestDoc.exists || !parentDoc.exists) return 'conflict';

					const currentRequest = requestDoc.data() as WorkRequest | MaterialRequest;
					const currentParent = parentDoc.data() as Quote;
					if (
						!isQuotingStatus(existingQuote.requestType, currentRequest.status) ||
						!['submitted', 'under_review', 'rejected'].includes(currentParent.status)
					) {
						return 'conflict';
					}

					transaction.create(quotesDB.getDocumentRef(newQuoteId), revisionQuote);
					transaction.update(quotesDB.getDocumentRef(quoteId), {
						status: 'revised',
						updatedAt: new Date().toISOString()
					});
					transaction.update(requestRef.getDocumentRef(existingQuote.requestId), {
						quotes: FieldValue.arrayUnion(newQuoteId),
						updatedAt: new Date().toISOString()
					});
					return 'created';
				}
			);

			if (revisionOutcome === 'conflict') {
				await Promise.allSettled(uploadedFilePaths.map((filePath) => deleteUploadedFile(filePath)));
				return res
					.status(409)
					.json({ message: 'This quote or request changed before the revision was saved.' });
			}
			revisionPersisted = true;
			res.status(201).json({
				message: 'Quote revision created successfully',
				quote: revisionQuote
			});
		} catch (error) {
			if (!revisionPersisted) {
				await Promise.allSettled(uploadedFilePaths.map((filePath) => deleteUploadedFile(filePath)));
			}
			console.error('Error creating quote revision:', error);
			if (error instanceof FileValidationError) {
				return res.status(400).json({ message: error.message });
			}
			res.status(500).json({ message: 'Failed to create quote revision' });
		}
	}
);

// DELETE /api/quotes/:quoteId - Delete a quote
router.delete(
	'/quotes/:quoteId',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const { quoteId } = req.params;
			const userId = req.user!.id;

			// Get existing quote
			const existingQuote = await quotesDB.findById(quoteId);
			if (!existingQuote) {
				return res.status(404).json({ message: 'Quote not found' });
			}

			// Check if user can delete this quote
			if (existingQuote.expertSupplierId !== userId) {
				return res.status(403).json({ message: 'You can only delete your own quotes' });
			}

			// Check if quote can be deleted
			if (existingQuote.status === 'accepted') {
				return res.status(400).json({ message: 'Cannot delete accepted quotes' });
			}

			// Delete the quote and remove its request link in one transaction.
			// A retry can then never find a deleted quote still listed, and a
			// concurrent acceptance has one clear winner.
			const requestRef = existingQuote.requestType === 'work' ? workRequestsDB : materialRequestsDB;
			const deleteOutcome = await getFirestoreClient().runTransaction(
				async (transaction): Promise<'deleted' | 'missing' | 'accepted'> => {
					// Read in the same order as acceptance (request, then quote)
					// so the two transactions do not lock in opposite order.
					const requestDoc = await transaction.get(
						requestRef.getDocumentRef(existingQuote.requestId)
					);
					const quoteDoc = await transaction.get(quotesDB.getDocumentRef(quoteId));
					if (!quoteDoc.exists) return 'missing';
					const currentQuote = quoteDoc.data() as Quote;
					if (currentQuote.status === 'accepted') return 'accepted';

					if (requestDoc.exists) {
						transaction.update(requestRef.getDocumentRef(existingQuote.requestId), {
							quotes: FieldValue.arrayRemove(quoteId),
							updatedAt: new Date().toISOString()
						});
					}
					transaction.delete(quotesDB.getDocumentRef(quoteId));
					return 'deleted';
				}
			);

			if (deleteOutcome === 'missing') {
				return res.status(404).json({ message: 'Quote not found' });
			}
			if (deleteOutcome === 'accepted') {
				return res
					.status(409)
					.json({ message: 'This quote was accepted and can no longer be deleted.' });
			}

			res.json({ message: 'Quote deleted successfully' });
		} catch (error) {
			console.error('Error deleting quote:', error);
			res.status(500).json({ message: 'Failed to delete quote' });
		}
	}
);

// POST /api/quotes/chat/:chatId - Submit quote through chat
router.post(
	'/quotes/chat/:chatId',
	authenticateToken,
	attachmentUpload.array('files', 10),
	async (req: AuthenticatedRequest, res: Response) => {
		const uploadedFilePaths: string[] = [];
		let quotePersisted = false;
		try {
			const { chatId } = req.params;
			const {
				requestId,
				requestType,
				title,
				description,
				amount,
				currency = 'INR',
				validityDays = 30,
				additionalTerms
			} = req.body;

			const userId = req.user!.id;
			const userType = req.user!.userType;

			// Validate required fields
			if (!requestId || !requestType || !title) {
				return res
					.status(400)
					.json({ message: 'Missing required fields: requestId, requestType, title' });
			}

			// Check if user can submit quote
			const { canSubmit, reason } = await canSubmitQuote(requestId, requestType, userId, userType);
			if (!canSubmit) {
				return res.status(403).json({ message: reason });
			}

			// Get chat to verify user is participant
			const chat = await chatsDB.findById(chatId);
			if (!chat) {
				return res.status(404).json({ message: 'Chat not found' });
			}

			if (!chat.participants.includes(userId)) {
				return res.status(403).json({ message: 'You are not a participant in this chat' });
			}

			// Get request details
			const { request } = await validateRequestAccess(requestId, requestType, userId, userType);

			const parsedValidityDays = parseQuoteValidityDays(validityDays);
			if (parsedValidityDays === null) {
				return res.status(400).json({ message: 'validityDays must be a positive integer.' });
			}
			const effectiveValidityDays = parsedValidityDays ?? 30;
			const parsedAmount = parseQuoteAmount(amount);
			if (parsedAmount === null) {
				return res.status(400).json({ message: 'amount must be a non-negative number.' });
			}

			// Calculate validity date
			const validityDate = new Date();
			validityDate.setDate(validityDate.getDate() + effectiveValidityDays);

			// Process uploaded files
			const files = [];
			if (req.files && Array.isArray(req.files)) {
				for (const file of req.files) assertFileContentType(file);
				for (const file of req.files) {
					const { filePath, fileName } = await uploadFile(file);
					uploadedFilePaths.push(filePath);
					files.push({
						fileName: file.originalname,
						filePath: filePath,
						fileType: file.mimetype,
						size: file.size
					});
				}
			}

			// Create the quote and its chat card with one shared message id.
			const quoteId = uuidv4();
			const messageId = uuidv4();
			const quoteMessage: Message = {
				id: messageId,
				senderId: userId,
				content: `${title}${description ? ` - ${description}` : ''}`,
				timestamp: new Date().toISOString(),
				messageType: 'quote',
				quoteId,
				requestId,
				requestType: requestType as 'work' | 'material',
				quoteCurrency: currency,
				quoteValidity: validityDate.toISOString(),
				quoteTitle: title
			};
			if (files.length > 0) quoteMessage.attachments = files;
			if (parsedAmount !== undefined) quoteMessage.quoteAmount = parsedAmount;

			const quote: Quote = {
				id: quoteId,
				requestId,
				requestType,
				expertSupplierId: userId,
				customerId: request.customerId,
				status: 'submitted',
				title: title.trim(),
				currency,
				validityDays: effectiveValidityDays,
				validityDate: validityDate.toISOString(),
				files,
				submittedAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
				version: 1,
				chatId,
				messageId
			};
			const trimmedDescription = typeof description === 'string' ? description.trim() : '';
			if (trimmedDescription) quote.description = trimmedDescription;
			if (parsedAmount !== undefined) quote.amount = parsedAmount;
			const trimmedTerms = typeof additionalTerms === 'string' ? additionalTerms.trim() : '';
			if (trimmedTerms) quote.additionalTerms = trimmedTerms;

			// Publish the quote, its request link, and its chat card together.
			// A Firestore rejection (for example an absent optional field) then
			// rolls back the whole submission instead of reporting a card that
			// was never written.
			const requestRef = requestType === 'work' ? workRequestsDB : materialRequestsDB;
			const chatRef = chatsDB.getDocumentRef(chatId);
			const messageRef = chatRef.collection('messages').doc(messageId);
			const publishOutcome = await getFirestoreClient().runTransaction(
				async (transaction): Promise<'published' | 'conflict' | 'chat-missing'> => {
					const requestDoc = await transaction.get(requestRef.getDocumentRef(requestId));
					const chatDoc = await transaction.get(chatRef);
					if (!chatDoc.exists) return 'chat-missing';
					if (!requestDoc.exists) return 'conflict';
					const currentRequest = requestDoc.data() as WorkRequest | MaterialRequest;
					if (!isQuotingStatus(requestType, currentRequest.status)) return 'conflict';

					transaction.create(quotesDB.getDocumentRef(quoteId), quote);
					const nextStatus =
						currentRequest.status === 'open'
							? requestType === 'work'
								? 'awaiting_quotes'
								: 'quoting'
							: currentRequest.status;
					transaction.update(requestRef.getDocumentRef(requestId), {
						quotes: FieldValue.arrayUnion(quoteId),
						status: nextStatus,
						updatedAt: new Date().toISOString()
					});
					transaction.create(messageRef, quoteMessage);
					transaction.update(chatRef, {
						lastMessage: {
							id: messageId,
							content: quoteMessage.content,
							timestamp: quoteMessage.timestamp,
							senderId: userId
						},
						updatedAt: quoteMessage.timestamp
					});
					return 'published';
				}
			);

			if (publishOutcome === 'chat-missing') {
				await Promise.allSettled(uploadedFilePaths.map((filePath) => deleteUploadedFile(filePath)));
				return res.status(404).json({ message: 'Chat not found' });
			}
			if (publishOutcome === 'conflict') {
				await Promise.allSettled(uploadedFilePaths.map((filePath) => deleteUploadedFile(filePath)));
				return res.status(409).json({ message: 'This request is no longer accepting new quotes.' });
			}
			quotePersisted = true;

			res.status(201).json({
				message: 'Quote submitted successfully',
				quote: {
					...quote,
					messageId
				}
			});
		} catch (error) {
			if (!quotePersisted) {
				await Promise.allSettled(uploadedFilePaths.map((filePath) => deleteUploadedFile(filePath)));
			}
			console.error('Error submitting quote through chat:', error);
			if (error instanceof FileValidationError) {
				return res.status(400).json({ message: error.message });
			}
			res.status(500).json({ message: 'Failed to submit quote' });
		}
	}
);

export default router;
