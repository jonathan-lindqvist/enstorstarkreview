import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BarReview } from '#lib/types/bar-review.js';
import { createReviewRatingValues } from '#lib/review-metadata.js';
import { ACTIVE_REVIEW_FILTER, PUBLIC_REVIEW_FILTER } from '#lib/server/review-publication.js';

const mocks = vi.hoisted(() => ({
	find: vi.fn(),
	findOne: vi.fn(),
	rows: vi.fn(),
	geocodesFind: vi.fn(),
	geocodes: vi.fn(),
	write: vi.fn(),
	geocode: vi.fn()
}));
vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/db/bars.js', () => ({ bars: mocks }));
vi.mock('#lib/db/map-geocodes.js', () => ({
	mapGeocodes: { find: mocks.geocodesFind, updateOne: mocks.write }
}));
vi.mock('#lib/server/reviews/production.js', () => ({ publishReviewDependencies: {} }));
vi.mock('#lib/server/bar-awards.js', () => ({ loadBarAwardLabels: async () => ({}) }));
vi.mock('#lib/server/audit.js', () => ({ logAuditEvent: vi.fn() }));
vi.mock('#lib/server/review-map.js', () => ({ resolveOnePublicReviewMapMarker: mocks.geocode }));

import { load as homeLoad } from './+page.server';
import { load as detailLoad } from './[slug]/+page.server';

const review = (status?: 'draft' | 'published'): BarReview => ({
	_id: new ObjectId(),
	slug: 'baren',
	title: 'Baren',
	description: 'En recension.',
	location: 'Måsgatan 4',
	image: 'image.png',
	author: 'test',
	rating: 2,
	...createReviewRatingValues(3),
	...(status ? { publicationStatus: status } : {}),
	createdAt: new Date(),
	updatedAt: new Date()
});
const event = (authenticated: boolean) => ({
	url: new URL('http://localhost/?sort=nearest'),
	request: new Request('http://localhost/?sort=nearest'),
	cookies: { get: vi.fn() },
	locals: { user: authenticated ? { username: 'test' } : null },
	params: { slug: 'baren' },
	setHeaders: vi.fn()
});
const detailEvent = (authenticated: boolean) => ({
	...event(authenticated),
	url: new URL('http://localhost/baren'),
	request: new Request('http://localhost/baren')
});

beforeEach(() => {
	vi.resetAllMocks();
	mocks.find.mockImplementation(() => ({ toArray: mocks.rows }));
	mocks.geocodesFind.mockImplementation(() => ({ toArray: mocks.geocodes }));
	mocks.geocodes.mockResolvedValue([
		{ addressKey: 'måsgatan 4', status: 'resolved', latitude: 57.72, longitude: 12.03 }
	]);
});

describe('authorized distance presentation data', () => {
	it.each([undefined, 'published', 'draft'] as const)(
		'enriches an already-visible %s review without adding stored fields',
		async (status) => {
			const bar = review(status);
			const authenticated = status === 'draft';
			mocks.rows.mockResolvedValue([bar]);
			const result = await homeLoad(event(authenticated) as never);
			expect(result).toMatchObject({
				sort: 'nearest',
				coordinatesByReviewId: { [bar._id.toString()]: { latitude: 57.72, longitude: 12.03 } }
			});
			expect(mocks.find).toHaveBeenCalledWith(
				{
					$and: [{ $and: [{}, {}] }, authenticated ? ACTIVE_REVIEW_FILTER : PUBLIC_REVIEW_FILTER]
				},
				expect.objectContaining({ limit: 25 })
			);
			expect(mocks.find.mock.invocationCallOrder[0]).toBeLessThan(
				mocks.geocodesFind.mock.invocationCallOrder[0]
			);
			expect(result).toHaveProperty('bars.0.location', 'Måsgatan 4');
			expect(result).not.toHaveProperty('bars.0.latitude');
			expect(mocks.write).not.toHaveBeenCalled();
			expect(mocks.geocode).not.toHaveBeenCalled();
		}
	);
	it('does not load coordinates for anonymous drafts, unknown states or missing detail reviews', async () => {
		mocks.rows.mockResolvedValue([]);
		mocks.findOne.mockResolvedValue(null);
		await expect(homeLoad(event(false) as never)).resolves.toMatchObject({
			bars: [],
			coordinatesByReviewId: {}
		});
		await expect(detailLoad(detailEvent(false) as never)).rejects.toMatchObject({ status: 404 });
		expect(mocks.findOne).toHaveBeenCalledWith({ $and: [{ slug: 'baren' }, PUBLIC_REVIEW_FILTER] });
		expect(mocks.geocodesFind).not.toHaveBeenCalled();
	});
	it('checks the detail slug before loading a review or coordinates', async () => {
		await expect(
			detailLoad({ ...detailEvent(false), params: { slug: '%' } } as never)
		).rejects.toMatchObject({ status: 404 });
		expect(mocks.findOne).not.toHaveBeenCalled();
		expect(mocks.geocodesFind).not.toHaveBeenCalled();
	});
	it.each([true, false])(
		'enriches details after visibility checks (authenticated: %s)',
		async (authenticated) => {
			mocks.findOne.mockResolvedValue(review(authenticated ? 'draft' : 'published'));
			const result = await detailLoad(detailEvent(authenticated) as never);
			expect(result).toMatchObject({ coordinates: { latitude: 57.72, longitude: 12.03 } });
			expect(mocks.findOne).toHaveBeenCalledWith({
				$and: [{ slug: 'baren' }, authenticated ? ACTIVE_REVIEW_FILTER : PUBLIC_REVIEW_FILTER]
			});
			expect(mocks.findOne.mock.invocationCallOrder[0]).toBeLessThan(
				mocks.geocodesFind.mock.invocationCallOrder[0]
			);
		}
	);
	it('keeps both pages readable when coordinates are missing or their lookup fails', async () => {
		const bar = review();
		mocks.rows.mockResolvedValue([bar]);
		mocks.findOne.mockResolvedValue(bar);
		for (const fail of [false, true]) {
			if (fail) mocks.geocodes.mockRejectedValue(new Error('database offline'));
			else mocks.geocodes.mockResolvedValue([]);
			await expect(homeLoad(event(false) as never)).resolves.toMatchObject({
				bars: [{ title: 'Baren' }],
				coordinatesByReviewId: {}
			});
			await expect(detailLoad(detailEvent(false) as never)).resolves.toMatchObject({
				bar: { title: 'Baren' },
				coordinates: null
			});
		}
		expect(mocks.write).not.toHaveBeenCalled();
		expect(mocks.geocode).not.toHaveBeenCalled();
	});
});
