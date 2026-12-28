import { MAX_SHORT_TEXT } from '#lib/constants.js';
import { sanitizePlainText } from '#lib/utils/review-text.js';
import type { Coordinates } from '#lib/types/review-location.js';
import type { MapGeocode } from '#lib/types/map-geocode.js';
import { normalizeMapAddress } from '#lib/utils/map-address.js';
import { isValidCoordinates } from '#lib/utils/review-distance.js';

export { normalizeMapAddress };

const FALLBACK_STREET_TYPES = new Set([
	'tn',
	'tänav',
	'st',
	'street',
	'rd',
	'road',
	'ave',
	'avenue',
	'blvd',
	'boulevard',
	'ln',
	'lane',
	'dr',
	'drive',
	'str',
	'strasse',
	'straße',
	'iela',
	'gatvė',
	'g',
	'ul',
	'ulica'
]);

interface NominatimAddress {
	country_code?: string;
	house_number?: string;
	road?: string;
	postcode?: string;
	city?: string;
	town?: string;
	village?: string;
	municipality?: string;
	hamlet?: string;
}

export interface NominatimResult {
	name?: string;
	category?: string;
	type?: string;
	position: Coordinates;
	address?: NominatimAddress;
}

interface AddressFallback {
	query: string;
	road: string;
	houseNumber: string;
	remainder: string;
	requiresPostcodeMatch: boolean;
}

const isFiniteCoordinate = (value: unknown, min: number, max: number): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const parseCoordinate = (value: unknown): number => {
	if (typeof value === 'number') return value;
	if (typeof value !== 'string') return Number.NaN;
	const decimal = value.trim();
	return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(decimal)
		? Number(decimal)
		: Number.NaN;
};

export const hasValidCoordinates = (
	value: Pick<MapGeocode, 'latitude' | 'longitude'>
): value is Pick<MapGeocode, 'latitude' | 'longitude'> & {
	latitude: number;
	longitude: number;
} => isValidCoordinates(value);

const normalizeAddressPart = (value: string): string =>
	normalizeMapAddress(value)
		.normalize('NFKD')
		.replace(/\p{Mark}/gu, '')
		.replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
		.trim();

const containsAddressPart = (source: string, value: string): boolean =>
	value.length > 0 && ` ${source} `.includes(` ${value} `);

export const createAddressFallback = (address: string): AddressFallback | null => {
	const components = address.split(',').map((component) => component.trim());
	if (components.length < 2 || components.some((component) => component.length === 0)) return null;

	const streetParts = components[0].split(/\s+/);
	if (streetParts.length < 3) return null;

	const houseNumber = streetParts.at(-1)!;
	if (!/^\d[\p{Letter}\p{Number}/-]*$/u.test(houseNumber)) return null;

	const streetType = normalizeAddressPart(streetParts.at(-2)!);
	if (!FALLBACK_STREET_TYPES.has(streetType)) return null;

	const road = streetParts.slice(0, -2).join(' ');
	if (!road) return null;

	const remainderComponents = components.slice(1);
	return {
		query: [`${road} ${houseNumber}`, ...remainderComponents].join(', '),
		road,
		houseNumber,
		remainder: normalizeAddressPart(remainderComponents.join(' ')),
		requiresPostcodeMatch: remainderComponents.some((component) => {
			const firstToken = component.split(/\s+/)[0] ?? '';
			return /\d/u.test(firstToken);
		})
	};
};

export const parseSwedishAddress = (location: string) => {
	if (location.length > MAX_SHORT_TEXT) return null;
	const address = sanitizePlainText(location);
	const parts = address.split(',').map((part) => part.trim());
	if (parts.length !== 2 && parts.length !== 3) return null;
	const [street, locality, country] = parts;
	if (country !== undefined && !/^(?:Sverige|Sweden|SE)$/i.test(country)) return null;
	const streetMatch = /^(.+) (\d+\p{L}?)$/u.exec(street);
	const localityMatch = /^(\d{3} ?\d{2}) (\p{L}[\p{L} .'-]*)$/u.exec(locality);
	if (!streetMatch || !localityMatch || createAddressFallback(address)) return null;
	const [, road, houseNumber] = streetMatch;
	const [, postcode, town] = localityMatch;
	return { road, houseNumber, postcode, town };
};

export const coordinatesFromNominatimResult = (
	result: unknown
): { latitude: number; longitude: number } | null => {
	if (!result || typeof result !== 'object') return null;
	const candidate = result as { lat?: unknown; lon?: unknown };
	const latitude = parseCoordinate(candidate.lat);
	const longitude = parseCoordinate(candidate.lon);
	if (!isFiniteCoordinate(latitude, -90, 90) || !isFiniteCoordinate(longitude, -180, 180)) {
		return null;
	}
	return { latitude, longitude };
};

export const parseNominatimResult = (value: unknown): NominatimResult | null => {
	const position = coordinatesFromNominatimResult(value);
	if (!position) return null;
	const { name, category, type, address } = value as Record<string, unknown>;
	if (name !== undefined && typeof name !== 'string') return null;
	if (category !== undefined && typeof category !== 'string') return null;
	if (type !== undefined && typeof type !== 'string') return null;
	if (
		address !== undefined &&
		(!address ||
			typeof address !== 'object' ||
			Array.isArray(address) ||
			Object.values(address).some((part) => typeof part !== 'string'))
	)
		return null;
	return { position, name, category, type, address };
};

export const coordinatesFromFallbackResult = (
	{ position, address: details }: NominatimResult,
	fallback: AddressFallback
): Coordinates | null => {
	if (!details || typeof details.road !== 'string' || typeof details.house_number !== 'string') {
		return null;
	}

	if (normalizeAddressPart(details.road) !== normalizeAddressPart(fallback.road)) return null;
	if (normalizeAddressPart(details.house_number) !== normalizeAddressPart(fallback.houseNumber)) {
		return null;
	}

	const localityMatches = [
		details.city,
		details.town,
		details.village,
		details.municipality,
		details.hamlet
	].some(
		(value) =>
			typeof value === 'string' &&
			containsAddressPart(fallback.remainder, normalizeAddressPart(value))
	);
	if (!localityMatches) return null;

	if (
		fallback.requiresPostcodeMatch &&
		(typeof details.postcode !== 'string' ||
			!containsAddressPart(fallback.remainder, normalizeAddressPart(details.postcode)))
	) {
		return null;
	}

	return position;
};
