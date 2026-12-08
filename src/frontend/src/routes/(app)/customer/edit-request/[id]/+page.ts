import { redirect } from '@sveltejs/kit';

/**
 * Legacy edit URL. The canonical edit page resolves the request type itself,
 * so this redirect does not need to guess between work and material.
 */
export function load({ params }: { params: { id?: string } }): never {
	const id = params.id?.trim();
	redirect(307, id ? `/requests/${encodeURIComponent(id)}/edit` : '/requests');
}
