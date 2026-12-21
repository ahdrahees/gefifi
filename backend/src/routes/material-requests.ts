import { Router, Request, Response } from 'express';
import { FirestoreCollection } from '../data';
import { agentApprovalsDB } from '../data';
import { MaterialRequest } from '../interfaces';
import { authenticateToken, AuthenticatedRequest, JwtPayload } from '../auth';
import { sendSystemMessage } from './shared/system-messages';
import { isSelectedProvider } from './shared/provider-selection';
import crypto from 'crypto';

// Initialize databases
const materialRequestsDB = new FirestoreCollection<MaterialRequest>('materialRequests');

const router = Router();

/**
 * Quantities are free-form strings with units ("5 bags", "500 ft"). Validate
 * the leading positive number without discarding the unit.
 */
function hasPositiveQuantity(value: unknown): boolean {
	if (typeof value !== 'string' && typeof value !== 'number') return false;
	const text = String(value).trim().replace(',', '.');
	if (!text) return false;
	const match = text.match(/^(\d*\.?\d+)/);
	if (!match) return false;
	const amount = Number(match[1]);
	return Number.isFinite(amount) && amount > 0;
}

/** Statuses a supplier may discover and express interest in without an invite. */
export const MATERIAL_DISCOVERY_STATUSES: readonly string[] = ['open', 'quoting'];

/**
 * Shared visibility for the list, generic request, and detail routes so a
 * request that appears in discovery can also be opened. Suppliers see the
 * quoting statuses; experts get read-only access to open material requests;
 * customers only see their own.
 */

/** Suppliers who have not expressed interest only see a coarse location. */
export function redactMaterialRequestLocation(
	request: MaterialRequest,
	user: JwtPayload
): MaterialRequest {
	const canSeeExact =
		request.customerId === user.id ||
		Boolean(request.interestedSuppliers?.includes(user.id)) ||
		Boolean(request.invitedSuppliers?.includes(user.id));
	if (canSeeExact) return request;
	return { ...request, deliveryLocation: 'Location shared after interest' };
}

export function canViewMaterialRequest(
	request: MaterialRequest,
	user: Pick<JwtPayload, 'id' | 'userType'>
): boolean {
	if (request.customerId === user.id) return true;
	if (request.interestedSuppliers?.includes(user.id)) return true;
	if (request.invitedSuppliers?.includes(user.id)) return true;
	if (user.userType === 'supplier') return MATERIAL_DISCOVERY_STATUSES.includes(request.status);
	if (user.userType === 'expert') return request.status === 'open';
	return false;
}

// Helper function to auto-expire material requests whose deadlines have passed
export async function checkAndExpireMaterialRequests(
	requests: MaterialRequest[]
): Promise<MaterialRequest[]> {
	const now = new Date();
	const activeStatuses = ['open', 'quoting', 'ordered'];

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
					await materialRequestsDB.update(req.id, {
						status: updatedStatus,
						updatedAt
					});
					return { ...req, status: updatedStatus, updatedAt };
				} catch (e) {
					console.error(`Failed to auto-expire material request ${req.id}:`, e);
				}
			}
			return req;
		})
	);
}

// --- Material Request Endpoints ---
// Authenticated users can only see their own requests or open requests (for suppliers)
router.get(
	'/material-requests',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const { customerId } = req.query as { customerId?: string };
			const collection = materialRequestsDB.getCollectionRef();
			let materialRequests: MaterialRequest[];

			// Authorization: Users can only query their own customerId or see open requests
			if (customerId) {
				// Only allow querying your own requests
				if (customerId !== user.id) {
					return res
						.status(403)
						.json({ message: 'Forbidden. You can only view your own material requests.' });
				}
				const snapshot = await collection.where('customerId', '==', customerId).get();
				materialRequests = snapshot.docs.map((doc) => doc.data() as MaterialRequest);
			} else {
				// Suppliers see the quoting statuses plus requests they are
				// involved in; experts get read-only access to open requests;
				// customers only their own. Keep this in sync with the detail route.
				const queries = [
					collection.where('customerId', '==', user.id).get(),
					collection.where('interestedSuppliers', 'array-contains', user.id).get(),
					collection.where('invitedSuppliers', 'array-contains', user.id).get()
				];
				if (user.userType === 'supplier') {
					queries.push(collection.where('status', 'in', [...MATERIAL_DISCOVERY_STATUSES]).get());
				} else if (user.userType === 'expert') {
					queries.push(collection.where('status', '==', 'open').get());
				}
				const snapshots = await Promise.all(queries);
				const requestsById = new Map<string, MaterialRequest>();
				for (const snapshot of snapshots) {
					for (const doc of snapshot.docs) {
						const request = doc.data() as MaterialRequest;
						requestsById.set(request.id, request);
					}
				}
				materialRequests = [...requestsById.values()];
			}

			// Auto-expire requests before applying visibility, so a request that
			// just expired leaves discovery in the same response.
			materialRequests = await checkAndExpireMaterialRequests(materialRequests);
			if (!customerId) {
				materialRequests = materialRequests.filter((request: MaterialRequest) =>
					canViewMaterialRequest(request, user)
				);
			}

			const sortedMaterialRequests = materialRequests.sort(
				(a: MaterialRequest, b: MaterialRequest) =>
					new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
			);
			res
				.status(200)
				.json(
					sortedMaterialRequests.map((request) => redactMaterialRequestLocation(request, user))
				);
		} catch (error: unknown) {
			console.error('Error fetching material requests:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to fetch material requests.', error: errorMessage });
		}
	}
);

