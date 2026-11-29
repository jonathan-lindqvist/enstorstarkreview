import { env } from '$env/dynamic/private';
import { literalReviewSearchPattern } from '$lib/server/reviews/listing';
import { listVisibleReviews } from '$lib/server/reviews/queries';
import { createPhotonClient } from './photon';
import { savePlaceSelections } from './selections';
import { searchPlaces } from './search';

const findVenues = createPhotonClient(undefined, env.PHOTON_SEARCH_URL);

export const findPlaceSuggestions = (query: string) =>
	searchPlaces(query, {
		findVenues,
		saveSelections: savePlaceSelections,
		loadPublished: (name) =>
			listVisibleReviews({ title: literalReviewSearchPattern(name) }, false, {
				projection: { _id: 0, title: 1, location: 1 },
				sort: { updatedAt: -1, _id: 1 },
				limit: 10,
				timeoutMS: 1_000
			})
	});
