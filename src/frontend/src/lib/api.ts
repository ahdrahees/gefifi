import { browser } from '$app/environment';
import { getAuthState, type AuthUser } from './states/auth.svelte'; // AuthUser is re-exported alongside the auth state
import { API_BASE_URL } from './config';
import type {
	Chat,
	Message,
	MessagesResponse,
	UserInterestResponse,
	Contract,
	Attachment
} from './types';

// Access VITE_API_URL (set in .env file at the root of the SvelteKit project, e.g., gefifi-2/frontend/.env or gefifi-2/.env)

if (!API_BASE_URL && browser) {
	console.warn(
		'VITE_API_URL is not set in your .env file. Defaulting to http://localhost:3000/api. Ensure your .env file is in the SvelteKit project root.'
	);
}

// Custom Error class for API errors
export interface ApiErrorData {
	message: string;
	cooldownRemaining?: number;
	error?: any; // Can be more specific if backend provides consistent error shapes
	// For example, if backend sends { message: "...", errors: { field: "message" } }
	// errors?: Record<string, string>;
}

export class ApiError extends Error {
	status: number;
	data?: ApiErrorData;

	constructor(message: string, status: number, data?: ApiErrorData) {
		super(message || 'An API error occurred');
		this.name = 'ApiError';
		this.status = status;
		this.data = data;
	}
}

export interface AgentApprovalState {
	id?: string;
	status: 'claimed' | 'completed';
	href?: string;
	label?: string;
	claimedAt?: string;
	completedAt?: string;
	updatedAt?: string;
}

// Core request function
async function request<T = any>( // Default T to any if not specified by caller
	endpoint: string,
	method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
	body?: any,
	requiresAuth: boolean = false,
	isFormData: boolean = false // Special flag for FormData which sets its own Content-Type
): Promise<T> {
	const headers: HeadersInit = {};

	// Set Content-Type header to application/json for POST and PUT requests that have a body
	// but exclude FormData requests since they set their own Content-Type with boundary
	if (!isFormData && body && (method === 'POST' || method === 'PUT')) {
		headers['Content-Type'] = 'application/json';
	}

	if (requiresAuth) {
		const currentAuth = getAuthState(); // Get current auth state synchronously
		const token = currentAuth.token; // Extract token

		if (!token) {
			console.error('API Request Error: No token available for authenticated request to', endpoint);
			// In a real app, this might trigger a redirect to login or refresh token logic.
			throw new ApiError('Authentication token is missing. Please log in.', 401);
		}
		headers['Authorization'] = `Bearer ${token}`;
	}

	const config: RequestInit = {
		method,
		headers
	};

	if (body) {
		config.body = isFormData ? (body as FormData) : JSON.stringify(body);
	}

	const response = await fetch(`${API_BASE_URL}/api${endpoint}`, config);

	if (!response.ok) {
		let errorData: ApiErrorData = { message: `HTTP error! Status: ${response.status}` };
		try {
			const errJson = await response.json();
			errorData = {
				message: errJson.message || `API Error (${response.status})`,
				error: errJson.error || errJson // Store the full error object if available
			};
		} catch (e) {
			// If parsing JSON fails, don't try to read the body again
			errorData.message = `API Error (${response.status}): ${response.statusText}`;
		}
		console.error('API Error:', { endpoint, status: response.status, data: errorData });
		throw new ApiError(errorData.message, response.status, errorData);
	}

	if (response.status === 204) {
		// No Content
		return null as T; // Or resolve with an appropriate value for T if it's not void/null
	}

	return response.json() as Promise<T>;
}

// Type definitions for API payloads and responses (can be expanded and moved to a shared types file)
// These should ideally match backend interfaces.ts

interface LoginCredentials {
	email: string;
	password: string;
}
interface RegisterUserData {
	email: string;
	password: string;
	userType: 'customer' | 'expert' | 'supplier';
	profile: any;
}
interface AuthResponse {
	user: AuthUser;
	token: string;
	message?: string;
}
interface GoogleAuthResponse extends AuthResponse {
	isNewUser: boolean;
}
interface GoogleLoginPayload {
	mockGoogleUser?: any;
	googleTokenId?: string;
	googleCode?: string;
	redirectUri?: string;
	oauthState?: string;
	userTypeForNewUser?: string;
	profileForNewGoogleUser?: any;
}