// POST a new material request
router.post(
	'/material-requests',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			if (user.userType !== 'customer') {
				return res
					.status(403)
					.json({ message: 'Forbidden. Only customers can create material requests.' });
			}

			const {
				title,
				description,
				deliveryLocation,
				deliveryDate,
				linkedWorkRequestId,
				items,
				expirationDate,
				approvalId
			} = req.body;

			if (
				!title ||
				!description ||
				!deliveryLocation ||
				!items ||
				!Array.isArray(items) ||
				items.length === 0
			) {
				return res.status(400).json({
					message: 'Title, description, delivery location, and at least one item are required.'
				});
			}
			if (typeof title !== 'string' || title.trim().length > 140) {
				return res.status(400).json({ message: 'Title must be 140 characters or fewer.' });
			}

			// Basic validation for items array
			for (const item of items) {
				if (
					typeof item?.itemName !== 'string' ||
					!item.itemName.trim() ||
					!hasPositiveQuantity(item?.quantity)
				) {
					return res.status(400).json({
						message: 'Each item must have an itemName and a quantity greater than zero.'
					});
				}
			}

			// Agent approval cards supply an idempotency key. A retry after a
			// lost response must return the already-created request.
			if (approvalId !== undefined) {
				if (typeof approvalId !== 'string' || !approvalId) {
					return res.status(400).json({ message: 'approvalId must be a non-empty string.' });
				}
				const approval = await agentApprovalsDB.findById(approvalId);
				if (!approval || approval.userId !== user.id || approval.action !== 'material_request') {
					return res.status(403).json({ message: 'Invalid approval reference.' });
				}
				const existingSnapshot = await materialRequestsDB
					.getCollectionRef()
					.where('approvalId', '==', approvalId)
					.limit(1)
					.get();
				const existing = existingSnapshot.empty
					? undefined
					: (existingSnapshot.docs[0].data() as MaterialRequest);
				if (existing) {
					return res.status(200).json(existing);
				}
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
			const materialRequestId = approvalId || crypto.randomUUID();

			// Construct material request object, only including defined values (Firestore-safe)
			const newMaterialRequest: any = {
				id: materialRequestId,
				customerId: user.id,
				title,
				description,
				deliveryLocation,
				items,
				status: 'open',
				createdAt: now,
				updatedAt: now,
				interestedSuppliers: []
			};

			// Only include optional fields if they have values
			if (deliveryDate) {
				newMaterialRequest.deliveryDate = deliveryDate;
			}
			if (linkedWorkRequestId) {
				newMaterialRequest.linkedWorkRequestId = linkedWorkRequestId;
			}
			if (expirationDate) {
				newMaterialRequest.expirationDate = new Date(expirationDate).toISOString();
			}
			if (approvalId) {
				newMaterialRequest.approvalId = approvalId;
			}

			const result = approvalId
				? await materialRequestsDB.createIfAbsent(newMaterialRequest)
				: { created: true, item: await materialRequestsDB.create(newMaterialRequest) };
			if (!result.created) {
				return res.status(200).json(result.item);
			}
			res.status(201).json(result.item);
		} catch (error: unknown) {
			console.error('Error creating material request:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to create material request.', error: errorMessage });
		}
	}
);

router.get(
	'/material-requests/:id',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const materialRequestId = req.params.id;
			if (!materialRequestId) {
				return res.status(400).json({ message: 'Material request ID parameter is required.' });
			}
			let materialRequest = await materialRequestsDB.findById(materialRequestId);
			if (!materialRequest) {
				return res.status(404).json({ message: 'Material request not found.' });
			}
			// Run auto-expiration check
			const expiredRequests = await checkAndExpireMaterialRequests([materialRequest]);
			materialRequest = expiredRequests[0];

			// Authorization mirrors the list route: customers only their own,
			// suppliers the quoting statuses, experts open requests read-only.
			if (!canViewMaterialRequest(materialRequest, user)) {
				return res
					.status(403)
					.json({ message: 'Forbidden. You do not have access to this material request.' });
			}

			res.status(200).json(redactMaterialRequestLocation(materialRequest, user));
		} catch (error: unknown) {
			console.error(`Error fetching material request ${req.params.id}:`, error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to fetch material request.', error: errorMessage });
		}
	}
);

