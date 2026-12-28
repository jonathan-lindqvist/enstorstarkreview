import { MAX_SHORT_TEXT } from '#lib/constants.js';
import type { Coordinates } from '#lib/types/review-location.js';
import { distanceKm } from '#lib/utils/review-distance.js';
import { sanitizePlainText } from '#lib/utils/review-text.js';
import { normalizeVenueName, normalizeVenuePart } from './venue-key';
import { VENUE_TAGS } from '../places/provider';
import { parseSwedishAddress, type NominatimResult } from './address';

const postcodeDigits = (value: unknown) =>
	typeof value === 'string' && /^\d{3} ?\d{2}$/.test(value) ? value.replace(' ', '') : '';

export const createVenueSearch = (title: string, location: string) => {
	if (typeof title !== 'string' || title.length > MAX_SHORT_TEXT) return null;
	const address = parseSwedishAddress(location);
	const name = normalizeVenueName(title);
	if (!address || !name) return null;
	const road = normalizeVenuePart(address.road);
	if (!road) return null;
	const queryName = sanitizePlainText(title).replace(
		/(?<![\p{L}\p{N}])och(?![\p{L}\p{N}])/giu,
		'&'
	);
	return {
		name,
		road,
		houseNumber: normalizeVenuePart(address.houseNumber),
		postcode: postcodeDigits(address.postcode),
		town: address.town,
		query: queryName + ', ' + address.road
	};
};

export type VenueSearch = NonNullable<ReturnType<typeof createVenueSearch>>;

interface VenueCandidate {
	position: Coordinates;
	municipality: string;
	matchesTown: boolean;
}

export const matchVenue = (
	results: NominatimResult[],
	fallback: VenueSearch
): VenueCandidate | null => {
	const matches: VenueCandidate[] = [];
	for (const result of results) {
		const { position, address } = result;
		if (address?.country_code !== 'se') continue;
		if (
			typeof result.category !== 'string' ||
			typeof result.type !== 'string' ||
			!VENUE_TAGS.has(result.category + ':' + result.type) ||
			normalizeVenueName(result.name) !== fallback.name ||
			normalizeVenuePart(address.road) !== fallback.road ||
			(address.house_number !== undefined &&
				normalizeVenuePart(address.house_number) !== fallback.houseNumber) ||
			(address.postcode !== undefined && postcodeDigits(address.postcode) !== fallback.postcode)
		)
			continue;

		const matchesTown = [address.city, address.town, address.village, address.hamlet].some(
			(locality) => normalizeVenuePart(locality) === normalizeVenuePart(fallback.town)
		);
		matches.push({ position, matchesTown, municipality: normalizeVenuePart(address.municipality) });
	}
	return matches.length === 1 ? matches[0] : null;
};

const LOCALITY_TYPES = new Set(['city', 'town', 'village', 'hamlet']);

export const verifyNearbyTown = (
	results: NominatimResult[],
	fallback: VenueSearch,
	venue: VenueCandidate
): boolean => {
	const towns = results.filter(
		(result) =>
			result.address?.country_code === 'se' &&
			result.category === 'place' &&
			result.type &&
			LOCALITY_TYPES.has(result.type) &&
			normalizeVenuePart(result.name) === normalizeVenuePart(fallback.town) &&
			postcodeDigits(result.address.postcode) === fallback.postcode
	);
	if (
		towns.length !== 1 ||
		!venue.municipality ||
		normalizeVenuePart(towns[0].address?.municipality) !== venue.municipality
	)
		return false;
	const distance = distanceKm(venue.position, towns[0].position);
	return distance !== null && distance <= 10;
};