interface WorkRequestData {
	/* Define based on backend WorkRequest interface */ title: string;
	description: string;
	images?: string[];
	location: string;
	expectedCost?: number;
	timeline?: string;
	materialsSuggested?: string;
	category?: string;
	expirationDate?: string;
}
export interface WorkRequestResponse {
	id: string;
	status: string;
	createdAt: string;
	[key: string]: any;
}

export interface MaterialRequestData {
	title: string;
	description: string;
	deliveryLocation: string;
	deliveryDate?: string;
	linkedWorkRequestId?: string;
	expirationDate?: string;
	attachments?: Attachment[];
	items: {
		itemName: string;
		quantity: string;
		notes?: string;
	}[];
}

export interface MaterialRequestResponse {
	id: string;
	status: string;
	createdAt: string;
	[key: string]: any;
}

export interface UserInterestData {
	targetUserId: string;
	workRequestId?: string;
	materialRequestId?: string;
	predefinedMessageKey?: string;
	initialMessageContent?: string;
}
interface ChatData {
	participantIds: string[];
	workRequestId?: string;
	initialMessageContent?: string;
}
interface ChatMessageData {
	content?: string;
	images?: string[];
	attachments?: Array<{
		fileName: string;
		filePath: string;
		fileType: string;
		size: number;
	}>;
	audioType?: 'voice';
	audioUrl?: string;
	audioDuration?: number;
	messageId?: string;
}

export interface ContractData {
	// Required fields
	customerId: string;
	expertSupplierId: string;
	workDetails: string;
	agreementSummary: string;

	// One of these is required
	workRequestId?: string;
	materialRequestId?: string;

	// Optional fields
	contractDate?: string;

	// Financial Terms
	totalAmount?: number;
	paymentTerms?: string;
	advanceAmount?: number;

	// Timeline
	startDate?: string;
	expectedCompletionDate?: string;

	// Legal & Compliance
	termsAndConditions?: string;
	warrantyPeriod?: string;
	cancellationPolicy?: string;

	// Attachment Management (for updates)
	attachmentManagement?: {
		keepExisting: Array<{
			fileName: string;
			filePath: string;
			fileType: string;
			size: number;
		}>;
		removeExisting: string[];
		hasNewAttachments: boolean;
		newAttachments?: Array<{
			fileName: string;
			filePath: string;
			fileType: string;
			size: number;
		}>;
	};
}
type ContractResponse = Contract;
type ContractStatusUpdatePayload = {
	status:
		| 'draft'
		| 'awaiting_signatures'
		| 'signed'
		| 'in_progress'
		| 'completed'
		| 'disputed'
		| 'cancelled'
		| 'terminated';
};

interface UserProfileUpdateData {
	fullName?: string;
	phoneNumber?: string;
	email?: string; // Top-level email (when signing up via phone)
	location?: string;
	expertise?: string;
	experience?: string;
	companyName?: string;
	category?: string;
	avatar?: File; // Optional avatar file
}

interface UpdateProfileResponse {
	user: AuthUser;
	message: string;
}

interface SendOtpResponse {
	message: string;
	cooldownRemaining?: number;
}

interface VerifyOtpResponse {
	user: AuthUser;
	token: string;
	isNewUser: boolean;
	message?: string;
}

