import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';
import AgentApprovalCard from './AgentApprovalCard.svelte';
import apiClient from '$lib/api';
import { takeRequestDraft } from '$lib/requests/draftHandoff';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

vi.mock('$lib/api', () => ({
	default: {
		createWorkRequest: vi.fn(),
		createMaterialRequest: vi.fn(),
		createContract: vi.fn(),
		sendChatMessage: vi.fn(),
		updateQuoteStatus: vi.fn(),
		uploadFile: vi.fn(),
		uploadEntityAttachments: vi.fn(),
		getAgentApproval: vi.fn(),
		claimAgentApproval: vi.fn(),
		completeAgentApproval: vi.fn(),
		releaseAgentApproval: vi.fn()
	}
}));

const approval = {
	id: 'approval-1',
	action: 'work_request' as const,
	title: 'Create work request',
	summary: ['Bathroom leak', 'HSR Layout', 'Plumbing'],
	payload: {
		title: 'Bathroom leak',
		description: 'Leak under the washbasin',
		location: 'HSR Layout',
		category: 'Plumbing',
		images: []
	},
	attachments: [],
	payload_hash: 'abc123'
};

const quoteApproval = {
	id: 'approval-quote',
	action: 'quote_accept' as const,
	title: 'Accept quote',
	summary: ['Bathroom fittings', 'Ganesh', '₹12000'],
	payload: {
		quoteId: 'quote-1',
		quoteTitle: 'Bathroom fittings',
		amount: 12000,
		providerName: 'Ganesh',
		requestId: 'request-1',
		requestType: 'work'
	},
	attachments: [],
	payload_hash: 'def456'
};

const materialApproval = {
	id: 'approval-material',
	action: 'material_request' as const,
	title: 'Create material request',
	summary: ['Cement', 'HSR Layout', '1 item(s)', '1 attachment(s)'],
	payload: {
		title: 'Cement',
		description: '5 bags of cement',
		deliveryLocation: 'HSR Layout',
		items: [{ itemName: 'Cement', quantity: '5 bags' }]
	},
	attachments: ['image.png'],
	payload_hash: 'ghi789'
};

const artifacts = {
	'actual-photo.png': {
		inlineData: {
			displayName: 'actual-photo.png',
			mimeType: 'image/png',
			data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zq9sAAAAASUVORK5CYII='
		}
	}
};

