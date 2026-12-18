import { NOMINATIM_SEARCH_URL } from '$app/env/private';
import { mapGeocodes } from '#lib/db/map-geocodes.js';
import { findPublicReviewAddressById, listPublicReviews } from './reviews/queries';
import { normalizeMapAddress } from '#lib/utils/map-address.js';
import { createMarkerLoader } from './map/markers';
import { createGeocodeStore } from './map/geocodes';
import { createNominatimClient } from './map/nominatim';
import { createReviewMapService } from './map/service';
import { invalidateRegionalReviewStatisticsCache } from './review-statistics';

// One instance per process preserves shared caches and the single geocoding attempt.
const service = createReviewMapService({
	markers: createMarkerLoader(listPublicReviews, mapGeocodes),
	geocodes: createGeocodeStore(mapGeocodes),
	findCoordinates: createNominatimClient({ searchUrl: NOMINATIM_SEARCH_URL }).findCoordinates,
	isCurrentPublicAddress: async (reviewId, addressKey) => {
		const address = await findPublicReviewAddressById(reviewId);
		return typeof address === 'string' && normalizeMapAddress(address) === addressKey;
	},
	onGeocodeResolved: invalidateRegionalReviewStatisticsCache
});
export const {
	getPublicReviewMapData,
	invalidatePublicReviewMapCache,
	resolveOnePublicReviewMapMarker,
	preparePublishedReviewMapMarker
} = service;
