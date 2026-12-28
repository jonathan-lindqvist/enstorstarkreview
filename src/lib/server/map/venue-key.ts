import { normalizeMapAddress } from '#lib/utils/map-address.js';

export const normalizeVenuePart = (value: unknown): string =>
	typeof value === 'string'
		? normalizeMapAddress(value)
				.normalize('NFC')
				.replace(/[^\p{L}\p{N}]+/gu, ' ')
				.trim()
		: '';

export const normalizeVenueName = (value: unknown) =>
	typeof value === 'string' ? normalizeVenuePart(value.replaceAll('&', ' och ')) : '';

// Persisted version 3 identity. Keep it independent of which addresses we can search today.
// Ordinary address keys strip control characters, so the two namespaces cannot collide.
export const createVenueGeocodeKey = (title: string, location: string): string => {
	const name = normalizeVenueName(title);
	const address = normalizeMapAddress(location);
	return name && address ? '\u0000venue:' + JSON.stringify([name, address]) : '';
};
