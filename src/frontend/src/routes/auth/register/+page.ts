import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Registration now happens through the unified auth screen: choose a role,
// verify the phone number, and the backend creates the account if needed.
// Keep old bookmarks working instead of exposing the legacy register page.
export const load: PageLoad = () => {
	redirect(307, '/auth/login');
};
