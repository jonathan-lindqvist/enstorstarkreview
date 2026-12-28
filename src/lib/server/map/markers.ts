import { ObjectId, type Filter, type FindOptions } from 'mongodb';
import type { BarReview } from '#lib/types/bar-review.js';
import type { MapGeocode } from '#lib/types/map-geocode.js';
import type {
	MapReview,
	PublicReviewMapData,
	PublicReviewMapMarker
} from '#lib/types/review-map.js';
import type { Coordinates } from '#lib/types/review-location.js';
import { isValidBeerPriceKr } from '#lib/utils/price.js';
import { normalizeBarAttributes } from '#lib/bar-attributes.js';
import { normalizeMapAddress } from './address';
import { createResolvedCoordinatesLoader, loadCoordinatesForReviews } from './coordinates';

interface ResolvedGeocodeCollection {
	find(filter: Filter<MapGeocode>, options: FindOptions): { toArray(): Promise<MapGeocode[]> };
}
type MapReviewSource = MapReview & Pick<BarReview, '_id' | 'mapPosition' | 'publicationStatus'>;

export const toPublicReviewMapMarker = (
	{ _id, mapPosition: _position, publicationStatus: _status, ...review }: MapReviewSource,
	position: Coordinates
): PublicReviewMapMarker => ({ ...review, ...position });

export const createMarkerLoader = (
	listPublicReviews: (options: FindOptions) => Promise<unknown[]>,
	mapGeocodes: ResolvedGeocodeCollection
) => {
	const loadCoordinates = createResolvedCoordinatesLoader(mapGeocodes);
	const parseMapReview = (value: unknown): MapReviewSource | null => {
		if (!value || typeof value !== 'object') return null;
		const review = value as Partial<MapReviewSource>;
		if (
			!(review._id instanceof ObjectId) ||
			typeof review.title !== 'string' ||
			typeof review.slug !== 'string' ||
			typeof review.location !== 'string' ||
			typeof review.rating !== 'number' ||
			!Number.isFinite(review.rating)
		) {
			return null;
		}

		const parsed: MapReviewSource = {
			_id: review._id,
			title: review.title,
			slug: review.slug,
			rating: review.rating,
			location: review.location,
			mapPosition: review.mapPosition,
			publicationStatus: review.publicationStatus
		};
		if (isValidBeerPriceKr(review.beerPriceKr)) {
			parsed.beerPriceKr = review.beerPriceKr;
			parsed.isHappyHourPrice = review.isHappyHourPrice === true;
		}
		if (review.attributes !== undefined) {
			parsed.attributes = normalizeBarAttributes(review.attributes);
		}
		return parsed;
	};

	const loadPublicMapReviews = async (): Promise<MapReviewSource[]> => {
		const reviews = await listPublicReviews({
			projection: {
				_id: 1,
				title: 1,
				slug: 1,
				rating: 1,
				location: 1,
				mapPosition: 1,
				publicationStatus: 1,
				attributes: 1,
				beerPriceKr: 1,
				isHappyHourPrice: 1
			},
			sort: { updatedAt: -1, _id: 1 }
		});

		return reviews
			.flatMap((review) => {
				const parsed = parseMapReview(review);
				return parsed ? [parsed] : [];
			})
			.filter((review) => normalizeMapAddress(review.location).length > 0);
	};

	const loadPublicReviewMapData = async (): Promise<PublicReviewMapData> => {
		const reviews = await loadPublicMapReviews();
		const coordinates = await loadCoordinatesForReviews(reviews, loadCoordinates);

		const markers = reviews.flatMap((review) => {
			const position = coordinates.get(review);
			if (!position) return [];

			return [toPublicReviewMapMarker(review, position)];
		});

		return { markers, totalReviews: reviews.length };
	};

	const loadUnresolvedReviews = async () => {
		const reviews = await loadPublicMapReviews();
		const coordinates = await loadCoordinatesForReviews(reviews, loadCoordinates);
		return reviews.filter((review) => !coordinates.has(review));
	};

	return { loadUnresolvedReviews, loadMapData: loadPublicReviewMapData };
};
