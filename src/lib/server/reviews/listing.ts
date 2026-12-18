import type { Filter, Sort } from 'mongodb';
import type { BarReview } from '#lib/types/bar-review.js';
import type { ReviewSort } from '#lib/utils/review-sort.js';
export { MAX_REVIEW_SEARCH_LENGTH, sanitizeReviewSearch } from '#lib/utils/review-search.js';

const LATEST_REVIEW_SORT = { createdAt: -1, _id: -1 } as const;

export const REVIEW_SORT_ORDERS = {
	latest: LATEST_REVIEW_SORT,
	oldest: { createdAt: 1, _id: 1 },
	score: { rating: -1, ...LATEST_REVIEW_SORT },
	updated: { updatedAt: -1, ...LATEST_REVIEW_SORT }
} satisfies Record<ReviewSort, Sort>;

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const literalReviewSearchPattern = (value: string) => ({
	$regex: escapeRegex(value),
	$options: 'i'
});

/** Case-insensitive match on the fields that the home page search covers. */
export const buildReviewSearchFilter = (search: string): Filter<BarReview> => {
	if (!search) return {};

	const pattern = literalReviewSearchPattern(search);
	return {
		$or: [
			{ title: pattern },
			{ location: pattern },
			{ description: pattern },
			{ beerBrand: pattern },
			{ author: pattern },
			{ coAuthors: pattern }
		]
	};
};
