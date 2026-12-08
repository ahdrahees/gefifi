import { redirect } from '@sveltejs/kit';

export function load({ url }: { url: URL }): never {
	const id = url.searchParams.get('id');
	redirect(307, id ? `/contracts/${encodeURIComponent(id)}/edit` : '/contracts');
}
