import { apiHandler, cachedJsonResponse } from '#lib/server/api/http.js';
import type { ApiSchemas } from '#lib/server/api/openapi.js';
import { loadBarAwards } from '#lib/server/bar-awards.js';

export const GET = apiHandler(async (event) => {
	const categories = await loadBarAwards();
	const body: ApiSchemas['BarAwardList'] = {
		categories: categories.map(({ key, label, version, winner }) => ({
			key,
			label,
			version,
			winner: winner ? { id: winner.id, title: winner.title, slug: winner.slug } : null
		}))
	};
	return cachedJsonResponse(event, body, { publicData: true });
});
