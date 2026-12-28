import type { Filter, FindOptions } from 'mongodb';
import type { BarReview } from '#lib/types/bar-review.js';
import type { MapGeocode } from '#lib/types/map-geocode.js';
import type { Coordinates } from '#lib/types/review-location.js';
import { getReviewPublicationStatus } from '../review-publication';
import { positionMatchesAddress } from '../reviews/map-position';
import { createVenueFallback } from './venue';
import { hasValidCoordinates, normalizeMapAddress } from './address';

interface ResolvedGeocodeCollection {
	find(filter: Filter<MapGeocode>, options: FindOptions): { toArray(): Promise<unknown[]> };
}

/** Read saved results only; callers must supply addresses from already-authorized reviews. */
export const createResolvedCoordinatesLoader =
	(collection: ResolvedGeocodeCollection) =>
	async (addresses: string[], venueKeys: string[] = []): Promise<Map<string, Coordinates>> => {
		const addressKeys = new Set(addresses.map(normalizeMapAddress).filter(Boolean));
		for (const key of venueKeys) addressKeys.add(key);
		const coordinates = new Map<string, Coordinates>();
		if (!addressKeys.size) return coordinates;
		const geocodes = await collection
			.find(
				{ addressKey: { $in: [...addressKeys] }, status: 'resolved' },
				{ projection: { _id: 0, addressKey: 1, status: 1, latitude: 1, longitude: 1 } }
			)
			.toArray();
		for (const value of geocodes) {
			if (!value || typeof value !== 'object') continue;
			const geocode = value as Partial<MapGeocode>;
			const { addressKey, status } = geocode;
			if (
				status === 'resolved' &&
				typeof addressKey === 'string' &&
				addressKeys.has(addressKey) &&
				hasValidCoordinates(geocode)
			) {
				coordinates.set(addressKey, {
					latitude: geocode.latitude,
					longitude: geocode.longitude
				});
			}
		}
		return coordinates;
	};

type ReviewLocation = Pick<BarReview, 'title' | 'location' | 'publicationStatus' | 'mapPosition'>;

export const getVerifiedReviewCoordinates = (review: ReviewLocation): Coordinates | undefined => {
	if (getReviewPublicationStatus(review) !== 'published' || typeof review.location !== 'string') {
		return;
	}
	const { mapPosition } = review;
	if (positionMatchesAddress(mapPosition, normalizeMapAddress(review.location))) {
		return { latitude: mapPosition.latitude, longitude: mapPosition.longitude };
	}
};

/** Read only from supplied, already-authorized reviews and the saved address cache. */
export const loadCoordinatesForReviews = async <Review extends ReviewLocation>(
	reviews: Review[],
	loadAddressCoordinates: ReturnType<typeof createResolvedCoordinatesLoader>
): Promise<Map<Review, Coordinates>> => {
	const positions = new Map<Review, Coordinates>();
	const unresolved: Review[] = [];
	for (const review of reviews) {
		const position = getVerifiedReviewCoordinates(review);
		if (position) positions.set(review, position);
		else if (typeof review.location === 'string') unresolved.push(review);
	}
	if (!unresolved.length) return positions;

	const venueKeys = new Map<Review, string>();
	for (const review of unresolved) {
		if (getReviewPublicationStatus(review) !== 'published') continue;
		const venue = createVenueFallback(review.title, review.location);
		if (venue) venueKeys.set(review, venue.key);
	}
	const addresses = await loadAddressCoordinates(
		unresolved.map(({ location }) => location),
		[...venueKeys.values()]
	);
	for (const review of unresolved) {
		const position =
			addresses.get(venueKeys.get(review) ?? '') ??
			addresses.get(normalizeMapAddress(review.location));
		if (position) positions.set(review, position);
	}
	return positions;
};
