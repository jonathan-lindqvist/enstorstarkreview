import { json } from '@sveltejs/kit';
import {
	loadBarAwardCandidates,
	parseBarAwardCandidateQuery
} from '#lib/server/bar-award-candidates.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const headers = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' };
	if (!locals.user) {
		return json({ message: 'Du behöver logga in.' }, { status: 401, headers });
	}
	const query = parseBarAwardCandidateQuery(url);
	try {
		return json(await loadBarAwardCandidates(query), { headers });
	} catch {
		return json(
			{ message: 'Kunde inte hämta recensionerna. Försök igen.' },
			{ status: 503, headers }
		);
	}
};
