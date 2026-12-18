import { apiHandler, requireUser } from '#lib/server/api/http.js';
import { placeSuggestionResponse } from '#lib/server/places/http.js';

export const POST = apiHandler(async (event) => {
	const user = requireUser(event);
	return user instanceof Response ? user : placeSuggestionResponse(event.request, user.username);
});
