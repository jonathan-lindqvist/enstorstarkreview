import { MAX_SHORT_TEXT } from '#lib/constants.js';
import type { Coordinates } from '#lib/types/review-location.js';
import { distanceKm } from '#lib/utils/review-distance.js';
import { sanitizePlainText } from '#lib/utils/review-text.js';
import { VENUE_TAGS } from '../places/provider';
import {
	coordinatesFromNominatimResult,
	createAddressFallback,
	normalizeMapAddress,
	type NominatimResult
} from './address';

const normalizePart = (value: unknown): string =>
	typeof value === 'string'
		? normalizeMapAddress(value)
				.normalize('NFC')
				.replace(/[^\p{L}\p{N}]+/gu, ' ')
				.trim()
		: '';

const normalizeName = (value: unknown) =>
	typeof value === 'string' ? normalizePart(value.replaceAll('&', ' och ')) : '';

const postcodeDigits = (value: unknown) =>
	typeof value === 'string' && /^\d{3} ?\d{2}$/.test(value) ? value.replace(' ', '') : '';

export const createVenueFallback = (title: string, location: string) => {
	if (
		typeof title !== 'string' ||
		title.length > MAX_SHORT_TEXT ||
		location.length > MAX_SHORT_TEXT
	)
		return null;
	const address = sanitizePlainText(location);
	const match =
		/^([^,]+) (\d+\p{L}?), *(\d{3} ?\d{2}) ([\p{L}][\p{L} .'-]*)(?:, *(?:Sverige|Sweden|SE))?$/iu.exec(
			address
		);
	if (!match || createAddressFallback(address)) return null;
	const [, road, houseNumber, postcode, town] = match;
	const name = normalizeName(title);
	if (!name || !normalizePart(road)) return null;
	// Normal address keys strip control characters, so this namespace cannot collide.
	const key = '\u0000venue:' + JSON.stringify([name, normalizeMapAddress(location)]);
	const queryName = sanitizePlainText(title).replace(
		/(?<![\p{L}\p{N}])och(?![\p{L}\p{N}])/giu,
		'&'
	);
	return {
		key,
		name,
		road: normalizePart(road),
		houseNumber: normalizePart(houseNumber),
		postcode: postcodeDigits(postcode),
		town,
		query: queryName + ', ' + road
	};
};

export type VenueFallback = NonNullable<ReturnType<typeof createVenueFallback>>;

interface VenueCandidate {
	position: Coordinates;
	municipality: string;
	matchesTown: boolean;
}

const swedishResult = (value: unknown) => {
	const position = coordinatesFromNominatimResult(value);
	const result = value as NominatimResult;
	if (!position || result.address?.country_code !== 'se') return null;
	return { position, result, address: result.address };
};

export const matchVenue = (results: unknown[], fallback: VenueFallback): VenueCandidate | null => {
	const matches: VenueCandidate[] = [];
	for (const value of results) {
		const candidate = swedishResult(value);
		if (!candidate) continue;
		const { position, result, address } = candidate;
		if (
			typeof result.category !== 'string' ||
			typeof result.type !== 'string' ||
			!VENUE_TAGS.has(result.category + ':' + result.type) ||
			normalizeName(result.name) !== fallback.name ||
			normalizePart(address.road) !== fallback.road ||
			(address.house_number !== undefined &&
				normalizePart(address.house_number) !== fallback.houseNumber) ||
			(address.postcode !== undefined && postcodeDigits(address.postcode) !== fallback.postcode)
		)
			continue;

		const matchesTown = [address.city, address.town, address.village, address.hamlet].some(
			(locality) => normalizePart(locality) === normalizePart(fallback.town)
		);
		matches.push({ position, matchesTown, municipality: normalizePart(address.municipality) });
	}
	return matches.length === 1 ? matches[0] : null;
};

const LOCALITY_TYPES = new Set(['city', 'town', 'village', 'hamlet']);

export const verifyNearbyTown = (
	results: unknown[],
	fallback: VenueFallback,
	venue: VenueCandidate
): boolean => {
	const towns = results.flatMap((value) => {
		const candidate = swedishResult(value);
		if (!candidate) return [];
		const { result, address } = candidate;
		return result.category === 'place' &&
			result.type &&
			LOCALITY_TYPES.has(result.type) &&
			normalizePart(result.name) === normalizePart(fallback.town) &&
			postcodeDigits(address.postcode) === fallback.postcode
			? [candidate]
			: [];
	});
	if (
		towns.length !== 1 ||
		!venue.municipality ||
		normalizePart(towns[0].address.municipality) !== venue.municipality
	)
		return false;
	const distance = distanceKm(venue.position, towns[0].position);
	return distance !== null && distance <= 10;
};
