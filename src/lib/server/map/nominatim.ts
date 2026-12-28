import type { Coordinates } from '#lib/types/review-location.js';
import type { Fetch } from '#lib/types/fetch.js';
import { readProviderJson } from '../places/provider';
import { matchVenue, verifyNearbyTown, type VenueSearch } from './venue';
import { NOMINATIM_MIN_REQUEST_INTERVAL_MS } from './policy';
import {
	createAddressFallback,
	parseNominatimResult,
	coordinatesFromFallbackResult,
	type NominatimResult
} from './address';

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_USER_AGENT = 'EnStorStarkReview/1.0';

type IsCurrent = () => Promise<boolean>;
type SearchFailure = { status: 'failed' } | { status: 'stale' };
type SearchResult = { status: 'ok'; results: NominatimResult[] } | SearchFailure;
export type LookupResult =
	| { status: 'resolved'; coordinates: Coordinates }
	| { status: 'exact_empty' }
	| { status: 'unmatched' }
	| SearchFailure;

interface NominatimDependencies {
	searchUrl?: string;
	fetchImplementation?: Fetch;
	now?: () => number;
	wait?: (milliseconds: number) => Promise<void>;
}

export const createNominatimClient = ({
	searchUrl = NOMINATIM_SEARCH_URL,
	fetchImplementation = (...args) => fetch(...args),
	now = () => Date.now(),
	wait = (milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
}: NominatimDependencies = {}) => {
	let lastNominatimRequestAt = 0;

	const search = async (
		query: string,
		isCurrent: IsCurrent,
		options: { layer?: 'address' | 'poi'; swedish?: boolean } = {}
	): Promise<SearchResult> => {
		const limit = options.layer ? 5 : 1;
		const url = new URL(searchUrl);
		url.searchParams.set('q', query);
		url.searchParams.set('format', 'jsonv2');
		url.searchParams.set('limit', String(limit));
		url.searchParams.set('addressdetails', options.layer ? '1' : '0');
		url.searchParams.set('accept-language', 'sv');
		if (options.layer) url.searchParams.set('layer', options.layer);
		if (options.swedish) url.searchParams.set('countrycodes', 'se');

		const waitTime = lastNominatimRequestAt + NOMINATIM_MIN_REQUEST_INTERVAL_MS - now();
		if (waitTime > 0) await wait(waitTime);
		if (!(await isCurrent())) return { status: 'stale' };
		lastNominatimRequestAt = now();

		try {
			const response = await fetchImplementation(url, {
				headers: { accept: 'application/json', 'user-agent': NOMINATIM_USER_AGENT },
				signal: AbortSignal.timeout(10_000),
				redirect: 'error'
			});
			if (!response.ok) return { status: 'failed' };
			const body = await readProviderJson(response);
			if (!Array.isArray(body) || body.length > limit) return { status: 'failed' };
			const results: NominatimResult[] = [];
			for (const value of body) {
				const result = parseNominatimResult(value);
				if (!result) return { status: 'failed' };
				results.push(result);
			}
			return { status: 'ok', results };
		} catch {
			return { status: 'failed' };
		}
	};

	const findCoordinates = async (address: string, isCurrent: IsCurrent): Promise<LookupResult> => {
		const exact = await search(address, isCurrent);
		if (exact.status !== 'ok') return exact;
		if (exact.results.length) return { status: 'resolved', coordinates: exact.results[0].position };

		const fallback = createAddressFallback(address);
		if (!fallback) return { status: 'exact_empty' };
		const street = await search(fallback.query, isCurrent, { layer: 'address' });
		if (street.status !== 'ok') return street;
		for (const result of street.results) {
			const coordinates = coordinatesFromFallbackResult(result, fallback);
			if (coordinates) return { status: 'resolved', coordinates };
		}
		return { status: 'unmatched' };
	};

	const findVenue = async (venue: VenueSearch, isCurrent: IsCurrent): Promise<LookupResult> => {
		const pois = await search(venue.query, isCurrent, { layer: 'poi', swedish: true });
		if (pois.status !== 'ok') return pois;
		const match = matchVenue(pois.results, venue);
		if (!match) return { status: 'unmatched' };
		if (!match.matchesTown) {
			if (!match.municipality) return { status: 'unmatched' };
			const towns = await search(venue.town, isCurrent, { layer: 'address', swedish: true });
			if (towns.status !== 'ok') return towns;
			if (!verifyNearbyTown(towns.results, venue, match)) return { status: 'unmatched' };
		}
		return { status: 'resolved', coordinates: match.position };
	};

	return { findCoordinates, findVenue };
};
