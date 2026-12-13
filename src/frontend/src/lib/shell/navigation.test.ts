import { describe, expect, it } from 'vitest';
import { mobilePrimaryByRole } from './navigation';

describe('mobile primary navigation', () => {
	it('keeps Ask Gefifi in the tab bar and moves contracts into More', () => {
		const customer = mobilePrimaryByRole.customer.map((item) => item.href);
		expect(customer).toEqual(['/home', '/requests', '/agent', '/chat']);
		expect(customer).not.toContain('/contracts');

		const provider = mobilePrimaryByRole.expert.map((item) => item.href);
		expect(provider).toEqual(['/home', '/opportunities', '/agent', '/chat']);
		expect(provider).not.toContain('/contracts');
	});

	it('uses the short Ask label on the mobile tab bar', () => {
		const ask = mobilePrimaryByRole.customer.find((item) => item.href === '/agent');
		expect(ask?.shortLabel).toBe('Ask');
	});
});
