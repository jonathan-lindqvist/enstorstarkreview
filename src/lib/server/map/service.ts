import { createAsyncCache } from '$lib/server/async-cache';
import type { BarReview } from '$lib/types/bar-review';
import type { Coordinates } from '$lib/types/review-location';
import type { PublicReviewMapMarker } from '$lib/types/review-map';
import type { createMarkerLoader } from './markers';
import type { createGeocodeStore } from './geocodes';
import type { createNominatimClient } from './nominatim';
import { normalizeMapAddress } from './address';
import { positionMatchesAddress } from '../reviews/map-position';
import { REVIEW_MAP_CACHE_TTL_MS } from './policy';

interface ReviewMapDependencies {
	markers: ReturnType<typeof createMarkerLoader>;
	geocodes: ReturnType<typeof createGeocodeStore>;
	findCoordinates: ReturnType<typeof createNominatimClient>['findCoordinates'];
	isCurrentPublicAddress(reviewId: BarReview['_id'], addressKey: string): Promise<boolean>;
	onGeocodeResolved: () => void;
}

type PublishedAddress = Pick<BarReview, '_id' | 'location'>;
const MAX_PENDING_PUBLISHED_ADDRESSES = 32;

export const createReviewMapService = ({
	markers,
	geocodes,
	findCoordinates,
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

	const resolveClaimedAddress = async (
		location: string,
		addressKey: string,
		claim: Date
	): Promise<Coordinates | null> => {
		try {
			const coordinates = await findCoordinates(location);
			if (!coordinates) {
				await geocodes.saveUnresolved(addressKey, claim, 'not_found');
				return null;
			}
			if (!(await geocodes.saveResolved(addressKey, claim, coordinates))) return null;
			invalidateCoordinateViews();
			return coordinates;
		} catch {
			console.error('Map geocoding failed.');
			await geocodes.saveUnresolved(addressKey, claim, 'failed');
			return null;
		}
	};

	const resolveNextPublicReviewMapMarker = async (): Promise<PublicReviewMapMarker | null> => {
		const reviews = await markers.loadReviews();
		const seenAddresses = new Set<string>();

		for (const review of reviews) {
			const addressKey = normalizeMapAddress(review.location);
			if (seenAddresses.has(addressKey)) continue;
			seenAddresses.add(addressKey);

			const claim = await geocodes.claim(review.location, addressKey);
			if (!claim) continue;
			const coordinates = await resolveClaimedAddress(review.location, addressKey, claim);
			return coordinates ? { ...review, ...coordinates } : null;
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
			const addressKey = normalizeMapAddress(review.location);
			if (!(await isCurrentPublicAddress(review._id, addressKey))) return;
			const claim = await geocodes.claim(review.location, addressKey);
			if (claim) await resolveClaimedAddress(review.location, addressKey, claim);
		}).catch(() => console.error('Could not resolve the published review address.'));
	};

	const preparePublishedReviewMapMarker = async (
		review: PublishedAddress & Pick<BarReview, 'mapPosition'>
	) => {
		const addressKey = normalizeMapAddress(review.location);
		if (!addressKey) return;
		if (positionMatchesAddress(review.mapPosition, addressKey)) {
			try {
				await geocodes.saveVerified(review.location, addressKey, review.mapPosition);
				invalidateCoordinateViews();
				return;
			} catch {
				console.error('Could not save the selected position after publication.');
			}
		}
		if (queue.size >= MAX_PENDING_PUBLISHED_ADDRESSES) return;
		queue.set(review._id.toString(), { _id: review._id, location: review.location });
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
