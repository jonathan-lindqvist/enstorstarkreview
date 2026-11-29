import { describe, expect, it, vi } from 'vitest';
import { createPhotonClient } from './photon';

const feature = (properties: Record<string, unknown>, coordinates = [11.95, 57.7]) => ({
	type: 'Feature',
	properties,
	geometry: { type: 'Point', coordinates }
});

describe('Photon venue search', () => {
	it('keeps complete worldwide venue addresses and their verified coordinates', async () => {
		const fetchImplementation = vi.fn(async () =>
			Response.json({
				type: 'FeatureCollection',
				features: [
					feature({
						name: 'Kartbaren',
						street: 'Kartgatan',
						housenumber: '2B',
						postcode: '41330',
						city: 'Göteborg',
						countrycode: 'SE',
						country: 'Sverige',
						osm_key: 'amenity',
						osm_value: 'pub'
					}),
					feature(
						{
							name: 'Kartbaren',
							street: 'Av. da Praia',
							housenumber: '25',
							postcode: '2520-051',
							city: 'Ferrel',
							countrycode: 'PT',
							country: 'Portugal',
							osm_key: 'amenity',
							osm_value: 'restaurant'
						},
						[-9.3, 39.3]
					),
					feature({
						name: 'Kartbaren',
						street: 'Kartgatan',
						city: 'Göteborg',
						countrycode: 'SE',
						osm_key: 'amenity',
						osm_value: 'pub'
					}),
					feature(
						{
							name: 'Kartbaren',
							street: 'Kartgatan',
							housenumber: '10',
							city: 'Göteborg',
							countrycode: 'SE',
							osm_key: 'amenity',
							osm_value: 'pub'
						},
						[11, 200]
					)
				]
			})
		);
		const lookup = createPhotonClient(fetchImplementation);
		await expect(lookup('Kartbaren')).resolves.toEqual([
			{
				name: 'Kartbaren',
				address: 'Kartgatan 2B, 413 30 Göteborg',
				latitude: 57.7,
				longitude: 11.95
			},
			{
				name: 'Kartbaren',
				address: 'Av. da Praia 25, 2520-051 Ferrel, Portugal',
				latitude: 39.3,
				longitude: -9.3
			}
		]);
		const [url] = fetchImplementation.mock.calls[0] as unknown as [URL];
		expect(url.origin).toBe('https://photon.komoot.io');
		expect(url.searchParams.get('q')).toBe('Kartbaren');
		expect(url.searchParams.get('lat')).toBe('57.7089');
		expect(url.searchParams.has('countrycode')).toBe(false);
	});

	it('fails over on an invalid provider response', async () => {
		const lookup = createPhotonClient(async () => Response.json({ features: 42 }));
		await expect(lookup('Kartbaren')).rejects.toThrow();
	});
});
