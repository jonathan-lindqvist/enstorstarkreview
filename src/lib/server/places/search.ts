import { MAX_SHORT_TEXT } from '#lib/constants.js';
import type { BarReview } from '#lib/types/bar-review.js';
import type { LocatedVenue, PlaceSuggestion } from '#lib/types/place-suggestion.js';
import { normalizeMapAddress } from '#lib/utils/map-address.js';
import { sanitizePlainText } from '#lib/utils/review-text.js';
import type { ReviewRequestRateLimitResult } from '#lib/server/review-request-rate-limit.js';
import { positionMatchesAddress } from '#lib/server/reviews/map-position.js';

interface SearchDependencies {
	loadPublished(query: string): Promise<Pick<BarReview, 'title' | 'location' | 'mapPosition'>[]>;
	findVenues(query: string): Promise<LocatedVenue[]>;
	saveSelections(venues: LocatedVenue[]): Promise<PlaceSuggestion[]>;
	consumeProviderQuota(): Promise<
		Pick<ReviewRequestRateLimitResult, 'allowed' | 'retryAfterSeconds'>
	>;
}

interface VenueOption extends Pick<PlaceSuggestion, 'name' | 'address'> {
	venue: LocatedVenue | null;
	source: NonNullable<PlaceSuggestion['source']>;
}

export type PlaceSearchResult =
	| { suggestions: PlaceSuggestion[] }
	| { retryAfterSeconds: number }
	| null;

const nameMatch = (name: string, query: string): number => {
	const normalized = name.toLocaleLowerCase('sv-SE');
	if (normalized === query) return 2;
	return normalized.startsWith(query) ? 1 : 0;
};

const isInGothenburg = (address: string): boolean => /\bgöteborg$/i.test(address);

const loadProviderVenues = async (query: string, deps: SearchDependencies) => {
	const limit = await deps.consumeProviderQuota();
	return limit.allowed
		? { venues: await deps.findVenues(query) }
		: { retryAfterSeconds: limit.retryAfterSeconds };
};

export const searchPlaces = async (
	query: string,
	deps: SearchDependencies
): Promise<PlaceSearchResult> => {
	const [published, photon] = await Promise.allSettled([
		deps.loadPublished(query),
		loadProviderVenues(query, deps)
	]);
	if (published.status === 'rejected') console.error('Could not search published venues.');
	const local = (published.status === 'fulfilled' ? published.value : []).flatMap<VenueOption>(
		(review) => {
			if (typeof review.title !== 'string' || typeof review.location !== 'string') return [];
			const name = sanitizePlainText(review.title);
			const address = sanitizePlainText(review.location);
			if (!name || !address || name.length > MAX_SHORT_TEXT || address.length > MAX_SHORT_TEXT) {
				return [];
			}
			const position = review.mapPosition;
			const venue = positionMatchesAddress(position, normalizeMapAddress(address))
				? { name, address, latitude: position.latitude, longitude: position.longitude }
				: null;
			return [{ name, address, venue, source: 'publishedReview' }];
		}
	);
	const remote = photon.status === 'fulfilled' ? (photon.value.venues ?? []) : [];
	const normalizedQuery = query.toLocaleLowerCase('sv-SE');
	const options = [
		...local,
		...remote.map<VenueOption>((venue) => ({
			name: venue.name,
			address: venue.address,
			venue,
			source: 'openStreetMap'
		}))
	].sort(
		(first, second) =>
			nameMatch(second.name, normalizedQuery) - nameMatch(first.name, normalizedQuery) ||
			Number(isInGothenburg(second.address)) - Number(isInGothenburg(first.address))
	);
	const unique = new Map<string, VenueOption[]>();
	for (const option of options) {
		const key = JSON.stringify([
			option.name.toLocaleLowerCase('sv-SE'),
			normalizeMapAddress(option.address)
		]);
		const group = unique.get(key);
		const existing = group?.[0];
		if (!group || !existing || (!existing.venue && option.venue)) unique.set(key, [option]);
		else if (
			group.length === 1 &&
			existing.venue &&
			option.venue &&
			existing.source !== option.source &&
			(existing.venue.latitude !== option.venue.latitude ||
				existing.venue.longitude !== option.venue.longitude)
		) {
			group.push(option);
		}
	}
	const groups = [...unique.values()];
	if (!groups.length) {
		if (photon.status === 'rejected') return null;
		if (photon.value.retryAfterSeconds !== undefined) {
			return { retryAfterSeconds: photon.value.retryAfterSeconds };
		}
		return { suggestions: [] };
	}
	const matches = groups
		.flatMap((group) => group.map((option) => ({ ...option, distinguish: group.length > 1 })))
		.slice(0, 5);
	const venues = matches.flatMap(({ venue }) => (venue ? [venue] : []));

	// Text suggestions are still usable during a temporary selection-store failure.
	let selections: PlaceSuggestion[] = [];
	try {
		if (venues.length) selections = await deps.saveSelections(venues);
	} catch {
		console.error('Could not store venue selection references.');
	}
	if (!selections.length) {
		return { suggestions: groups.slice(0, 5).map(([{ name, address }]) => ({ name, address })) };
	}
	let selectionIndex = 0;
	return {
		suggestions: matches.map(({ name, address, venue, distinguish, source }) => {
			const selection = venue && selections[selectionIndex++];
			if (!selection) return { name, address };
			return distinguish ? { ...selection, source } : selection;
		})
	};
};
