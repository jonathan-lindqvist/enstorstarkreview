import type { BarReview } from '#lib/types/bar-review.js';
import { normalizeMapAddress } from './address';
import type { createGeocodeStore } from './geocodes';
import type { createNominatimClient, LookupResult } from './nominatim';
import { createVenueSearch } from './venue';
import { createVenueGeocodeKey } from './venue-key';

export type PublishedAddress = Pick<BarReview, '_id' | 'location' | 'title'>;
export interface ResolverDependencies {
	geocodes: ReturnType<typeof createGeocodeStore>;
	nominatim: ReturnType<typeof createNominatimClient>;
	isCurrentPublicAddress(review: PublishedAddress): Promise<boolean>;
}

type Resolution = LookupResult | { status: 'lost_claim' } | { status: 'skipped' };

export const createGeocodeResolver = ({
	geocodes,
	nominatim,
	isCurrentPublicAddress
}: ResolverDependencies) => {
	const saveLookup = async (
		key: string,
		until: Date,
		result: LookupResult
	): Promise<Resolution> => {
		// Let stale claims expire without caching a miss against another review.
		if (result.status === 'stale') return result;
		if (result.status === 'failed') console.error('Map geocoding failed.');
		const saved =
			result.status === 'resolved'
				? await geocodes.saveResolved(key, until, result.coordinates)
				: await geocodes.saveUnresolved(
						key,
						until,
						result.status === 'failed' ? 'failed' : 'not_found',
						result.status === 'exact_empty'
					);
		return saved ? result : { status: 'lost_claim' };
	};

	const resolveReview = async (
		review: PublishedAddress,
		source: { kind: 'publication' } | { kind: 'retry'; seen: Set<string> }
	): Promise<Resolution> => {
		const { title, location } = review;
		const isCurrent = () => isCurrentPublicAddress(review);
		const addressKey = normalizeMapAddress(location);
		const venueKey = createVenueGeocodeKey(title, location);
		const venue = createVenueSearch(title, location);
		if (source.kind === 'publication') {
			// Editor retries have already filtered out saved pins in one batched read.
			if (!(await isCurrent()) || (venueKey && (await geocodes.isResolved(venueKey)))) {
				return { status: 'skipped' };
			}
		} else {
			const key = venue ? venueKey : addressKey;
			if (source.seen.has(key)) return { status: 'skipped' };
			source.seen.add(key);
		}

		const claim = await geocodes.claim(location, addressKey);
		if (claim.status === 'skipped') return claim;
		if (claim.status === 'claimed') {
			const address = await nominatim.findCoordinates(location, isCurrent);
			const result = await saveLookup(addressKey, claim.until, address);
			if (result.status !== 'exact_empty') return result;
		}

		if (venue) {
			const venueClaim = await geocodes.claim(location, venueKey);
			if (venueClaim.status === 'claimed') {
				const result = await nominatim.findVenue(venue, isCurrent);
				return saveLookup(venueKey, venueClaim.until, result);
			}
		}
		// Only a cached miss leaves the editor's one attempt available for another review.
		return claim.status === 'cached_empty' ? { status: 'skipped' } : { status: 'exact_empty' };
	};

	return resolveReview;
};
