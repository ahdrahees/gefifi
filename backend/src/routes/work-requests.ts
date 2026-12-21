import { Router, Request, Response } from 'express';
import { FirestoreCollection } from '../data';
import { agentApprovalsDB } from '../data';
import { WorkRequest } from '../interfaces';
import { authenticateToken, AuthenticatedRequest, JwtPayload } from '../auth';
import { sendSystemMessage } from './shared/system-messages';
import { isSelectedProvider } from './shared/provider-selection';
import crypto from 'crypto';

// Initialize databases
const workRequestsDB = new FirestoreCollection<WorkRequest>('workRequests');

const router = Router();

/** Statuses an expert may discover and express interest in without an invite. */
export const WORK_DISCOVERY_STATUSES: readonly string[] = [
	'open',
	'in_discussion',
	'awaiting_quotes'
];

/**
 * Shared visibility for the list, generic request, and detail routes so a
 * request that appears in discovery can also be opened. Experts see the
 * quoting statuses; suppliers get read-only access to open work requests;
 * customers only see their own.
 */

/** Providers who have not expressed interest only see a coarse location. */
export function redactWorkRequestLocation(request: WorkRequest, user: JwtPayload): WorkRequest {
	const canSeeExact =
		request.customerId === user.id ||
		Boolean(request.interestedExperts?.includes(user.id)) ||
		Boolean(request.invitedExperts?.includes(user.id));
	if (canSeeExact) return request;
	return { ...request, location: 'Location shared after interest' };
}

export function canViewWorkRequest(
	request: WorkRequest,
	user: Pick<JwtPayload, 'id' | 'userType'>
): boolean {
	if (request.customerId === user.id) return true;
	if (request.interestedExperts?.includes(user.id)) return true;
	if (request.invitedExperts?.includes(user.id)) return true;
	if (user.userType === 'expert') return WORK_DISCOVERY_STATUSES.includes(request.status);
	if (user.userType === 'supplier') return request.status === 'open';
	return false;
}

// Helper function to auto-expire work requests whose deadlines have passed
export async function checkAndExpireWorkRequests(requests: WorkRequest[]): Promise<WorkRequest[]> {
	const now = new Date();
	const activeStatuses = ['open', 'in_discussion', 'awaiting_quotes'];

	return Promise.all(
		requests.map(async (req) => {
			if (
				req.expirationDate &&
				activeStatuses.includes(req.status) &&
				new Date(req.expirationDate).getTime() <= now.getTime()
			) {
				const updatedStatus = 'expired' as const;
				const updatedAt = now.toISOString();
				try {
					await workRequestsDB.update(req.id, {
						status: updatedStatus,
						updatedAt
					});
					return { ...req, status: updatedStatus, updatedAt };
				} catch (e) {
					console.error(`Failed to auto-expire work request ${req.id}:`, e);
				}
			}
			return req;
		})
	);
}

