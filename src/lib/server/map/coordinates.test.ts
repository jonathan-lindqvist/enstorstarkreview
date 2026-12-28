import { describe, expect, it, vi } from 'vitest';
import { createResolvedCoordinatesLoader, loadCoordinatesForReviews } from './coordinates';
import { createVenueGeocodeKey } from './venue-key';

describe('read-only saved coordinates', () => {
	it('uses only matching public review points and requests the address cache for the others', async () => {
		const location = 'Gatan 1';
		const mapPosition = { addressKey: 'gatan 1', latitude: 57.7, longitude: 11.95 };
		const shared = { latitude: 59.3, longitude: 18 };
		const published = {
			title: 'Bar',
			location,
			mapPosition,
			publicationStatus: 'published' as const
		};
		const draft = { ...published, publicationStatus: 'draft' as const };
		const stale = { ...published, location: 'Ändrad gata 2' };
		const unknown = { ...published, publicationStatus: null } as unknown as typeof published;
		const lookup = vi.fn(async () => new Map([['gatan 1', shared]]));
		const positions = await loadCoordinatesForReviews([published, draft, stale, unknown], lookup);
		expect(lookup).toHaveBeenCalledExactlyOnceWith(
			[location, stale.location, location],
			[createVenueGeocodeKey(stale.title, stale.location)]
		);
		expect(positions.get(published)).toEqual({ latitude: 57.7, longitude: 11.95 });
		expect(positions.get(draft)).toEqual(shared);
		expect(positions.get(unknown)).toEqual(shared);
		expect(positions.has(stale)).toBe(false);
	});

	it('reads persisted venue keys even when the address is ineligible for a new search', async () => {
		const review = { title: 'Grytan Kök & Bar', location: 'Bergarvägen 31, Bruksvallarna' };
		const addressKey = '\u0000venue:["grytan kök och bar","bergarvägen 31, bruksvallarna"]';
		const point = { latitude: 62.7009573, longitude: 12.3879204 };
		const load = createResolvedCoordinatesLoader({
			find: () => ({ toArray: async () => [{ addressKey, status: 'resolved', ...point }] })
		});
		const positions = await loadCoordinatesForReviews([review], load);
		expect(positions.get(review)).toEqual(point);
	});

	it('prefers a matching venue over a shared address without sharing it after a rename or move', async () => {
		const location = 'Bergarvägen 31, 846 97 Bruksvallarna';
		const review = { title: 'Grytan kök och bar', location };
		const other = { ...review, title: 'Andra baren' };
		const moved = { ...review, location: location.replace('31', '32') };
		const addressKey = location.toLowerCase();
		const venueKey = createVenueGeocodeKey(review.title, location);
		const shared = { latitude: 62.7018, longitude: 12.3873 };
		const venue = { latitude: 62.7009573, longitude: 12.3879204 };
		const verified = { ...review, mapPosition: { addressKey, latitude: 57, longitude: 12 } };
		const load = createResolvedCoordinatesLoader({
			find: () => ({
				toArray: async () => [
					{ addressKey, status: 'resolved', ...shared },
					{ addressKey: venueKey, status: 'resolved', ...venue }
				]
			})
		});
		const positions = await loadCoordinatesForReviews([review, other, moved, verified], load);
		expect(positions.get(review)).toEqual(venue);
		expect(positions.get(other)).toEqual(shared);
		expect(positions.has(moved)).toBe(false);
		expect(positions.get(verified)).toEqual({ latitude: 57, longitude: 12 });
	});

	it('looks up only supplied normalized addresses and returns valid resolved coordinates', async () => {
		const find = vi.fn(() => ({
			toArray: async () => [
				{
					addressKey: 'måsgatan 4',
					status: 'resolved',
					latitude: 57.72,
					longitude: 12.03,
					address: 'private metadata'
				},
				{ addressKey: 'felgatan 1', status: 'resolved', latitude: 100, longitude: 12 },
				{ addressKey: 'saknas 1', status: 'failed', latitude: 57, longitude: 12 },
				{ addressKey: 'annan 1', status: 'resolved', latitude: 57, longitude: 12 }
			]
		}));
		const load = createResolvedCoordinatesLoader({ find });
		const result = await load([' MÅSgatan\u0000  4 ', 'måsgatan 4', 'Felgatan 1', 'Saknas 1', '']);
		expect(find).toHaveBeenCalledExactlyOnceWith(
			{ addressKey: { $in: ['måsgatan 4', 'felgatan 1', 'saknas 1'] }, status: 'resolved' },
			{ projection: { _id: 0, addressKey: 1, status: 1, latitude: 1, longitude: 1 } }
		);
		expect([...result]).toEqual([['måsgatan 4', { latitude: 57.72, longitude: 12.03 }]]);
	});
	it('does no work for empty addresses and propagates dependency failures', async () => {
		const find = vi.fn(() => {
			throw new Error('database offline');
		});
		const load = createResolvedCoordinatesLoader({ find });
		expect(await load(['', ' '])).toEqual(new Map());
		expect(find).not.toHaveBeenCalled();
		await expect(load(['Gatan 1'])).rejects.toThrow('database offline');
	});
});
