import { mapGeocodes } from '#lib/db/map-geocodes.js';
import type { BarReview } from '#lib/types/bar-review.js';
import type { Coordinates } from '#lib/types/review-location.js';
import { createResolvedCoordinatesLoader, loadCoordinatesForReviews } from '../map/coordinates';

const loadCoordinates = createResolvedCoordinatesLoader(mapGeocodes);

/** Coordinates are optional presentation data; failures must not prevent reading a review. */
export const loadReviewCoordinates = async (
	reviews: Pick<BarReview, '_id' | 'title' | 'location' | 'publicationStatus' | 'mapPosition'>[]
): Promise<Record<string, Coordinates>> => {
	const coordinates = await loadCoordinatesForReviews(reviews, (addresses, venueKeys) =>
		loadCoordinates(addresses, venueKeys).catch(() => new Map())
	);
	return Object.fromEntries(
		Array.from(coordinates, ([review, position]) => [review._id.toString(), position])
	);
};
