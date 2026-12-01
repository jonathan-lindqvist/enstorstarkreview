import type { Coordinates } from '$lib/types/review-location';
import { MAX_SHORT_TEXT } from '$lib/constants';
import { isValidCoordinates } from '$lib/utils/review-distance';
import { sanitizePlainText } from '$lib/utils/review-text';

export type PhotonVenue = Coordinates & { name: string; address: string };

const PHOTON_URL = 'https://photon.komoot.io/api/';
const VENUE_TAGS = new Set([
	'amenity:bar',
	'amenity:pub',
	'amenity:restaurant',
	'amenity:biergarten',
	'amenity:nightclub',
	'amenity:cafe',
	'amenity:fast_food',
	'tourism:hotel',
	'craft:brewery',
	'microbrewery:yes'
]);
const PHOTON_LIMIT = 10;
const MAX_RESPONSE_BYTES = 128 * 1024;

const record = (value: unknown): Record<string, unknown> | undefined =>
	value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;

const text = (value: unknown): string =>
	typeof value === 'string' ? sanitizePlainText(value) : '';

const parseVenue = (value: unknown): PhotonVenue | null => {
	const feature = record(value);
	const properties = record(feature?.properties);
	const geometry = record(feature?.geometry);
	if (feature?.type !== 'Feature' || !properties || geometry?.type !== 'Point') return null;
	const coordinates = geometry.coordinates;
	if (!Array.isArray(coordinates)) return null;
	const [longitude, latitude] = coordinates;
	const position = { latitude, longitude };
	if (!isValidCoordinates(position)) return null;

	const tag = [text(properties.osm_key), text(properties.osm_value)].join(':');
	if (!VENUE_TAGS.has(tag)) return null;
	const name = text(properties.name);
	const street = text(properties.street);
	const houseNumber = text(properties.housenumber);
	const city = text(properties.city);
	const countryCode = text(properties.countrycode).toUpperCase();
	if (!name || !street || !houseNumber || !city || !/^[A-Z]{2}$/.test(countryCode)) return null;

	const country = countryCode === 'SE' ? '' : text(properties.country);
	if (countryCode !== 'SE' && !country) return null;
	const rawPostcode = text(properties.postcode);
	const postcode =
		countryCode === 'SE' ? rawPostcode.replace(/^(\d{3})\s?(\d{2})$/, '$1 $2') : rawPostcode;
	const locality = [postcode, city].filter(Boolean).join(' ');
	const address = [`${street} ${houseNumber}`, locality, country].filter(Boolean).join(', ');
	if (name.length > MAX_SHORT_TEXT || address.length > MAX_SHORT_TEXT) return null;
	return { name, address, ...position };
};

const readFeatures = async (response: Response): Promise<unknown[]> => {
	const reader = response.body?.getReader();
	if (!reader) throw new Error('Missing venue search response');
	const decoder = new TextDecoder();
	let bytesRead = 0;
	let body = '';
	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			bytesRead += value.byteLength;
			if (bytesRead > MAX_RESPONSE_BYTES) {
				void reader.cancel().catch(() => {});
				throw new Error('Venue search response exceeded its size limit');
			}
			body += decoder.decode(value, { stream: true });
		}
	} finally {
		reader.releaseLock();
	}
	const result = record(JSON.parse(body + decoder.decode()));
	if (result?.type !== 'FeatureCollection' || !Array.isArray(result.features)) {
		throw new Error('Invalid venue search response');
	}
	return result.features.slice(0, PHOTON_LIMIT);
};

export const createPhotonClient =
	(fetchImplementation: typeof fetch = (...args) => fetch(...args), searchUrl = PHOTON_URL) =>
	async (query: string): Promise<PhotonVenue[]> => {
		const url = new URL(searchUrl);
		url.searchParams.set('q', query);
		url.searchParams.set('lat', '57.7089');
		url.searchParams.set('lon', '11.9746');
		url.searchParams.set('lang', 'default');
		url.searchParams.set('limit', String(PHOTON_LIMIT));
		const response = await fetchImplementation(url, {
			headers: { accept: 'application/json', 'user-agent': 'EnStorStarkReview/1.0' },
			signal: AbortSignal.timeout(3_000),
			redirect: 'error'
		});
		if (!response.ok) {
			void response.body?.cancel().catch(() => {});
			throw new Error(`Venue search returned ${response.status}`);
		}
		return (await readFeatures(response)).flatMap((value) => {
			const venue = parseVenue(value);
			return venue ? [venue] : [];
		});
	};