// PUT /api/material-requests/:id - Update material request
router.put(
	'/material-requests/:id',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const materialRequestId = req.params.id;
			const updateData = req.body;

			if (!materialRequestId) {
				return res.status(400).json({ message: 'Material request ID parameter is required.' });
			}

			const materialRequest = await materialRequestsDB.findById(materialRequestId);
			if (!materialRequest) {
				return res.status(404).json({ message: 'Material request not found.' });
			}

			// Check permissions - only customer can update and only if status is 'open'
			if (user.id !== materialRequest.customerId) {
				return res
					.status(403)
					.json({ message: 'You do not have permission to update this material request.' });
			}

			if (materialRequest.status !== 'open') {
				return res.status(400).json({ message: 'Only open material requests can be edited.' });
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

			if (updateData.items !== undefined) {
				if (!Array.isArray(updateData.items) || updateData.items.length === 0) {
					return res.status(400).json({ message: 'At least one item is required.' });
				}
				for (const item of updateData.items) {
					if (
						typeof item?.itemName !== 'string' ||
						!item.itemName.trim() ||
						!hasPositiveQuantity(item?.quantity)
					) {
						return res.status(400).json({
							message: 'Each item must have an itemName and a quantity greater than zero.'
						});
					}
				}
			}

			// Validate and sanitize update data
			const allowedFields = [
				'title',
				'description',
				'deliveryLocation',
				'deliveryDate',
				'linkedWorkRequestId',
				'items',
				'attachments',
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

			const updatedMaterialRequest = await materialRequestsDB.update(
				materialRequestId,
				sanitizedData
			);

			if (!updatedMaterialRequest) {
				return res.status(500).json({ message: 'Failed to update material request.' });
			}

			res.status(200).json(updatedMaterialRequest);
		} catch (error: unknown) {
			console.error('Error updating material request:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res.status(500).json({ message: 'Failed to update material request.', error: errorMessage });
		}
	}
);

// PUT /api/material-requests/:id/status - Update material request status
router.put(
	'/material-requests/:id/status',
	authenticateToken,
	async (req: AuthenticatedRequest, res: Response) => {
		try {
			const user = req.user as JwtPayload;
			const materialRequestId = req.params.id;
			const { status } = req.body;

			if (!materialRequestId) {
				return res.status(400).json({ message: 'Material request ID parameter is required.' });
			}

			if (!status) {
				return res.status(400).json({ message: 'Status is required.' });
			}
			const validStatuses = ['open', 'quoting', 'ordered', 'contracted', 'completed', 'cancelled'];
			if (typeof status !== 'string' || !validStatuses.includes(status)) {
				return res.status(400).json({ message: 'Invalid status value.' });
			}

			const materialRequest = await materialRequestsDB.findById(materialRequestId);
			if (!materialRequest) {
				return res.status(404).json({ message: 'Material request not found.' });
			}

			// Check permissions - only customer or associated supplier can update status
			const isCustomer = user.id === materialRequest.customerId;
			const isAssociatedSupplier =
				materialRequest.interestedSuppliers?.includes(user.id) ||
				materialRequest.invitedSuppliers?.includes(user.id);

			if (!isCustomer && !isAssociatedSupplier) {
				return res
					.status(403)
					.json({ message: 'You do not have permission to update this material request.' });
			}

			if (!isCustomer) {
				const supplierStatuses = ['contracted', 'completed', 'cancelled'];
				if (!supplierStatuses.includes(status)) {
					return res.status(403).json({
						message: 'Suppliers can only accept, complete, or cancel a contracted order.'
					});
				}
				if (!(await isSelectedProvider(materialRequestId, 'material', user.id))) {
					return res
						.status(403)
						.json({ message: 'Only the selected supplier can update this request.' });
				}
				const supplierTransitions: Record<string, string[]> = {
					contracted: ['ordered'],
					completed: ['contracted'],
					cancelled: ['contracted']
				};
				if (!supplierTransitions[status]?.includes(materialRequest.status)) {
					return res.status(400).json({
						message: `This action is not available while the request is '${materialRequest.status}'.`
					});
				}
			}

			const now = new Date().toISOString();
			const updatedMaterialRequest = await materialRequestsDB.update(materialRequestId, {
				status: status as MaterialRequest['status'],
				updatedAt: now
			});

			if (!updatedMaterialRequest) {
				return res.status(500).json({ message: 'Failed to update material request status.' });
			}

			// Send system message to related chats
			if (isCustomer) {
				// Notify interested suppliers
				const interestedUsers = [
					...(materialRequest.interestedSuppliers || []),
					...(materialRequest.invitedSuppliers || [])
				];
				for (const supplierId of interestedUsers) {
					await sendSystemMessage(
						user.id,
						supplierId,
						`Material request "${materialRequest.title}" status updated to: ${status}`,
						{ MaterialRequestId: materialRequest.id }
					);
				}
			} else if (isAssociatedSupplier) {
				// Notify customer
				await sendSystemMessage(
					user.id,
					materialRequest.customerId,
					`Material request "${materialRequest.title}" status updated to: ${status}`,
					{ MaterialRequestId: materialRequest.id }
				);
			}

			res.status(200).json(updatedMaterialRequest);
		} catch (error: unknown) {
			console.error('Error updating material request status:', error);
			const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
			res
				.status(500)
				.json({ message: 'Failed to update material request status.', error: errorMessage });
		}
	}
);

export default router;
