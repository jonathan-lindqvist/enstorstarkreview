import type { HomeReviewSort } from '#lib/types/home-review-sort.js';
import { normalizeReviewSort } from './review-sort';
import { isValidDistanceKm } from './review-distance';

export const normalizeHomeReviewSort = (value: string | null | undefined): HomeReviewSort =>
	value === 'nearest' ? 'nearest' : normalizeReviewSort(value);

/** Stable sorting keeps the index's newest-first order for equal and unknown distances. */
export const sortHomeReviewsByDistance = <T>(
	reviews: readonly T[],
	toDistanceKm: (review: T) => number | null | undefined
): T[] =>
	[...reviews].sort((first, second) => {
		const a = toDistanceKm(first);
		const b = toDistanceKm(second);
		if (!isValidDistanceKm(a)) return isValidDistanceKm(b) ? 1 : 0;
		if (!isValidDistanceKm(b)) return -1;
		return a - b;
	});
