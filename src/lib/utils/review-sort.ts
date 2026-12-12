export const REVIEW_SORTS = ['latest', 'updated', 'oldest', 'score'] as const;

export type ReviewSort = (typeof REVIEW_SORTS)[number];

export const normalizeReviewSort = (value: string | null | undefined): ReviewSort =>
	REVIEW_SORTS.includes(value as ReviewSort) ? (value as ReviewSort) : 'latest';