// --- Work Request Endpoints ---
// Authenticated users can only see their own requests or open requests (for experts)
router.get(
	'/work-requests',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const { customerId } = req.query as { customerId?: string };
			const collection = workRequestsDB.getCollectionRef();
			let workRequests: WorkRequest[];

			// Authorization: Users can only query their own customerId or see open requests
			if (customerId) {
				// Only allow querying your own requests
				if (customerId !== user.id) {
					return res
						.status(403)
						.json({ message: 'Forbidden. You can only view your own work requests.' });
				}
				const snapshot = await collection.where('customerId', '==', customerId).get();
				workRequests = snapshot.docs.map((doc) => doc.data() as WorkRequest);
			} else {
				// Experts see the quoting statuses plus requests they are involved
				// in; suppliers get read-only access to open requests; customers
				// only their own. Keep this in sync with the detail route.
				const queries = [
					collection.where('customerId', '==', user.id).get(),
					collection.where('interestedExperts', 'array-contains', user.id).get(),
					collection.where('invitedExperts', 'array-contains', user.id).get()
				];
				if (user.userType === 'expert') {
					queries.push(collection.where('status', 'in', [...WORK_DISCOVERY_STATUSES]).get());
				} else if (user.userType === 'supplier') {
					queries.push(collection.where('status', '==', 'open').get());
				}
				const snapshots = await Promise.all(queries);
				const requestsById = new Map<string, WorkRequest>();
				for (const snapshot of snapshots) {
					for (const doc of snapshot.docs) {
						const request = doc.data() as WorkRequest;
						requestsById.set(request.id, request);
					}
				}
				workRequests = [...requestsById.values()];
			}

			// Check and auto-expire requests before applying visibility, so a
			// request that just expired leaves discovery in the same response.
			workRequests = await checkAndExpireWorkRequests(workRequests);
			if (!customerId) {
				workRequests = workRequests.filter((request: WorkRequest) =>
					canViewWorkRequest(request, user)
				);
			}

			const sortedWorkRequests = workRequests.sort(
				(a: WorkRequest, b: WorkRequest) =>
					new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
			);
			res
				.status(200)
				.json(sortedWorkRequests.map((request) => redactWorkRequestLocation(request, user)));
		} catch (error: unknown) {
			console.error('Error fetching work requests:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to fetch work requests.', error: errorMessage });
		}
	}
);

router.post(
	'/work-requests',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			if (user.userType !== 'customer') {
				return res
					.status(403)
					.json({ message: 'Forbidden. Only customers can create work requests.' });
			}
			const {
				title,
				description,
				images,
				location,
				expectedCost,
				timeline,
				materialsSuggested,
				category,
				expirationDate,
				approvalId
			} = req.body;
			if (!title || !description || !location) {
				return res.status(400).json({ message: 'Title, description, and location are required.' });
			}
			if (typeof title !== 'string' || title.trim().length > 140) {
				return res.status(400).json({ message: 'Title must be 140 characters or fewer.' });
			}

			// Agent approval cards supply an idempotency key. A retry after a
			// lost response must return the already-created request instead of
			// creating a second one.
			if (approvalId !== undefined) {
				if (typeof approvalId !== 'string' || !approvalId) {
					return res.status(400).json({ message: 'approvalId must be a non-empty string.' });
				}
				const approval = await agentApprovalsDB.findById(approvalId);
				if (!approval || approval.userId !== user.id || approval.action !== 'work_request') {
					return res.status(403).json({ message: 'Invalid approval reference.' });
				}
				const existingSnapshot = await workRequestsDB
					.getCollectionRef()
					.where('approvalId', '==', approvalId)
					.limit(1)
					.get();
				const existing = existingSnapshot.empty
					? undefined
					: (existingSnapshot.docs[0].data() as WorkRequest);
				if (existing) {
					return res.status(200).json(existing);
				}
			}
			if (
				images &&
				(!Array.isArray(images) || !images.every((img: string) => typeof img === 'string'))
			) {
				return res
					.status(400)
					.json({ message: 'Images must be an array of strings (file paths).' });
			}
			if (expectedCost !== undefined && typeof expectedCost !== 'number') {
				return res.status(400).json({ message: 'Expected cost must be a number if provided.' });
			}
			if (expirationDate) {
				if (isNaN(Date.parse(expirationDate))) {
					return res
						.status(400)
						.json({ message: 'Expiration date must be a valid date string if provided.' });
				}
				const todayStart = new Date();
				todayStart.setHours(0, 0, 0, 0);
				if (new Date(expirationDate).getTime() < todayStart.getTime()) {
					return res.status(400).json({ message: 'Expiration date cannot be in the past.' });
				}
			}
			const now = new Date().toISOString();
			const workRequestId = approvalId || crypto.randomUUID();
			const newWorkRequest: WorkRequest = {
				id: workRequestId,
				customerId: user.id,
				title,
				description,
				images: images || [],
				location,
				timeline: timeline || '',
				materialsSuggested: materialsSuggested || '',
				status: 'open',
				createdAt: now,
				updatedAt: now,
				category: category || 'General Construction',
				interestedExperts: [],
				invitedExperts: []
			};
			// A blank budget is "not set", not ₹0. Keep the field absent so the
			// detail page renders its em dash instead of a misleading amount.
			if (expectedCost !== undefined) newWorkRequest.expectedCost = expectedCost;
			if (expirationDate) {
				newWorkRequest.expirationDate = new Date(expirationDate).toISOString();
			}
			if (approvalId) {
				newWorkRequest.approvalId = approvalId;
			}
			const result = approvalId
				? await workRequestsDB.createIfAbsent(newWorkRequest)
				: { created: true, item: await workRequestsDB.create(newWorkRequest) };
			if (!result.created) {
				return res.status(200).json(result.item);
			}
			res.status(201).json(result.item);
		} catch (error: unknown) {
			console.error('Error creating work request:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			if (errorMessage.includes('already exists')) {
				return res.status(409).json({ message: errorMessage });
			}
			res.status(500).json({ message: 'Failed to create work request.', error: errorMessage });
		}
	}
);

