import { loadBarAwardLabels } from '#lib/server/bar-awards.js';
import { loadHomeReviewPage, parseHomeReviewQuery } from '#lib/server/reviews/home.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals, setHeaders }) => {
	const query = parseHomeReviewQuery(url);
	setHeaders({ 'cache-control': 'private, no-store' });
	const [listing, awardLabelsByReviewId] = await Promise.all([
		loadHomeReviewPage(query, Boolean(locals.user)),
		loadBarAwardLabels()
	]);
	return {
		...listing,
		...query,
		awardLabelsByReviewId,
		showPublicationStatus: Boolean(locals.user)
	};
};
