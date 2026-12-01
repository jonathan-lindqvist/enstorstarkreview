import { MAX_SHORT_TEXT } from '$lib/constants';
import type { PlaceSuggestion } from '$lib/types/place-suggestion';
import { normalizeMapAddress } from '$lib/utils/map-address';
import { sanitizePlainText } from '$lib/utils/review-text';
import type { PhotonVenue } from './photon';
import type { ReviewRequestRateLimitResult } from '$lib/server/review-request-rate-limit';

interface SearchDependencies {
	loadPublished(query: string): Promise<{ title: string; location: string }[]>;
	findVenues(query: string): Promise<PhotonVenue[]>;
	saveSelections(venues: PhotonVenue[]): Promise<PlaceSuggestion[]>;
	consumeProviderQuota(): Promise<
		Pick<ReviewRequestRateLimitResult, 'allowed' | 'retryAfterSeconds'>
	>;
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
	const local = (published.status === 'fulfilled' ? published.value : []).flatMap((review) => {
		if (typeof review.title !== 'string' || typeof review.location !== 'string') return [];
		const name = sanitizePlainText(review.title);
		const address = sanitizePlainText(review.location);
		if (!name || !address || name.length > MAX_SHORT_TEXT || address.length > MAX_SHORT_TEXT) {
			return [];
		}
		return [{ name, address, venue: null }];
	});
	const remote = photon.status === 'fulfilled' ? (photon.value.venues ?? []) : [];
	const normalizedQuery = query.toLocaleLowerCase('sv-SE');
	const options = [...local, ...remote.map((venue) => ({ ...venue, venue }))].sort(
		(first, second) =>
			nameMatch(second.name, normalizedQuery) - nameMatch(first.name, normalizedQuery) ||
			Number(isInGothenburg(second.address)) - Number(isInGothenburg(first.address))
	);
	const unique = new Map<string, (typeof options)[number]>();
	for (const option of options) {
		const key = JSON.stringify([
			option.name.toLocaleLowerCase('sv-SE'),
			normalizeMapAddress(option.address)
		]);
		const existing = unique.get(key);
		if (!existing || (!existing.venue && option.venue)) unique.set(key, option);
	}
	const matches = [...unique.values()].slice(0, 5);
	if (!matches.length) {
		if (photon.status === 'rejected') return null;
		if (photon.value.retryAfterSeconds !== undefined) {
			return { retryAfterSeconds: photon.value.retryAfterSeconds };
		}
		return { suggestions: [] };
	}
	const venues = matches.flatMap(({ venue }) => (venue ? [venue] : []));

	// Text suggestions are still usable during a temporary selection-store failure.
	let selections: PlaceSuggestion[] = [];
	try {
		if (venues.length) selections = await deps.saveSelections(venues);
	} catch {
		console.error('Could not store venue selection references.');
	}
	let selectionIndex = 0;
	return {
		suggestions: matches.map(
			({ name, address, venue }) => (venue && selections[selectionIndex++]) || { name, address }
		)
	};
};