router.get(
	'/work-requests/:id',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const workRequestId = req.params.id;
			if (!workRequestId) {
				return res.status(400).json({ message: 'Work request ID parameter is required.' });
			}
			let workRequest = await workRequestsDB.findById(workRequestId);
			if (!workRequest) {
				return res.status(404).json({ message: 'Work request not found.' });
			}
			// Run auto-expiration check
			const expiredRequests = await checkAndExpireWorkRequests([workRequest]);
			workRequest = expiredRequests[0];

			// Authorization mirrors the list route: customers only their own,
			// experts the quoting statuses, suppliers open requests read-only.
			if (!canViewWorkRequest(workRequest, user)) {
				return res
					.status(403)
					.json({ message: 'Forbidden. You do not have access to this work request.' });
			}

			res.status(200).json(redactWorkRequestLocation(workRequest, user));
		} catch (error: unknown) {
			console.error(`Error fetching work request ${req.params.id}:`, error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to fetch work request.', error: errorMessage });
		}
	}
);

// PUT /api/work-requests/:id - Update work request
router.put(
	'/work-requests/:id',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const workRequestId = req.params.id;
			const updateData = req.body;

			if (!workRequestId) {
				return res.status(400).json({ message: 'Work request ID parameter is required.' });
			}

			const workRequest = await workRequestsDB.findById(workRequestId);
			if (!workRequest) {
				return res.status(404).json({ message: 'Work request not found.' });
			}

			// Check permissions - only customer can update and only if status is 'open'
			if (user.id !== workRequest.customerId) {
				return res
					.status(403)
					.json({ message: 'You do not have permission to update this work request.' });
			}

			if (workRequest.status !== 'open') {
				return res.status(400).json({ message: 'Only open work requests can be edited.' });
			}

			if (updateData.expirationDate) {
				if (isNaN(Date.parse(updateData.expirationDate))) {
					return res
						.status(400)
						.json({ message: 'Expiration date must be a valid date string if provided.' });
				}
				const todayStart = new Date();
				todayStart.setHours(0, 0, 0, 0);
				if (new Date(updateData.expirationDate).getTime() < todayStart.getTime()) {
					return res.status(400).json({ message: 'Expiration date cannot be in the past.' });
				}
			}

			if (
				updateData.title !== undefined &&
				(typeof updateData.title !== 'string' || updateData.title.trim().length > 140)
			) {
				return res.status(400).json({ message: 'Title must be 140 characters or fewer.' });
			}

			// Validate and sanitize update data
			const allowedFields = [
				'title',
				'description',
				'location',
				'category',
				'expectedCost',
				'timeline',
				'materialsSuggested',
				'images',
				'expirationDate'
			];
			const sanitizedData: any = {};

			for (const field of allowedFields) {
				if (updateData[field] !== undefined) {
					if (field === 'expirationDate' && updateData[field]) {
						sanitizedData[field] = new Date(updateData[field]).toISOString();
					} else {
						sanitizedData[field] = updateData[field];
					}
				}
			}

			// Add updatedAt timestamp
			sanitizedData.updatedAt = new Date().toISOString();

			const updatedWorkRequest = await workRequestsDB.update(workRequestId, sanitizedData);

			if (!updatedWorkRequest) {
				return res.status(500).json({ message: 'Failed to update work request.' });
			}

			res.status(200).json(updatedWorkRequest);
		} catch (error: unknown) {
			console.error('Error updating work request:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to update work request.', error: errorMessage });
		}
	}
);

