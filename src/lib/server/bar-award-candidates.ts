import { error } from '@sveltejs/kit';
import { HOME_REVIEW_PAGE_SIZE } from '$lib/home-reviews';
import type { BarAwardCandidateBatch } from '$lib/types/bar-awards';
import { literalReviewSearchPattern, sanitizeReviewSearch } from './reviews/listing';
import { listVisibleReviews } from './reviews/queries';

export const parseBarAwardCandidateQuery = (url: URL) => {
	if (url.search.length > 2048) throw error(400, 'Sökningen är för lång.');
	const pages = url.searchParams.getAll('page');
	const page = pages[0] ?? '1';
	if (pages.length > 1 || !/^[1-9]\d{0,4}$/.test(page) || Number(page) > 10000) {
		throw error(400, 'Ogiltig sökning.');
	}
	return { search: sanitizeReviewSearch(url.searchParams.get('search')), page: Number(page) };
};

export const loadBarAwardCandidates = async ({
	search,
	page
}: ReturnType<typeof parseBarAwardCandidateQuery>): Promise<BarAwardCandidateBatch> => {
	const pattern = literalReviewSearchPattern(search);
	const rows = await listVisibleReviews(
		search ? { $or: [{ title: pattern }, { location: pattern }] } : {},
		false,
		{
			projection: { _id: 1, title: 1, location: 1 },
			sort: { createdAt: -1, _id: -1 },
			skip: (page - 1) * HOME_REVIEW_PAGE_SIZE,
			limit: HOME_REVIEW_PAGE_SIZE + 1
		}
	);
	return {
		reviews: rows.slice(0, HOME_REVIEW_PAGE_SIZE).map(({ _id, title, location }) => ({
			id: _id.toHexString(),
			title,
			location
		})),
		nextPage: rows.length > HOME_REVIEW_PAGE_SIZE ? page + 1 : null
	};
};
