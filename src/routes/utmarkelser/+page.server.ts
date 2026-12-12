import { error } from '@sveltejs/kit';
import { loadBarAwards } from '$lib/server/bar-awards';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	try {
		return { categories: await loadBarAwards({ includePhotos: true }) };
	} catch {
		throw error(503, 'Kunde inte hämta utmärkelserna. Försök igen.');
	}
};