// PUT /api/work-requests/:id/status - Update work request status
router.put(
	'/work-requests/:id/status',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const workRequestId = req.params.id;
			const { status } = req.body;

			if (!workRequestId) {
				return res.status(400).json({ message: 'Work request ID parameter is required.' });
			}

			if (!status) {
				return res.status(400).json({ message: 'Status is required.' });
			}
			const validStatuses = [
				'open',
				'in_discussion',
				'awaiting_quotes',
				'contracted',
				'in_progress',
				'completed',
				'cancelled',
				'disputed',
				'closed'
			];
			if (typeof status !== 'string' || !validStatuses.includes(status)) {
				return res.status(400).json({ message: 'Invalid status value.' });
			}

			const workRequest = await workRequestsDB.findById(workRequestId);
			if (!workRequest) {
				return res.status(404).json({ message: 'Work request not found.' });
			}

			// Check permissions - only customer or associated expert can update status
			const isCustomer = user.id === workRequest.customerId;
			const isAssociatedExpert =
				workRequest.interestedExperts?.includes(user.id) ||
				workRequest.invitedExperts?.includes(user.id);

			if (!isCustomer && !isAssociatedExpert) {
				return res
					.status(403)
					.json({ message: 'You do not have permission to update this work request.' });
			}

			if (!isCustomer) {
				const providerStatuses = ['in_progress', 'completed', 'disputed'];
				if (!providerStatuses.includes(status)) {
					return res.status(403).json({
						message: 'Experts can only start, complete, or dispute a contracted request.'
					});
				}
				if (!(await isSelectedProvider(workRequestId, 'work', user.id))) {
					return res
						.status(403)
						.json({ message: 'Only the selected expert can update this request.' });
				}
				const providerTransitions: Record<string, string[]> = {
					in_progress: ['contracted'],
					completed: ['in_progress'],
					disputed: ['in_progress']
				};
				if (!providerTransitions[status]?.includes(workRequest.status)) {
					return res.status(400).json({
						message: `This action is not available while the request is '${workRequest.status}'.`
					});
				}
			}

			const now = new Date().toISOString();
			const updatedWorkRequest = await workRequestsDB.update(workRequestId, {
				status: status as WorkRequest['status'],
				updatedAt: now
			});

			if (!updatedWorkRequest) {
				return res.status(500).json({ message: 'Failed to update work request status.' });
			}

			// Send system message to related chats
			if (isCustomer) {
				// Notify interested experts
				const interestedUsers = [
					...(workRequest.interestedExperts || []),
					...(workRequest.invitedExperts || [])
				];
				for (const expertId of interestedUsers) {
					await sendSystemMessage(
						user.id,
						expertId,
						`Work request "${workRequest.title}" status updated to: ${status}`,
						{ ExpertRequestId: workRequest.id }
					);
				}
			} else if (isAssociatedExpert) {
				// Notify customer
				await sendSystemMessage(
					user.id,
					workRequest.customerId,
					`Work request "${workRequest.title}" status updated to: ${status}`,
					{ ExpertRequestId: workRequest.id }
				);
			}

			res.status(200).json(updatedWorkRequest);
		} catch (error: unknown) {
			console.error('Error updating work request status:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res
				.status(500)
				.json({ message: 'Failed to update work request status.', error: errorMessage });
		}
	}
);

export default router;
