import { NOMINATIM_SEARCH_URL } from '$app/env/private';
import { mapGeocodes } from '#lib/db/map-geocodes.js';
import { findPublicReviewAddressById, listPublicReviews } from './reviews/queries';
import { positionMatchesAddress } from './reviews/map-position';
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
	nominatim: createNominatimClient({ searchUrl: NOMINATIM_SEARCH_URL }),
	isCurrentPublicAddress: async ({ _id, title, location }) => {
		const current = await findPublicReviewAddressById(_id);
		return (
			current?.title === title &&
			current.location === location &&
			!positionMatchesAddress(current.mapPosition, normalizeMapAddress(location))
		);
	},
	onGeocodeResolved: invalidateRegionalReviewStatisticsCache
});
export const {
	getPublicReviewMapData,
	invalidatePublicReviewMapCache,
	resolveOnePublicReviewMapMarker,
	preparePublishedReviewMapMarker
} = service;
