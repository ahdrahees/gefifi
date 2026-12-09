import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './api';

vi.mock('./states/auth.svelte', () => ({
	getAuthState: () => ({
		isAuthenticated: true,
		user: { id: 'user-1' },
		token: 'test-token',
		error: null,
		isLoading: false
	})
}));

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

describe('agent approval API auth', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ status: 'claimed' })));
	});

	it('sends the bearer token when claiming an approval', async () => {
		await apiClient.claimAgentApproval('approval-1', 'claim-token-1', 'work_request');

		const fetchMock = vi.mocked(fetch);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [, init] = fetchMock.mock.calls[0];
		expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
	});

	it('sends the bearer token when completing an approval', async () => {
		vi.mocked(fetch).mockResolvedValue(jsonResponse({ status: 'completed' }));

		await apiClient.completeAgentApproval('approval-1', 'claim-token-1', '/home', 'Done');

		const fetchMock = vi.mocked(fetch);
		const [, init] = fetchMock.mock.calls[0];
		expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
	});

	it('sends the bearer token when releasing an approval', async () => {
		vi.mocked(fetch).mockResolvedValue(jsonResponse({ released: true }));

		await apiClient.releaseAgentApproval('approval-1', 'claim-token-1');

		const fetchMock = vi.mocked(fetch);
		const [, init] = fetchMock.mock.calls[0];
		expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
	});
});

describe('contract signing payload', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ id: 'contract-1' })));
	});

	it('sends an optional signature note as multipart form data', async () => {
		await apiClient.signContract('contract-1', { signatureComment: '  Approved  ' });

		const fetchMock = vi.mocked(fetch);
		const [url, init] = fetchMock.mock.calls[0];

		expect(url).toContain('/contracts/contract-1/sign');
		expect(init?.method).toBe('PUT');
		expect(init?.body).toBeInstanceOf(FormData);
		expect((init?.body as FormData).get('signatureComment')).toBe('Approved');
		expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined();
	});

	it('keeps the existing empty-body signing request', async () => {
		await apiClient.signContract('contract-1');

		const fetchMock = vi.mocked(fetch);
		const [, init] = fetchMock.mock.calls[0];

		expect(init?.body).toBeUndefined();
	});
});
