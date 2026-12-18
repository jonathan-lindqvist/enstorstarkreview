import { error, type RequestHandler } from '@sveltejs/kit';
import { placeSuggestionResponse } from '#lib/server/places/http.js';

export const POST: RequestHandler = async ({ request, locals, url }) => {
	if (!locals.user) throw error(401, 'Du behöver logga in.');
	if (request.headers.get('origin') !== url.origin) throw error(403);
	return placeSuggestionResponse(request, locals.user.username);
};
