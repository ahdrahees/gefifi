import { redirect } from '@sveltejs/kit';

export function load(): never {
	redirect(307, '/requests/new?type=material');
}
