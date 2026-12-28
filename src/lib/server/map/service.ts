import { createAsyncCache } from '#lib/server/async-cache.js';
import type { BarReview } from '#lib/types/bar-review.js';
import type { Coordinates } from '#lib/types/review-location.js';
import type { PublicReviewMapMarker } from '#lib/types/review-map.js';
import { toPublicReviewMapMarker, type createMarkerLoader } from './markers';
import type { createGeocodeStore } from './geocodes';
import { createVenueFallback, type VenueFallback } from './venue';
import { StaleReviewError, type createNominatimClient } from './nominatim';
import { normalizeMapAddress } from './address';
import { positionMatchesAddress } from '../reviews/map-position';
import { REVIEW_MAP_CACHE_TTL_MS } from './policy';

interface ReviewMapDependencies {
	markers: ReturnType<typeof createMarkerLoader>;
	geocodes: ReturnType<typeof createGeocodeStore>;
	nominatim: ReturnType<typeof createNominatimClient>;
	isCurrentPublicAddress(review: PublishedAddress): Promise<boolean>;
	onGeocodeResolved: () => void;
}

type PublishedAddress = Pick<BarReview, '_id' | 'location' | 'title'>;
const MAX_PENDING_PUBLISHED_ADDRESSES = 32;

export const createReviewMapService = ({
	markers,
	geocodes,
	nominatim,
	isCurrentPublicAddress,
	onGeocodeResolved
}: ReviewMapDependencies) => {
	const cache = createAsyncCache({ load: markers.loadMapData, ttlMs: REVIEW_MAP_CACHE_TTL_MS });
	const queue = new Map<string, PublishedAddress>();
	let pendingGeocode: Promise<unknown> | null = null;

	const invalidateCoordinateViews = () => {
		cache.invalidate();
		try {
			onGeocodeResolved();
		} catch {
			console.error('Regional statistics cache invalidation failed.');
		}
	};

	const resolveClaim = async (
		key: string,
		claim: Date,
		lookup: () => Promise<Coordinates | 'empty' | null>
	): Promise<Coordinates | 'empty' | null> => {
		try {
			const coordinates = await lookup();
			if (!coordinates || coordinates === 'empty') {
				const saved = await geocodes.saveUnresolved(
					key,
					claim,
					'not_found',
					coordinates === 'empty'
				);
				return saved ? coordinates : null;
			}
			if (!(await geocodes.saveResolved(key, claim, coordinates))) return null;
			invalidateCoordinateViews();
			return coordinates;
		} catch (error) {
			// A stale review must not poison the negative cache. Let its short claim expire.
			if (error instanceof StaleReviewError) return null;
			console.error('Map geocoding failed.');
			await geocodes.saveUnresolved(key, claim, 'failed');
			return null;
		}
	};

	// Undefined means no request was made, so the editor can try the next review.
	const resolveReview = async (
		review: PublishedAddress,
		venue: VenueFallback | null
	): Promise<Coordinates | null | undefined> => {
		const { location } = review;
		const addressKey = normalizeMapAddress(location);

		const claim = await geocodes.claim(location, addressKey);
		if (!claim) return;
		if (claim !== 'empty') {
			const result = await resolveClaim(addressKey, claim, () =>
				nominatim.findCoordinates(location)
			);
			if (result !== 'empty') return result;
		}

		const skipped = claim === 'empty' ? undefined : null;
		if (!venue) return skipped;
		const venueClaim = await geocodes.claim(location, venue.key);
		if (!venueClaim || venueClaim === 'empty') return skipped;
		const position = await resolveClaim(venue.key, venueClaim, () =>
			nominatim.findVenue(venue, () => isCurrentPublicAddress(review))
		);
		return position === 'empty' ? null : position;
	};

	const resolveNextPublicReviewMapMarker = async (): Promise<PublicReviewMapMarker | null> => {
		const reviews = await markers.loadUnresolvedReviews();
		const seen = new Set<string>();
		for (const review of reviews) {
			const venue = createVenueFallback(review.title, review.location);
			const key = venue?.key ?? normalizeMapAddress(review.location);
			if (seen.has(key)) continue;
			seen.add(key);
			const coordinates = await resolveReview(review, venue);
			if (coordinates === undefined) continue;
			return coordinates ? toPublicReviewMapMarker(review, coordinates) : null;
		}
		return null;
	};

	const runGeocoding = <Result>(work: () => Promise<Result>): Promise<Result> => {
		const promise = work().finally(() => {
			pendingGeocode = null;
			drainQueue();
		});
		pendingGeocode = promise;
		return promise;
	};

	const drainQueue = () => {
		if (pendingGeocode) return;
		const next = queue.entries().next();
		if (next.done) return;
		const [id, review] = next.value;
		queue.delete(id);

		void runGeocoding(async () => {
			if (!(await isCurrentPublicAddress(review))) return;
			const venue = createVenueFallback(review.title, review.location);
			if (venue && (await geocodes.isResolved(venue.key))) return;
			await resolveReview(review, venue);
		}).catch(() => console.error('Could not resolve the published review address.'));
	};

	const preparePublishedReviewMapMarker = (
		review: PublishedAddress & Pick<BarReview, 'mapPosition'>
	) => {
		const addressKey = normalizeMapAddress(review.location);
		if (!addressKey || positionMatchesAddress(review.mapPosition, addressKey)) return;
		if (queue.size >= MAX_PENDING_PUBLISHED_ADDRESSES) return;
		queue.set(review._id.toString(), {
			_id: review._id,
			title: review.title,
			location: review.location
		});
		drainQueue();
	};

	const resolveOnePublicReviewMapMarker = async (): Promise<PublicReviewMapMarker | null> =>
		pendingGeocode ? null : runGeocoding(resolveNextPublicReviewMapMarker);

	return {
		getPublicReviewMapData: cache.get,
		invalidatePublicReviewMapCache: cache.invalidate,
		resolveOnePublicReviewMapMarker,
		preparePublishedReviewMapMarker
	};
};
