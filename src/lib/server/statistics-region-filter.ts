import type { Filter, ObjectId } from 'mongodb';
import { mapGeocodes } from '#lib/db/map-geocodes.js';
import type { StatisticsRegion } from '#lib/statistics-regions.js';
import type { BarReview } from '#lib/types/bar-review.js';
import { createAsyncCache } from './async-cache';
import { createResolvedCoordinatesLoader, loadCoordinatesForReviews } from './map/coordinates';
import { listPublicReviews } from './reviews/queries';

type RegionalScope = Exclude<StatisticsRegion, 'varlden'>;
type RegionalReview = [id: ObjectId, title: string, location: string];

const loadCoordinates = createResolvedCoordinatesLoader(mapGeocodes);

const loadRegionalReviews = async (): Promise<Record<RegionalScope, RegionalReview[]>> => {
	const reviews = await listPublicReviews({
		projection: { _id: 1, title: 1, location: 1, publicationStatus: 1, mapPosition: 1 }
	});
	const coordinates = await loadCoordinatesForReviews(reviews, loadCoordinates);
	const regions: Record<RegionalScope, RegionalReview[]> = { goteborg: [], sverige: [] };
	if (!coordinates.size) return regions;

	const { classifyStatisticsRegion } = await import('./statistics-geography');
	for (const [review, position] of coordinates) {
		const region = classifyStatisticsRegion(position);
		const membership: RegionalReview = [review._id, review.title, review.location];
		if (region === 'goteborg') regions.goteborg.push(membership);
		if (region !== 'varlden') regions.sverige.push(membership);
	}
	return regions;
};

export const createRegionalStatisticsFilter = (ttlMs: number) => {
	const cache = createAsyncCache({ load: loadRegionalReviews, ttlMs });
	return {
		get: async (region: RegionalScope): Promise<Filter<BarReview> | null> => {
			const reviews = (await cache.get())[region];
			if (!reviews.length) return null;
			// Reviews at the same address can have different verified points.
			// Match the title and address so a concurrent edit cannot reuse an old classification.
			return { $expr: { $in: [['$_id', '$title', '$location'], { $literal: reviews }] } };
		},
		invalidate: cache.invalidate
	};
};
