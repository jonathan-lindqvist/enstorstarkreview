import { createAsyncCache } from '#lib/server/async-cache.js';
import type { BarReview } from '#lib/types/bar-review.js';
import type { PublicReviewMapMarker } from '#lib/types/review-map.js';
import { toPublicReviewMapMarker, type createMarkerLoader } from './markers';
import {
	createGeocodeResolver,
	type ResolverDependencies,
	type PublishedAddress
} from './resolver';
import { normalizeMapAddress } from './address';
import { positionMatchesAddress } from '../reviews/map-position';
import { REVIEW_MAP_CACHE_TTL_MS } from './policy';

interface ReviewMapDependencies extends ResolverDependencies {
	markers: ReturnType<typeof createMarkerLoader>;
	onGeocodeResolved: () => void;
}

const MAX_PENDING_PUBLISHED_ADDRESSES = 32;

export const createReviewMapService = ({
	markers,
	onGeocodeResolved,
	...dependencies
}: ReviewMapDependencies) => {
	const resolveReview = createGeocodeResolver(dependencies);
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

	const resolveNextPublicReviewMapMarker = async (): Promise<PublicReviewMapMarker | null> => {
		const reviews = await markers.loadUnresolvedReviews();
		const seen = new Set<string>();
		for (const review of reviews) {
			const result = await resolveReview(review, { kind: 'retry', seen });
			if (result.status === 'skipped') continue;
			if (result.status !== 'resolved') return null;
			invalidateCoordinateViews();
			return toPublicReviewMapMarker(review, result.coordinates);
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
			const result = await resolveReview(review, { kind: 'publication' });
			if (result.status === 'resolved') invalidateCoordinateViews();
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
