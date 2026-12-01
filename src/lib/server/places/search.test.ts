import { describe, expect, it, vi } from 'vitest';
import { searchPlaces } from './search';

const gothenburg = {
	name: 'Ölbaren',
	address: 'Gatan 1, 411 01 Göteborg',
	latitude: 57.7,
	longitude: 11.95
};
const abroad = {
	name: 'Ölbaren',
	address: 'Gatan 2, 123 Tallinn, Estland',
	latitude: 59.4,
	longitude: 24.74
};

const dependencies = () => ({
	consumeProviderQuota: vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 }),
	loadPublished: vi
		.fn()
		.mockResolvedValue([{ title: gothenburg.name, location: gothenburg.address }]),
	findVenues: vi.fn().mockResolvedValue([abroad, gothenburg]),
	saveSelections: vi.fn(async (venues: (typeof gothenburg)[]) =>
		venues.map(({ name, address, latitude, longitude }, index) => ({
			name,
			address,
			placeSelectionId: String(index),
			position: { latitude, longitude }
		}))
	)
});

describe('searchPlaces', () => {
	it('returns published matches while the shared provider quota is exhausted', async () => {
		const deps = dependencies();
		deps.consumeProviderQuota.mockResolvedValue({ allowed: false, retryAfterSeconds: 3 });
		await expect(searchPlaces('Ölb', deps)).resolves.toMatchObject({
			suggestions: [{ name: gothenburg.name, address: gothenburg.address }]
		});
		expect(deps.findVenues).not.toHaveBeenCalled();
		expect(deps.saveSelections).not.toHaveBeenCalled();
	});

	it('returns the retry delay when the provider is throttled and there are no local matches', async () => {
		const deps = dependencies();
		deps.consumeProviderQuota.mockResolvedValue({ allowed: false, retryAfterSeconds: 3 });
		deps.loadPublished.mockResolvedValue([]);
		await expect(searchPlaces('Ölb', deps)).resolves.toEqual({ retryAfterSeconds: 3 });
		expect(deps.findVenues).not.toHaveBeenCalled();
	});

	it('makes the published venue selectable with its own point when Photon is throttled', async () => {
		const deps = dependencies();
		deps.consumeProviderQuota.mockResolvedValue({ allowed: false, retryAfterSeconds: 3 });
		deps.loadPublished.mockResolvedValue([
			{
				title: gothenburg.name,
				location: gothenburg.address,
				mapPosition: {
					addressKey: gothenburg.address.toLowerCase(),
					latitude: 57.7,
					longitude: 11.95
				}
			}
		]);

		await expect(searchPlaces('Ölb', deps)).resolves.toEqual({
			suggestions: [
				{
					name: gothenburg.name,
					address: gothenburg.address,
					placeSelectionId: '0',
					position: { latitude: 57.7, longitude: 11.95 }
				}
			]
		});
		expect(deps.findVenues).not.toHaveBeenCalled();
		expect(deps.saveSelections).toHaveBeenCalledWith([gothenburg]);
	});

	it('keeps distinct verified points selectable even when the name and address match', async () => {
		const deps = dependencies();
		deps.loadPublished.mockResolvedValue([
			{
				title: gothenburg.name,
				location: gothenburg.address,
				mapPosition: {
					addressKey: gothenburg.address.toLowerCase(),
					latitude: 57.71,
					longitude: 11.95
				}
			}
		]);
		await expect(searchPlaces('Ölb', deps)).resolves.toMatchObject({
			suggestions: [
				{ placeSelectionId: '0', position: { latitude: 57.71 }, source: 'publishedReview' },
				{ placeSelectionId: '1', position: { latitude: 57.7 }, source: 'openStreetMap' },
				{ name: abroad.name, address: abroad.address }
			]
		});
	});

	it('ranks Göteborg first among equal matches and keeps the verified reference on a duplicate', async () => {
		const deps = dependencies();
		await expect(searchPlaces('Ölb', deps)).resolves.toEqual({
			suggestions: [
				{
					name: gothenburg.name,
					address: gothenburg.address,
					placeSelectionId: '0',
					position: { latitude: 57.7, longitude: 11.95 }
				},
				{
					name: abroad.name,
					address: abroad.address,
					placeSelectionId: '1',
					position: { latitude: 59.4, longitude: 24.74 }
				}
			]
		});
		expect(deps.saveSelections).toHaveBeenCalledWith([gothenburg, abroad]);
	});
	it('keeps published suggestions when the provider fails and reports unavailable when no fallback exists', async () => {
		const deps = dependencies();
		deps.findVenues.mockRejectedValue(new Error('timeout'));
		await expect(searchPlaces('Ölb', deps)).resolves.toEqual({
			suggestions: [{ name: gothenburg.name, address: gothenburg.address }]
		});
		deps.loadPublished.mockResolvedValue([]);
		await expect(searchPlaces('Ölb', deps)).resolves.toBeNull();
	});
});
