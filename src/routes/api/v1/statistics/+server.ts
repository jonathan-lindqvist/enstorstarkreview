import { apiHandler, cachedJsonResponse } from '#lib/server/api/http.js';
import { problem } from '#lib/server/api/problem.js';
import { toApiStatistics } from '#lib/server/api/statistics.js';
import { getPublicReviewStatistics } from '#lib/server/review-statistics.js';
import { parseStatisticsRegion } from '#lib/statistics-regions.js';

export const GET = apiHandler(async (event) => {
	const regions = event.url.searchParams.getAll('region');
	const region = parseStatisticsRegion(regions);
	if (regions.length && !region) {
		return problem(
			400,
			'bad_request',
			'Välj ett statistikområde: Göteborg, Sverige eller Världen.'
		);
	}
	return cachedJsonResponse(
		event,
		toApiStatistics(await getPublicReviewStatistics(region ?? 'varlden')),
		{ publicData: true }
	);
});
