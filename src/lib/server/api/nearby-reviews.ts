import type { NearbyReviewComparison } from '#lib/types/nearby-reviews.js';
import type { Coordinates } from '#lib/types/review-location.js';
import {
	getNearbyReviewCenter,
	getNearbyReviewSummary,
	NEARBY_REVIEW_RADII_METRES
} from '#lib/utils/nearby-reviews.js';
import type { ApiSchemas } from './openapi';

/**
 * The web form's nearby comparison for one address: the same venue/address center, radii and
 * summary, without a device-location fallback.
 */
export const toApiNearbyReviews = (
	address: string,
	comparison: NearbyReviewComparison,
	selectedPosition?: Coordinates
): ApiSchemas['NearbyReviews'] => {
	const center = getNearbyReviewCenter(address, comparison.coordinatesByAddress, selectedPosition);
	const summary = center ? getNearbyReviewSummary(center, comparison.reviews) : null;
	return {
		addressKnown: center !== null,
		radiiMetres: [...NEARBY_REVIEW_RADII_METRES],
		summary: summary && {
			counts: summary.counts,
			nearest: summary.nearest.map((bar) => ({
				slug: bar.slug,
				title: bar.title,
				distanceMetres: Math.round(bar.distanceKm * 1000)
			})),
			locatedCount: summary.locatedCount,
			totalCount: summary.totalCount
		}
	};
};
