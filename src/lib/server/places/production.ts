import { PHOTON_SEARCH_URL } from '$app/env/private';
import { consumeReviewRequestRateLimit } from '#lib/server/review-request-rate-limit.js';
import { literalReviewSearchPattern } from '#lib/server/reviews/listing.js';
import { listVisibleReviews } from '#lib/server/reviews/queries.js';
import { createPhotonClient } from './photon';
import { savePlaceSelections } from './selections';
import { searchPlaces } from './search';

const findVenues = createPhotonClient(undefined, PHOTON_SEARCH_URL);

export const findPlaceSuggestions = (query: string) =>
	searchPlaces(query, {
		findVenues,
		consumeProviderQuota: () =>
			consumeReviewRequestRateLimit('place_search_global', 'all', {
				maxAttempts: 2,
				windowMs: 1_000
			}),
		saveSelections: savePlaceSelections,
		loadPublished: (name) =>
			listVisibleReviews({ title: literalReviewSearchPattern(name) }, false, {
				projection: { _id: 0, title: 1, location: 1, mapPosition: 1 },
				sort: { updatedAt: -1, _id: 1 },
				limit: 10,
				timeoutMS: 1_000
			})
	});
