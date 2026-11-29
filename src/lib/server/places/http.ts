import { jsonResponse, readJsonBody } from '$lib/server/api/http';
import { problem, validationProblem } from '$lib/server/api/problem';
import { consumeReviewRequestRateLimit } from '$lib/server/review-request-rate-limit';
import { sanitizePlainText } from '$lib/utils/review-text';
import { findPlaceSuggestions } from './production';

const unavailable = () =>
	problem(503, 'service_unavailable', 'Adressökningen är tillfälligt otillgänglig.');

/** Call only after authenticating with the route's own credential transport. */
export const placeSuggestionResponse = async (
	request: Request,
	username: string
): Promise<Response> => {
	const body = await readJsonBody(request, 'PlaceSuggestionSearch');
	if (!body.ok) return body.response;
	const query = sanitizePlainText(body.value.query);
	if ([...query].length < 3) {
		return validationProblem([{ pointer: '/query', detail: 'Skriv minst tre tecken.' }]);
	}

	try {
		const userLimit = await consumeReviewRequestRateLimit('place_search_user', username, {
			maxAttempts: 30,
			windowMs: 60_000
		});
		const limit = userLimit.allowed
			? await consumeReviewRequestRateLimit('place_search_global', 'all', {
					maxAttempts: 2,
					windowMs: 1_000
				})
			: userLimit;
		if (!limit.allowed) {
			return problem(429, 'rate_limited', 'Vänta en stund och försök igen.', {
				headers: { 'retry-after': String(limit.retryAfterSeconds) }
			});
		}
	} catch {
		console.error('Could not check the venue search quota.');
		return unavailable();
	}

	const suggestions = await findPlaceSuggestions(query);
	return suggestions ? jsonResponse({ suggestions }) : unavailable();
};
