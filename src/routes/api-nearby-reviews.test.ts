import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ findOne: vi.fn(), comparison: vi.fn(), selection: vi.fn() }));
vi.mock('#lib/db/bars.js', () => ({ bars: { findOne: mocks.findOne } }));
vi.mock('#lib/server/places/selections.js', () => ({ loadPlaceSelection: mocks.selection }));
vi.mock('#lib/server/reviews/nearby-comparison.js', () => ({
	loadNearbyReviewComparison: mocks.comparison
}));

import { GET } from './api/v1/nearby-reviews/+server';

const event = (username: string | null, query = 'address=Gatan%201') =>
	({
		locals: { user: username ? { username } : null },
		request: new Request(`http://localhost/api/v1/nearby-reviews?${query}`),
		url: new URL(`http://localhost/api/v1/nearby-reviews?${query}`)
	}) as unknown as Parameters<typeof GET>[0];

const selectionQuery = 'address=Gatan%201&placeSelectionId=55e6d438-9981-4a56-bda8-01ad3ec2bd39';

beforeEach(() => {
	vi.resetAllMocks();
	mocks.comparison.mockResolvedValue({ available: true, coordinatesByAddress: {}, reviews: [] });
});

describe('API nearby reviews route', () => {
	it('rejects anonymous requests before reading reviews', async () => {
		expect((await GET(event(null, selectionQuery))).status).toBe(401);
		expect(mocks.comparison).not.toHaveBeenCalled();
		expect(mocks.findOne).not.toHaveBeenCalled();
		expect(mocks.selection).not.toHaveBeenCalled();
	});

	it('rejects malformed input before reading reviews', async () => {
		for (const query of [
			'',
			'address=%20',
			'address=a&exclude=%25',
			'address=a&placeSelectionId=bad',
			selectionQuery + '&placeSelectionId=bad'
		]) {
			expect((await GET(event('bob', query))).status).toBe(400);
		}
		expect(mocks.comparison).not.toHaveBeenCalled();
		expect(mocks.selection).not.toHaveBeenCalled();
	});

	it('uses the verified selection ahead of the saved address center, with a safe fallback', async () => {
		mocks.comparison.mockResolvedValue({
			available: true,
			coordinatesByAddress: { 'gatan 1': { latitude: 57, longitude: 11.95 } },
			reviews: [
				{
					id: '1',
					slug: 'nearby',
					title: 'Nearby',
					coordinates: { latitude: 57.7, longitude: 11.95 }
				}
			]
		});
		mocks.selection.mockResolvedValue({ addressKey: 'gatan 1', latitude: 57.7, longitude: 11.95 });
		const selected = await GET(event('bob', selectionQuery));
		expect((await selected.json()).summary.counts).toEqual([1, 1, 1]);

		for (const position of [null, { addressKey: 'gatan 2', latitude: 57.7, longitude: 11.95 }]) {
			mocks.selection.mockResolvedValue(position);
			const fallback = await GET(event('bob', selectionQuery));
			expect((await fallback.json()).summary.counts).toEqual([0, 0, 0]);
		}
	});

	it('reports an unavailable comparison instead of empty counts', async () => {
		mocks.comparison.mockResolvedValue({ available: false, coordinatesByAddress: {}, reviews: [] });

		const response = await GET(event('bob'));

		expect(response.status).toBe(503);
		expect((await response.json()).code).toBe('service_unavailable');
	});
});
