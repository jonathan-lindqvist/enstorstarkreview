import { jsonResponse, readJsonBody } from '#lib/server/api/http.js';
import { problem, validationProblem } from '#lib/server/api/problem.js';
import { consumeReviewRequestRateLimit } from '#lib/server/review-request-rate-limit.js';
import { sanitizePlainText } from '#lib/utils/review-text.js';
import { findPlaceSuggestions } from './production';

const unavailable = () =>
	problem(503, 'service_unavailable', 'Adressökningen är tillfälligt otillgänglig.');

const rateLimited = (retryAfterSeconds: number) =>
	problem(429, 'rate_limited', 'Vänta en stund och försök igen.', {
		headers: { 'retry-after': String(retryAfterSeconds) }
	});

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
		const limit = await consumeReviewRequestRateLimit('place_search_user', username, {
			maxAttempts: 30,
			windowMs: 60_000
		});
		if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);
	} catch {
		console.error('Could not check the venue search quota.');
		return unavailable();
	}

	const result = await findPlaceSuggestions(query);
	if (!result) return unavailable();
	if ('retryAfterSeconds' in result) return rateLimited(result.retryAfterSeconds);
	return jsonResponse(result);
};