describe('AgentApprovalCard', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		window.localStorage.clear();
		window.sessionStorage.clear();
		vi.mocked(apiClient.getAgentApproval).mockRejectedValue(new Error('not found'));
		vi.mocked(apiClient.claimAgentApproval).mockResolvedValue({ status: 'claimed' });
		vi.mocked(apiClient.completeAgentApproval).mockResolvedValue({ status: 'completed' });
		vi.mocked(apiClient.releaseAgentApproval).mockResolvedValue({ released: true });
		vi.mocked(apiClient.createWorkRequest).mockResolvedValue({
			id: 'request-1',
			status: 'open',
			createdAt: '2026-11-22T00:00:00.000Z'
		});
	});

	it('does not create anything until the human presses Confirm', async () => {
		render(AgentApprovalCard, { approval, artifacts: {} });

		expect(apiClient.createWorkRequest).not.toHaveBeenCalled();

		await fireEvent.click(screen.getByRole('button', { name: 'Create request' }));

		await waitFor(() => {
			expect(apiClient.createWorkRequest).toHaveBeenCalledWith(
				expect.objectContaining({ title: 'Bathroom leak' })
			);
		});
	});

	it('shows the confirmed state after a successful create', async () => {
		render(AgentApprovalCard, { approval, artifacts: {} });

		await fireEvent.click(screen.getByRole('button', { name: 'Create request' }));

		await waitFor(() => {
			expect(screen.getByText('Request created')).toBeTruthy();
		});
		expect(screen.getByText('Confirmed')).toBeTruthy();
		expect(screen.queryByText('Needs approval')).toBeNull();
		expect(apiClient.completeAgentApproval).toHaveBeenCalledWith(
			'approval-1',
			expect.any(String),
			'/requests/request-1?type=work',
			'Request created'
		);
	});

	it('accepts a quote only after the human presses Accept', async () => {
		vi.mocked(apiClient.updateQuoteStatus).mockResolvedValue({});

		render(AgentApprovalCard, { approval: quoteApproval, artifacts: {} });

		expect(apiClient.updateQuoteStatus).not.toHaveBeenCalled();

		await fireEvent.click(screen.getByRole('button', { name: 'Accept quote' }));

		await waitFor(() => {
			expect(apiClient.updateQuoteStatus).toHaveBeenCalledWith('quote-1', 'accepted');
			expect(screen.getByText('Quote accepted')).toBeTruthy();
		});
		expect(apiClient.completeAgentApproval).toHaveBeenCalledWith(
			'approval-quote',
			expect.any(String),
			'/requests/request-1?type=work&tab=quotes',
			'Quote accepted'
		);
	});

	it('defaults a quote without a request type to the work request route', async () => {
		vi.mocked(apiClient.updateQuoteStatus).mockResolvedValue({});
		const quoteWithoutType = {
			...quoteApproval,
			id: 'approval-quote-no-type',
			payload: { quoteId: 'quote-2', requestId: 'request-2' }
		};

		render(AgentApprovalCard, { approval: quoteWithoutType, artifacts: {} });

		await fireEvent.click(screen.getByRole('button', { name: 'Accept quote' }));

		await waitFor(() => {
			expect(apiClient.completeAgentApproval).toHaveBeenCalledWith(
				'approval-quote-no-type',
				expect.any(String),
				'/requests/request-2?type=work&tab=quotes',
				'Quote accepted'
			);
		});
	});

	it('sends a material quote to the material request route', async () => {
		vi.mocked(apiClient.updateQuoteStatus).mockResolvedValue({});
		const materialQuote = {
			...quoteApproval,
			id: 'approval-quote-material',
			payload: {
				...quoteApproval.payload,
				requestId: 'request-3',
				requestType: 'material'
			}
		};

		render(AgentApprovalCard, { approval: materialQuote, artifacts: {} });

		await fireEvent.click(screen.getByRole('button', { name: 'Accept quote' }));

		await waitFor(() => {
			expect(apiClient.completeAgentApproval).toHaveBeenCalledWith(
				'approval-quote-material',
				expect.any(String),
				'/requests/request-3?type=material&tab=quotes',
				'Quote accepted'
			);
		});
	});

	it('shows a server-completed approval without running the action again', async () => {
		vi.mocked(apiClient.getAgentApproval).mockResolvedValue({
			status: 'completed',
			href: '/requests/request-1?type=work',
			label: 'Request created'
		});

		render(AgentApprovalCard, { approval, artifacts: {} });

		await waitFor(() => {
			expect(screen.getByText('Request created')).toBeTruthy();
		});
		expect(screen.queryByRole('button', { name: 'Create request' })).toBeNull();
		expect(apiClient.createWorkRequest).not.toHaveBeenCalled();
	});

	it('falls back to the uploaded artifact when the agent guessed the filename', async () => {
		vi.mocked(apiClient.createMaterialRequest).mockResolvedValue({
			id: 'request-1',
			status: 'open',
			createdAt: '2026-11-27T00:00:00.000Z'
		});
		vi.mocked(apiClient.uploadEntityAttachments).mockResolvedValue({
			message: 'Uploaded',
			attachments: [],
			totalAttachments: 1
		});

		render(AgentApprovalCard, { approval: materialApproval, artifacts });

		await fireEvent.click(screen.getByRole('button', { name: 'Create request' }));

		await waitFor(() => {
			expect(apiClient.createMaterialRequest).toHaveBeenCalled();
			expect(apiClient.uploadEntityAttachments).toHaveBeenCalledWith(
				'material-requests',
				'request-1',
				expect.any(FormData)
			);
			expect(apiClient.completeAgentApproval).toHaveBeenCalledWith(
				'approval-material',
				expect.any(String),
				'/requests/request-1?type=material',
				'Request created'
			);
		});
	});

	it('hands a work draft to the form without creating or claiming anything', async () => {
		render(AgentApprovalCard, { approval, artifacts: {} });

		await fireEvent.click(screen.getByRole('button', { name: 'Edit draft' }));

		expect(takeRequestDraft('approval-1')).toEqual({
			action: 'work_request',
			payload: expect.objectContaining({
				title: 'Bathroom leak',
				location: 'HSR Layout'
			})
		});
		expect(goto).toHaveBeenCalledWith('/requests/new?type=work&approvalId=approval-1');
		expect(apiClient.createWorkRequest).not.toHaveBeenCalled();
		expect(apiClient.claimAgentApproval).not.toHaveBeenCalled();
	});

	it('hands a material draft to the material form', async () => {
		render(AgentApprovalCard, { approval: materialApproval, artifacts: {} });

		await fireEvent.click(screen.getByRole('button', { name: 'Edit draft' }));

		expect(takeRequestDraft('approval-material')).toEqual({
			action: 'material_request',
			payload: expect.objectContaining({ title: 'Cement' })
		});
		expect(goto).toHaveBeenCalledWith('/requests/new?type=material&approvalId=approval-material');
		expect(apiClient.createMaterialRequest).not.toHaveBeenCalled();
		expect(apiClient.claimAgentApproval).not.toHaveBeenCalled();
	});
});