// API client object
const apiClient = {
	// --- Authentication ---
	sendOtp: (phoneNumber: string): Promise<SendOtpResponse> => {
		return request<SendOtpResponse>('/auth/send-otp', 'POST', { phoneNumber });
	},
	verifyOtp: (
		phoneNumber: string,
		otpCode: string,
		userTypeForNewUser?: string
	): Promise<VerifyOtpResponse> => {
		return request<VerifyOtpResponse>('/auth/verify-otp', 'POST', {
			phoneNumber,
			otpCode,
			userTypeForNewUser
		});
	},
	getMe: (): Promise<AuthUser> => {
		return request<AuthUser>('/auth/me', 'GET', undefined, true);
	},
	googleLogin: (payload: GoogleLoginPayload): Promise<GoogleAuthResponse> => {
		return request<GoogleAuthResponse>('/auth/google', 'POST', payload);
	},

	// --- File Upload ---
	uploadFile: (
		formData: FormData
	): Promise<{ filePath: string; fileName: string; message?: string; [key: string]: any }> => {
		return request('/upload', 'POST', formData, true, true);
	},

	// --- Chat File Upload ---
	uploadChatFile: (
		chatId: string,
		formData: FormData
	): Promise<{
		filePath: string;
		fileName: string;
		uniqueFilename: string;
		messageId: string;
		originalName: string;
		mimeType: string;
		size: number;
		message?: string;
		[key: string]: any;
	}> => {
		return request(`/chat/${chatId}/upload-file`, 'POST', formData, true, true);
	},

	// --- Entity Attachments ---
	uploadEntityAttachments: (
		entityType: 'material-requests' | 'contracts' | 'work-requests',
		entityId: string,
		formData: FormData
	): Promise<{
		message: string;
		attachments: Array<{
			fileName: string;
			filePath: string;
			fileType: string;
			size: number;
		}>;
		totalAttachments: number;
	}> => {
		return request(`/attachments/${entityType}/${entityId}`, 'POST', formData, true, true);
	},
	signAttachmentUrls: (urls: string[]): Promise<{ urls: Record<string, string> }> => {
		return request<{ urls: Record<string, string> }>('/attachments/sign', 'POST', { urls }, true);
	},

	// --- Agent Approvals ---
	getAgentApproval: (approvalId: string): Promise<AgentApprovalState> => {
		return request<AgentApprovalState>(`/agent-approvals/${approvalId}`, 'GET', undefined, true);
	},
	claimAgentApproval: (
		approvalId: string,
		claimToken: string,
		action: string
	): Promise<AgentApprovalState> => {
		return request<AgentApprovalState>(
			`/agent-approvals/${approvalId}/claim`,
			'POST',
			{
				claimToken,
				action
			},
			true
		);
	},
	completeAgentApproval: (
		approvalId: string,
		claimToken: string,
		href: string,
		label: string
	): Promise<AgentApprovalState> => {
		return request<AgentApprovalState>(
			`/agent-approvals/${approvalId}/complete`,
			'POST',
			{
				claimToken,
				href,
				label
			},
			true
		);
	},
	releaseAgentApproval: (
		approvalId: string,
		claimToken: string
	): Promise<{ released: boolean }> => {
		return request<{ released: boolean }>(
			`/agent-approvals/${approvalId}/release`,
			'POST',
			{
				claimToken
			},
			true
		);
	},

	// --- Work Requests ---
	getWorkRequests: (): Promise<WorkRequestResponse[]> => {
		return request<WorkRequestResponse[]>('/work-requests', 'GET', undefined, true);
	},
	getWorkRequestsByCustomerId: (customerId: string): Promise<WorkRequestResponse[]> => {
		return request<WorkRequestResponse[]>(
			`/work-requests?customerId=${customerId}`,
			'GET',
			undefined,
			true
		);
	},
	createWorkRequest: (data: WorkRequestData): Promise<WorkRequestResponse> => {
		return request<WorkRequestResponse>('/work-requests', 'POST', data, true);
	},
	getWorkRequestById: (id: string): Promise<WorkRequestResponse> => {
		return request<WorkRequestResponse>(`/work-requests/${id}`, 'GET', undefined, true);
	},
	getRequestById: (
		id: string
	): Promise<{
		type: 'work' | 'material';
		request: WorkRequestResponse | MaterialRequestResponse;
	}> => {
		return request<{
			type: 'work' | 'material';
			request: WorkRequestResponse | MaterialRequestResponse;
		}>(`/requests/${id}`, 'GET', undefined, true);
	},

	// --- Material Requests ---
	getMaterialRequestsByCustomerId: (customerId: string): Promise<MaterialRequestResponse[]> => {
		return request<MaterialRequestResponse[]>(
			`/material-requests?customerId=${customerId}`,
			'GET',
			undefined,
			true
		);
	},
	createMaterialRequest: (data: MaterialRequestData): Promise<MaterialRequestResponse> => {
		return request<MaterialRequestResponse>('/material-requests', 'POST', data, true);
	},
	getMaterialRequestById: (id: string): Promise<MaterialRequestResponse> => {
		return request<MaterialRequestResponse>(`/material-requests/${id}`, 'GET', undefined, true);
	},
	getMaterialRequests: (): Promise<MaterialRequestResponse[]> => {
		return request<MaterialRequestResponse[]>('/material-requests', 'GET', undefined, true);
	},

	// --- Users ---
	getExperts: (): Promise<AuthUser[]> => {
		return request<AuthUser[]>('/users/experts', 'GET', undefined, true);
	},
	getUserProfile: (): Promise<AuthUser> => {
		return request<AuthUser>('/users/me/profile', 'GET', undefined, true);
	},
	updateUserProfile: (data: UserProfileUpdateData): Promise<UpdateProfileResponse> => {
		// Check if avatar file is provided AND it's a new file (not just the existing avatar)
		if (data.avatar && data.avatar instanceof File) {
			// Create FormData for multipart upload
			const formData = new FormData();

			// Add all profile fields to FormData
			Object.keys(data).forEach((key) => {
				if (key === 'avatar') {
					// Add the file with the correct field name
					formData.append('avatar', data.avatar!);
				} else if (data[key as keyof UserProfileUpdateData] !== undefined) {
					// Include empty strings so the backend can clear optional fields.
					formData.append(key, data[key as keyof UserProfileUpdateData] as string);
				}
			});

			return request<UpdateProfileResponse>('/users/me/profile', 'PUT', formData, true, true);
		} else {
			// No avatar file, send as JSON
			const { avatar, ...profileData } = data;
			return request<UpdateProfileResponse>('/users/me/profile', 'PUT', profileData, true);
		}
	},
	getSuppliers: (): Promise<AuthUser[]> => {
		return request<AuthUser[]>('/users/suppliers', 'GET', undefined, true);
	},
	getUserById: (userId: string): Promise<AuthUser> => {
		// This should be an authenticated request as only logged-in users should be fetching profiles.
		return request<AuthUser>(`/users/${userId}`, 'GET', undefined, true);
	},
	sendInterest: (data: UserInterestData): Promise<UserInterestResponse> => {
		return request('/users/interest', 'POST', data, true);
	},

	// --- Auth ---
	getFirebaseToken: (): Promise<{ firebaseToken: string }> => {
		// This endpoint requires the user's session JWT, which is sent automatically by the request helper.
		return request('/auth/firebase-token', 'POST', undefined, true);
	},

	// --- Chat ---
	getUserChats: (): Promise<Chat[]> => {
		return request<Chat[]>('/chat', 'GET', undefined, true);
	},
	createChat: (data: ChatData): Promise<Chat> => {
		return request<Chat>('/chat', 'POST', data, true);
	},
	getChatById: (chatId: string): Promise<Chat> => {
		return request<Chat>(`/chat/${chatId}`, 'GET', undefined, true);
	},
	findChatBetweenUsers: (userId1: string, userId2: string): Promise<{ chat: Chat | null }> => {
		return request<{ chat: Chat | null }>(
			`/chat/find?user1=${userId1}&user2=${userId2}`,
			'GET',
			undefined,
			true
		);
	},
	getChatMessages: (
		chatId: string,
		options?: {
			limit?: number;
			offset?: number;
			latest?: boolean;
			before?: string;
			beforeId?: string;
		}
	): Promise<MessagesResponse> => {
		const params = new URLSearchParams();
		if (options?.limit !== undefined) params.set('limit', String(options.limit));
		if (options?.offset !== undefined) params.set('offset', String(options.offset));
		if (options?.latest) params.set('latest', 'true');
		if (options?.before) params.set('before', options.before);
		if (options?.beforeId) params.set('beforeId', options.beforeId);
		const queryString = params.toString();
		const suffix = queryString ? `?${queryString}` : '';
		return request<MessagesResponse>(`/chat/${chatId}/messages${suffix}`, 'GET', undefined, true);
	},
	signChatVoiceUrl: (chatId: string, audioUrl: string): Promise<{ url: string }> => {
		return request<{ url: string }>(`/chat/${chatId}/voice-url`, 'POST', { audioUrl }, true);
	},
	sendChatMessage: (chatId: string, data: ChatMessageData): Promise<Message> => {
		return request<Message>(`/chat/${chatId}/messages`, 'POST', data, true);
	},

	// --- Contracts ---
	getUserContracts: (): Promise<ContractResponse[]> => {
		return request<ContractResponse[]>('/contracts', 'GET', undefined, true);
	},
	getContractById: (contractId: string): Promise<ContractResponse> => {
		return request<ContractResponse>(`/contracts/${contractId}`, 'GET', undefined, true);
	},
	createContract: (data: ContractData): Promise<ContractResponse> => {
		return request<ContractResponse>('/contracts', 'POST', data, true);
	},
	updateContract: (contractId: string, data: ContractData): Promise<ContractResponse> => {
		return request<ContractResponse>(`/contracts/${contractId}`, 'PUT', data, true);
	},
	signContract: (
		contractId: string,
		options?: {
			// The signing route reads both fields from multipart form data.
			signatureComment?: string;
			signatureFiles?: File[];
		}
	): Promise<ContractResponse> => {
		const signatureComment = options?.signatureComment?.trim();
		const signatureFiles = options?.signatureFiles ?? [];

		if (signatureComment || signatureFiles.length > 0) {
			const formData = new FormData();
			if (signatureComment) formData.append('signatureComment', signatureComment);
			signatureFiles.forEach((file) => formData.append('signatureFiles', file));

			return request<ContractResponse>(
				`/contracts/${contractId}/sign`,
				'PUT',
				formData,
				true,
				true
			);
		}

		return request<ContractResponse>(`/contracts/${contractId}/sign`, 'PUT', undefined, true);
	},
	addContractComment: (
		contractId: string,
		data: {
			comment: string;
			type?: 'general' | 'revision_request' | 'signature_comment';
			files?: File[];
		}
	): Promise<{ message: string; comment: any; contract: ContractResponse }> => {
		const formData = new FormData();
		formData.append('comment', data.comment);
		formData.append('type', data.type || 'general');

		if (data.files && data.files.length > 0) {
			data.files.forEach((file) => {
				formData.append('files', file);
			});
		}

		return request<{ message: string; comment: any; contract: ContractResponse }>(
			`/contracts/${contractId}/comments`,
			'POST',
			formData,
			true,
			true
		);
	},
	updateContractStatus: (
		contractId: string,
		payload: ContractStatusUpdatePayload
	): Promise<ContractResponse> => {
		return request<ContractResponse>(`/contracts/${contractId}/status`, 'PUT', payload, true);
	},

	// --- Contract Linking ---
	linkContract: (
		contractId: string,
		data: {
			linkedContractId: string;
			visibility?: 'private' | 'shared';
			reason?: string;
		}
	): Promise<{ message: string; linkedContract: ContractResponse }> => {
		return request<{ message: string; linkedContract: ContractResponse }>(
			`/contracts/${contractId}/link`,
			'POST',
			data,
			true
		);
	},
	unlinkContract: (contractId: string, linkedContractId: string): Promise<{ message: string }> => {
		return request<{ message: string }>(
			`/contracts/${contractId}/link/${linkedContractId}`,
			'DELETE',
			undefined,
			true
		);
	},
	updateContractLinkVisibility: (
		contractId: string,
		linkedContractId: string,
		visibility: 'private' | 'shared'
	): Promise<{ message: string }> => {
		return request<{ message: string }>(
			`/contracts/${contractId}/link/${linkedContractId}/visibility`,
			'PUT',
			{ visibility },
			true
		);
	},
	getLinkedContracts: (
		contractId: string
	): Promise<{
		contractId: string;
		linkedContracts: Array<{
			id: string;
			contractType: string;
			status: string;
			contractDate: string;
			workDetails: string;
			agreementSummary: string;
			restricted?: boolean;
			error?: string;
			linkMetadata: {
				linkedBy: string;
				linkedAt: string;
				visibility: 'private' | 'shared';
				reason?: string;
			};
		}>;
	}> => {
		return request<{
			contractId: string;
			linkedContracts: Array<{
				id: string;
				contractType: string;
				status: string;
				contractDate: string;
				workDetails: string;
				agreementSummary: string;
				restricted?: boolean;
				error?: string;
				linkMetadata: {
					linkedBy: string;
					linkedAt: string;
					visibility: 'private' | 'shared';
					reason?: string;
				};
			}>;
		}>(`/contracts/${contractId}/linked`, 'GET', undefined, true);
	},
	getContractStatus: (
		contractId: string
	): Promise<{
		id: string;
		contractType: string;
		status: string;
		workRequestId?: string;
		materialRequestId?: string;
		workDetails?: string;
		agreementSummary?: string;
		totalAmount?: number;
		contractDate?: string;
		createdAt: string;
		updatedAt: string;
	}> => {
		return request<{
			id: string;
			contractType: string;
			status: string;
			workRequestId?: string;
			materialRequestId?: string;
			workDetails?: string;
			agreementSummary?: string;
			totalAmount?: number;
			contractDate?: string;
			createdAt: string;
			updatedAt: string;
		}>(`/contracts/${contractId}/status`, 'GET', undefined, true);
	},

	// --- Invitations ---
	inviteToWorkRequest: (
		workRequestId: string,
		data: { userIds: string[]; userType: 'expert' | 'supplier' }
	): Promise<{ message: string }> => {
		return request<{ message: string }>(
			`/work-requests/${workRequestId}/invite`,
			'POST',
			data,
			true
		);
	},
	inviteToMaterialRequest: (
		materialRequestId: string,
		data: { userIds: string[] }
	): Promise<{ message: string }> => {
		return request<{ message: string }>(
			`/material-requests/${materialRequestId}/invite`,
			'POST',
			data,
			true
		);
	},

	// --- Request Status Updates ---
	updateWorkRequestStatus: (
		workRequestId: string,
		status: string
	): Promise<WorkRequestResponse> => {
		return request<WorkRequestResponse>(
			`/work-requests/${workRequestId}/status`,
			'PUT',
			{ status },
			true
		);
	},
	updateMaterialRequestStatus: (
		materialRequestId: string,
		status: string
	): Promise<MaterialRequestResponse> => {
		return request<MaterialRequestResponse>(
			`/material-requests/${materialRequestId}/status`,
			'PUT',
			{ status },
			true
		);
	},

	// --- Request Updates ---
	updateWorkRequest: (
		workRequestId: string,
		data: Partial<WorkRequestData>
	): Promise<WorkRequestResponse> => {
		return request<WorkRequestResponse>(`/work-requests/${workRequestId}`, 'PUT', data, true);
	},
	updateMaterialRequest: (
		materialRequestId: string,
		data: Partial<MaterialRequestData>
	): Promise<MaterialRequestResponse> => {
		return request<MaterialRequestResponse>(
			`/material-requests/${materialRequestId}`,
			'PUT',
			data,
			true
		);
	},

	// --- Quote Management ---
	submitQuote: (formData: FormData): Promise<any> => {
		return request('/quotes', 'POST', formData, true, true);
	},
	getQuotesForRequest: (
		requestId: string,
		requestType: 'work' | 'material'
	): Promise<{ quotes: any[] }> => {
		return request<{ quotes: any[] }>(
			`/quotes/request/${requestId}?requestType=${requestType}`,
			'GET',
			undefined,
			true
		);
	},
	updateQuote: (quoteId: string, data: any): Promise<any> => {
		return request(`/quotes/${quoteId}`, 'PUT', data, true);
	},
	updateQuoteStatus: (quoteId: string, status: string): Promise<any> => {
		return request(`/quotes/${quoteId}/status`, 'PUT', { status }, true);
	},
	reviseQuote: (quoteId: string, formData: FormData): Promise<any> => {
		return request(`/quotes/${quoteId}/revise`, 'POST', formData, true, true);
	},
	deleteQuote: (quoteId: string): Promise<{ message: string }> => {
		return request<{ message: string }>(`/quotes/${quoteId}`, 'DELETE', undefined, true);
	},
	submitQuoteThroughChat: (chatId: string, formData: FormData): Promise<any> => {
		return request(`/quotes/chat/${chatId}`, 'POST', formData, true, true);
	}
};

export default apiClient;
