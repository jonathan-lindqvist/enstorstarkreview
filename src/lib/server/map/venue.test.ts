import { describe, expect, it, vi } from 'vitest';
import { createVenueFallback, matchVenue, verifyNearbyTown } from './venue';
import { createNominatimClient } from './nominatim';
import { normalizeMapAddress } from './address';

const location = 'Bergarvägen 31, 846 97 Bruksvallarna';
const fallback = createVenueFallback('Grytan kök och bar', location)!;
const address = { road: 'Bergarvägen', municipality: 'Härjedalens kommun', country_code: 'se' };
const restaurant = {
	name: 'Grytan Kök & Bar',
	category: 'amenity',
	type: 'restaurant',
	address,
	lat: '62.7009573',
	lon: '12.3879204'
};
const town = {
	category: 'place',
	type: 'village',
	name: 'Bruksvallarna',
	address: { ...address, postcode: '84697' },
	lat: '62.6403098',
	lon: '12.4422158'
};
const candidate = matchVenue([restaurant], fallback)!;

describe('Swedish venue lookup', () => {
	it('supports Swedish country suffixes, compact postcodes, house letters and whole-word och', () => {
		const venue = createVenueFallback(
			'Roch & Kök OCH Bar',
			'Lilla Torget 3B, 41105 Göteborg, Sverige'
		);
		expect(venue).toMatchObject({
			query: 'Roch & Kök & Bar, Lilla Torget',
			postcode: '41105',
			houseNumber: '3b'
		});
		expect(createVenueFallback(' GRYTAN kök & bar!', location)?.key).toBe(fallback.key);
		expect(normalizeMapAddress(fallback.key)).not.toBe(fallback.key);
	});

	it.each([
		'Bergarvägen 31, Bruksvallarna',
		'Bergarvägen, 846 97 Bruksvallarna',
		'Väg 1, 12345 Berlin, Tyskland',
		'Kullassepa tn 4, 10146 Tallinn',
		'A 3, 1234 Test'
	])('skips unsupported addresses (%s)', (value) => {
		expect(createVenueFallback('Bar', value)).toBeNull();
	});

	it('rejects blank and oversized names and addresses', () => {
		for (const name of ['', '!?', 'x'.repeat(301)])
			expect(createVenueFallback(name, location)).toBeNull();
		expect(createVenueFallback('Bar', 'x'.repeat(300) + location)).toBeNull();
	});

	it('rejects mismatched or ambiguous venues and malformed details', () => {
		const invalid = [
			null,
			{ ...restaurant, lat: 'NaN' },
			{ ...restaurant, name: 'Grytan Kok & Bar' },
			{ ...restaurant, name: 'Grytan' },
			{ ...restaurant, type: 'bank' },
			...[
				{ country_code: 'no' },
				{ road: 'Bergavägen' },
				{ postcode: '830 50' },
				{ house_number: '31B' },
				{ house_number: 31 },
				{ postcode: null }
			].map((fields) => ({ ...restaurant, address: { ...address, ...fields } }))
		];
		for (const result of invalid) expect(matchVenue([result], fallback)).toBeNull();
		expect(matchVenue([restaurant, { ...restaurant, lon: '12.38' }], fallback)).toBeNull();
		expect(matchVenue([...invalid, restaurant], fallback)).toEqual(candidate);
	});

	it('rejects conflicting, missing, ambiguous or distant postal towns', () => {
		expect(verifyNearbyTown([town], fallback, candidate)).toBe(true);
		for (const results of [
			[],
			[town, town],
			[{ ...town, name: 'Funäsdalen' }],
			[{ ...town, type: 'postcode' }],
			[{ ...town, lat: 61 }],
			[{ ...town, lat: 92 }],
			...[
				{ country_code: 'no' },
				{ postcode: undefined },
				{ postcode: '10000' },
				{ municipality: 'Annan kommun' },
				{ municipality: undefined }
			].map((fields) => [{ ...town, address: { ...town.address, ...fields } }])
		])
			expect(verifyNearbyTown(results, fallback, candidate)).toBe(false);
	});

	it('allows exactly ten kilometres and rejects a point one metre farther away', () => {
		const origin = { ...candidate, position: { latitude: 0, longitude: 0 } };
		const point = (km: number) => ({ ...town, lat: ((km / 6371) * 180) / Math.PI, lon: 0 });
		expect(verifyNearbyTown([point(10)], fallback, origin)).toBe(true);
		expect(verifyNearbyTown([point(10.001)], fallback, origin)).toBe(false);
	});

	it('accepts a matching town directly without another request', async () => {
		const fetchImplementation = vi.fn(async () =>
			Response.json([
				{
					...restaurant,
					address: { ...address, town: 'Bruksvallarna', house_number: '31', postcode: '84697' }
				}
			])
		);
		const client = createNominatimClient({ fetchImplementation });
		await expect(client.findVenue(fallback, async () => true)).resolves.toEqual(candidate.position);
		expect(fetchImplementation).toHaveBeenCalledTimes(1);
	});

	it('stops before the town request if the review changes', async () => {
		const fetchImplementation = vi.fn(async () => Response.json([restaurant]));
		const client = createNominatimClient({ fetchImplementation, wait: async () => {} });
		const current = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		await expect(client.findVenue(fallback, current)).rejects.toThrow();
		expect(fetchImplementation).toHaveBeenCalledTimes(1);
	});

	it('bounds provider responses and stops on failures', async () => {
		for (const response of [
			new Response('invalid'),
			Response.json({}),
			Response.json(Array(6).fill(restaurant)),
			new Response(' '.repeat(128 * 1024) + '[]'),
			new Response(null, { status: 503 })
		]) {
			const fetchImplementation = vi.fn(async () => response);
			const client = createNominatimClient({ fetchImplementation });
			await expect(client.findVenue(fallback, async () => true)).rejects.toThrow();
			expect(fetchImplementation).toHaveBeenCalledTimes(1);
		}
	});
});
