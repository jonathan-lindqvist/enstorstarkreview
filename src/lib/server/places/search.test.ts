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
	loadPublished: vi
		.fn()
		.mockResolvedValue([{ title: gothenburg.name, location: gothenburg.address }]),
	findVenues: vi.fn().mockResolvedValue([abroad, gothenburg]),
	saveSelections: vi.fn(async (venues: (typeof gothenburg)[]) =>
		venues.map(({ name, address }, index) => ({ name, address, placeSelectionId: String(index) }))
	)
});

describe('searchPlaces', () => {
	it('ranks Göteborg first among equal matches and keeps the verified reference on a duplicate', async () => {
		const deps = dependencies();
		await expect(searchPlaces('Ölb', deps)).resolves.toEqual([
			{ name: gothenburg.name, address: gothenburg.address, placeSelectionId: '0' },
			{ name: abroad.name, address: abroad.address, placeSelectionId: '1' }
		]);
		expect(deps.saveSelections).toHaveBeenCalledWith([gothenburg, abroad]);
	});
	it('keeps published suggestions when the provider fails and reports unavailable when no fallback exists', async () => {
		const deps = dependencies();
		deps.findVenues.mockRejectedValue(new Error('timeout'));
		await expect(searchPlaces('Ölb', deps)).resolves.toEqual([
			{ name: gothenburg.name, address: gothenburg.address }
		]);
		deps.loadPublished.mockResolvedValue([]);
		await expect(searchPlaces('Ölb', deps)).resolves.toBeNull();
	});
});
