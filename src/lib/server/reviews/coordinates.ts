import { mapGeocodes } from '$lib/db/map-geocodes';
import type { BarReview } from '$lib/types/bar-review';
import type { Coordinates } from '$lib/types/review-location';
import { createResolvedCoordinatesLoader, loadCoordinatesForReviews } from '../map/coordinates';

const loadCoordinates = createResolvedCoordinatesLoader(mapGeocodes);

/** Coordinates are optional presentation data; failures must not prevent reading a review. */
export const loadReviewCoordinates = async (
	reviews: Pick<BarReview, '_id' | 'location' | 'publicationStatus' | 'mapPosition'>[]
): Promise<Record<string, Coordinates>> => {
	const coordinates = await loadCoordinatesForReviews(reviews, (addresses) =>
		loadCoordinates(addresses).catch(() => new Map())
	);
	return Object.fromEntries(
		Array.from(coordinates, ([review, position]) => [review._id.toString(), position])
	);
};
