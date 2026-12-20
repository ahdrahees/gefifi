import { cleanup, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContractDetailPage from '../../routes/(app)/contracts/[id]/+page.svelte';
import ContractEditPage from '../../routes/(app)/contracts/[id]/edit/+page.svelte';
import RequestDetailPage from '../../routes/(app)/requests/[id]/+page.svelte';
import RequestEditPage from '../../routes/(app)/requests/[id]/edit/+page.svelte';
import { agentUi } from '$lib/agent/agentUi.svelte';
import { authState } from '$lib/states/auth.svelte';

const mocks = vi.hoisted(() => ({
	pageId: 'ct-1',
	search: '',
	api: {
		getContractById: vi.fn(),
		getRequestById: vi.fn(),
		getWorkRequestById: vi.fn(),
		getMaterialRequestById: vi.fn(),
		getUserById: vi.fn(),
		getQuotesForRequest: vi.fn(),
		getUserContracts: vi.fn(),
		getUserChats: vi.fn(),
		addContractComment: vi.fn(),
		signContract: vi.fn()
	}
}));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn()
}));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$app/state', () => ({
	get page() {
		return {
			url: new URL(`http://localhost/${mocks.pageId}${mocks.search}`),
			params: { id: mocks.pageId }
		};
	}
}));
vi.mock('$lib/api', () => ({
	default: mocks.api,
	ApiError: class ApiError extends Error {
		status: number;
		constructor(message: string, status: number) {
			super(message);
			this.status = status;
		}
	}
}));

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((resolvePromise) => {
		resolve = resolvePromise;
	});
	return { promise, resolve };
}

async function flush() {
	await Promise.resolve();
	await tick();
	await Promise.resolve();
	await tick();
}

describe('route context lifecycle', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.pageId = 'ct-1';
		mocks.search = '';
		authState.user = {
			id: 'local-customer',
			email: 'customer@example.test',
			userType: 'customer',
			isActive: true,
			profile: {}
		} as never;
		authState.token = 'test-token';
		authState.isLoading = false;
		agentUi.context = { surface: 'home' };
	});

	afterEach(() => {
		cleanup();
	});

	it('does not let a contract detail load overwrite context after unmount', async () => {
		mocks.pageId = 'ct-teardown';
		const load = deferred<unknown>();
		mocks.api.getContractById.mockReturnValue(load.promise);

		const { unmount } = render(ContractDetailPage);
		await flush();
		expect(mocks.api.getContractById).toHaveBeenCalledWith('ct-teardown');

		unmount();
		load.resolve({ id: 'ct-teardown' });
		await flush();

		expect(agentUi.context).toEqual({ surface: 'home' });
	});

	it('does not let a request detail load overwrite context after unmount', async () => {
		mocks.pageId = 'wr-teardown';
		mocks.search = '?type=work';
		const load = deferred<unknown>();
		mocks.api.getWorkRequestById.mockReturnValue(load.promise);

		const { unmount } = render(RequestDetailPage);
		await flush();
		expect(mocks.api.getWorkRequestById).toHaveBeenCalledWith('wr-teardown');

		unmount();
		load.resolve({ id: 'wr-teardown', title: 'Teardown request' });
		await flush();

		expect(agentUi.context).toEqual({ surface: 'home' });
	});

	it('does not let a request edit load overwrite context after unmount', async () => {
		mocks.pageId = 'wr-edit';
		mocks.search = '?type=work';
		const load = deferred<unknown>();
		mocks.api.getRequestById.mockReturnValue(load.promise);

		const { unmount } = render(RequestEditPage);
		await flush();
		expect(mocks.api.getRequestById).toHaveBeenCalledWith('wr-edit');

		unmount();
		load.resolve({ type: 'work', request: { id: 'wr-edit', title: 'Edit request' } });
		await flush();

		expect(agentUi.context).toEqual({ surface: 'home' });
	});

	it('does not let a contract edit load overwrite context after unmount', async () => {
		mocks.pageId = 'ct-edit';
		const load = deferred<unknown>();
		mocks.api.getContractById.mockReturnValue(load.promise);

		const { unmount } = render(ContractEditPage);
		await flush();
		expect(mocks.api.getContractById).toHaveBeenCalledWith('ct-edit');

		unmount();
		load.resolve({ id: 'ct-edit', agreementSummary: 'Edit contract' });
		await flush();

		expect(agentUi.context).toEqual({ surface: 'home' });
	});
});
