import { readProviderJson } from '../places/provider';
import { matchVenue, verifyNearbyTown, type VenueFallback } from './venue';
import type { Coordinates } from '#lib/types/review-location.js';
import type { Fetch } from '#lib/types/fetch.js';
import { NOMINATIM_MIN_REQUEST_INTERVAL_MS } from './policy';
import {
	createAddressFallback,
	coordinatesFromNominatimResult,
	coordinatesFromFallbackResult
} from './address';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_USER_AGENT = 'EnStorStarkReview/1.0';

export class StaleReviewError extends Error {}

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
	const waitForNominatimSlot = async (): Promise<void> => {
		const waitTime = Math.max(
			0,
			lastNominatimRequestAt + NOMINATIM_MIN_REQUEST_INTERVAL_MS - now()
		);
		if (waitTime) await wait(waitTime);
	};

	const searchNominatim = async (
		address: string,
		options: {
			limit: number;
			addressDetails: boolean;
			layer?: 'address' | 'poi';
			swedish?: boolean;
			isCurrent?: () => Promise<boolean>;
		}
	): Promise<unknown[]> => {
		await waitForNominatimSlot();

		const url = new URL(searchUrl);
		url.searchParams.set('q', address);
		url.searchParams.set('format', 'jsonv2');
		url.searchParams.set('limit', String(options.limit));
		url.searchParams.set('addressdetails', options.addressDetails ? '1' : '0');
		url.searchParams.set('accept-language', 'sv');
		if (options.layer) url.searchParams.set('layer', options.layer);
		if (options.swedish) url.searchParams.set('countrycodes', 'se');
		if (options.isCurrent && !(await options.isCurrent())) throw new StaleReviewError();
		lastNominatimRequestAt = now();

		const response = await fetchImplementation(url, {
			headers: {
				accept: 'application/json',
				'user-agent': NOMINATIM_USER_AGENT
			},
			signal: AbortSignal.timeout(10_000),
			redirect: 'error'
		});
		if (!response.ok) throw new Error(`Nominatim returned ${response.status}`);

		const results = await readProviderJson(response);
		if (!Array.isArray(results) || results.length > options.limit)
			throw new Error('Nominatim returned an invalid response');
		return results;
	};

	const findCoordinates = async (address: string): Promise<Coordinates | 'empty' | null> => {
		const exactResults = await searchNominatim(address, { limit: 1, addressDetails: false });
		for (const result of exactResults) {
			const coordinates = coordinatesFromNominatimResult(result);
			if (coordinates) return coordinates;
		}
		if (exactResults.length > 0) return null;

		const fallback = createAddressFallback(address);
		if (!fallback) return 'empty';

		const fallbackResults = await searchNominatim(fallback.query, {
			limit: 5,
			addressDetails: true,
			layer: 'address'
		});
		for (const result of fallbackResults) {
			const coordinates = coordinatesFromFallbackResult(result, fallback);
			if (coordinates) return coordinates;
		}

		return null;
	};

	const findVenue = async (fallback: VenueFallback, isCurrent: () => Promise<boolean>) => {
		const options = { limit: 5, addressDetails: true, swedish: true, isCurrent };
		const results = await searchNominatim(fallback.query, { ...options, layer: 'poi' });
		const venue = matchVenue(results, fallback);
		if (!venue) return null;
		if (venue.matchesTown) return venue.position;
		if (!venue.municipality) return null;
		const towns = await searchNominatim(fallback.town, { ...options, layer: 'address' });
		return verifyNearbyTown(towns, fallback, venue) ? venue.position : null;
	};

	return { findCoordinates, findVenue };
};
