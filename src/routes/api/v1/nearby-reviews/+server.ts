import { MAX_SHORT_TEXT } from '#lib/constants.js';
import { apiHandler, jsonResponse, requireUser } from '#lib/server/api/http.js';
import { toApiNearbyReviews } from '#lib/server/api/nearby-reviews.js';
import { notFoundProblem, problem } from '#lib/server/api/problem.js';
import { loadPlaceSelection } from '#lib/server/places/selections.js';
import {
	parsePlaceSelectionId,
	resolveSelectedMapPosition
} from '#lib/server/reviews/map-position.js';
import { findActiveReviewIdBySlug } from '#lib/server/reviews/queries.js';
import { loadNearbyReviewComparison } from '#lib/server/reviews/nearby-comparison.js';
import { parseRouteSlug } from '#lib/server/reviews/route-slug.js';

const badRequest = (detail: string) => problem(400, 'bad_request', detail);

export const GET = apiHandler(async (event) => {
	// Counts include drafts, so authenticate before reading anything.
	const user = requireUser(event);
	if (user instanceof Response) return user;

	const params = event.url.searchParams;
	const addresses = params.getAll('address');
	const excludes = params.getAll('exclude');
	const selections = params.getAll('placeSelectionId');
	if (addresses.length !== 1 || !addresses[0].trim() || addresses[0].length > MAX_SHORT_TEXT) {
		return badRequest('Ange en adress på högst 300 tecken.');
	}
	if (excludes.length > 1) return badRequest('Ange högst en recension att utesluta.');
	const selectionId = parsePlaceSelectionId(selections[0]);
	if (selections.length > 1 || (selections.length === 1 && !selectionId)) {
		return badRequest('Ogiltigt adressförslag.');
	}

	let excludeId;
	if (excludes.length === 1) {
		const slug = parseRouteSlug(excludes[0]);
		if (!slug) return badRequest('Ogiltig recension att utesluta.');
		excludeId = await findActiveReviewIdBySlug(slug);
		if (!excludeId) return notFoundProblem('Recensionen hittades inte');
	}

	const comparison = await loadNearbyReviewComparison(excludeId);
	if (!comparison.available) {
		return problem(503, 'service_unavailable', 'Jämförelsen kunde inte laddas just nu.');
	}
	const position = await resolveSelectedMapPosition(addresses[0], selectionId, loadPlaceSelection);
	return jsonResponse(toApiNearbyReviews(addresses[0], comparison, position));
});
