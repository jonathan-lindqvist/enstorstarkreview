import type { Fetch } from '#lib/types/fetch.js';
import { createReviewMapService } from './service';
import { createMarkerLoader } from './markers';
import { createVenueGeocodeKey } from './venue-key';
import { createGeocodeStore } from './geocodes';
import { createNominatimClient } from './nominatim';
import { coordinatesFromNominatimResult, normalizeMapAddress } from './address';
import * as policy from './policy';
import { listPublicReviews } from '../reviews/queries';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';

const mocks = vi.hoisted(() => ({
	barsFind: vi.fn(),
	barRows: vi.fn(),
	geocodesFind: vi.fn(),
	geocodeRows: vi.fn(),
	geocodesFindOne: vi.fn(),
	geocodesInsertOne: vi.fn(),
	geocodesUpdateOne: vi.fn(),
	isCurrentPublicAddress: vi.fn(),
	onGeocodeResolved: vi.fn()
}));
vi.mock('#lib/db/bars.js', () => ({ bars: { find: mocks.barsFind } }));

const publicReview = {
	title: 'Kartbaren',
	slug: 'kartbaren',
	rating: 3,
	location: 'Exempelgatan 1, Stockholm'
};

const tallinnReview = {
	...publicReview,
	slug: 'tallinn-baren',
	location: 'Kullassepa tn 4, 10146 Tallinn, Estland'
};

const tallinnResult = {
	lat: '59.4366859',
	lon: '24.7444712',
	address: {
		house_number: '4',
		road: 'Kullassepa',
		city: 'Tallinn',
		postcode: '10146'
	}
};

const loadModule = async () => ({
	...createReviewMapService({
		markers: createMarkerLoader(listPublicReviews, { find: mocks.geocodesFind }),
		geocodes: createGeocodeStore({
			findOne: mocks.geocodesFindOne,
			insertOne: mocks.geocodesInsertOne,
			updateOne: mocks.geocodesUpdateOne
		}),
		nominatim: createNominatimClient(),
		isCurrentPublicAddress: mocks.isCurrentPublicAddress,
		onGeocodeResolved: mocks.onGeocodeResolved
	}),
	normalizeMapAddress,
	...policy
});

beforeEach(() => {
	vi.restoreAllMocks();
	mocks.barsFind.mockReset();
	mocks.barRows.mockReset();
	mocks.geocodesFind.mockReset();
	mocks.geocodeRows.mockReset();
	mocks.geocodesFindOne.mockReset();
	mocks.geocodesInsertOne.mockReset();
	mocks.geocodesUpdateOne.mockReset();
	mocks.onGeocodeResolved.mockReset();
	mocks.isCurrentPublicAddress.mockReset();
	mocks.isCurrentPublicAddress.mockResolvedValue(true);
	mocks.barsFind.mockImplementation(() => ({
		toArray: async () =>
			(await mocks.barRows()).map((row: object) => ({ _id: new ObjectId(), ...row }))
	}));
	mocks.geocodesFind.mockImplementation(() => ({ toArray: mocks.geocodeRows }));
	mocks.barRows.mockResolvedValue([publicReview]);
	mocks.geocodeRows.mockResolvedValue([]);
	mocks.geocodesFindOne.mockResolvedValue(null);
	mocks.geocodesInsertOne.mockResolvedValue({ acknowledged: true });
	mocks.geocodesUpdateOne.mockResolvedValue({ modifiedCount: 1 });
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('public review map data', () => {
	it('uses the published review point before its address cache and keeps the fallback per review', async () => {
		const addressKey = normalizeMapAddress(publicReview.location);
		const cached = { latitude: 59.3293, longitude: 18.0686 };
		const verified = { latitude: 57.7, longitude: 11.95 };
		const legacy = { ...publicReview, slug: 'legacy-same-address' };
		mocks.barRows.mockResolvedValue([
			{ ...publicReview, publicationStatus: 'published', mapPosition: { addressKey, ...verified } },
			legacy
		]);
		mocks.geocodeRows.mockResolvedValue([{ addressKey, status: 'resolved', ...cached }]);
		const { getPublicReviewMapData } = await loadModule();

		await expect(getPublicReviewMapData()).resolves.toEqual({
			markers: [
				{ ...publicReview, ...verified },
				{ ...legacy, ...cached }
			],
			totalReviews: 2
		});
	});

	it('serializes known attributes without dropping bars with malformed attribute data', async () => {
		mocks.barRows.mockResolvedValueOnce([
			{ ...publicReview, attributes: ['darts', 'quiz', 'invalid', 'darts'] },
			{ ...publicReview, slug: 'invalid-attributes', attributes: 'quiz' },
			{ ...publicReview, slug: 'legacy' }
		]);
		mocks.geocodeRows.mockResolvedValueOnce([
			{
				addressKey: 'exempelgatan 1, stockholm',
				status: 'resolved',
				latitude: 59.3293,
				longitude: 18.0686
			}
		]);
		const { getPublicReviewMapData } = await loadModule();
		const data = await getPublicReviewMapData();
		expect(data.markers).toHaveLength(3);
		expect(data.markers[0].attributes).toEqual(['quiz', 'darts']);
		expect(data.markers[1].attributes).toEqual([]);
		expect(data.markers[2].attributes).toBeUndefined();
	});

	it('returns valid resolved coordinates and queries with the strict public filter', async () => {
		mocks.geocodeRows.mockResolvedValueOnce([
			{
				addressKey: 'exempelgatan 1, stockholm',
				status: 'resolved',
				latitude: 59.3293,
				longitude: 18.0686
			}
		]);
		const { getPublicReviewMapData } = await loadModule();

		await expect(getPublicReviewMapData()).resolves.toEqual({
			markers: [{ ...publicReview, latitude: 59.3293, longitude: 18.0686 }],
			totalReviews: 1
		});
		expect(mocks.barsFind).toHaveBeenCalledWith(
			{
				$and: [
					{ deletedAt: { $exists: false } },
					{ $or: [{ publicationStatus: 'published' }, { publicationStatus: { $exists: false } }] }
				]
			},
			{
				projection: {
					_id: 1,
					title: 1,
					slug: 1,
					rating: 1,
					location: 1,
					mapPosition: 1,
					publicationStatus: 1,
					attributes: 1,
					beerPriceKr: 1,
					isHappyHourPrice: 1
				},
				sort: { updatedAt: -1, _id: 1 }
			}
		);
	});

	it('serializes valid regular and happy hour prices', async () => {
		mocks.barRows.mockResolvedValueOnce([
			{ ...publicReview, beerPriceKr: 65, isHappyHourPrice: false },
			{
				...publicReview,
				slug: 'happy-hour-baren',
				beerPriceKr: 79,
				isHappyHourPrice: true
			}
		]);
		mocks.geocodeRows.mockResolvedValueOnce([
			{
				addressKey: 'exempelgatan 1, stockholm',
				status: 'resolved',
				latitude: 59.3293,
				longitude: 18.0686
			}
		]);
		const { getPublicReviewMapData } = await loadModule();

		await expect(getPublicReviewMapData()).resolves.toEqual({
			markers: [
				{
					...publicReview,
					beerPriceKr: 65,
					isHappyHourPrice: false,
					latitude: 59.3293,
					longitude: 18.0686
				},
				{
					...publicReview,
					slug: 'happy-hour-baren',
					beerPriceKr: 79,
					isHappyHourPrice: true,
					latitude: 59.3293,
					longitude: 18.0686
				}
			],
			totalReviews: 2
		});
	});

	it('keeps the marker but omits invalid price data', async () => {
		mocks.barRows.mockResolvedValueOnce([
			{ ...publicReview, beerPriceKr: 1_000, isHappyHourPrice: true }
		]);
		mocks.geocodeRows.mockResolvedValueOnce([
			{
				addressKey: 'exempelgatan 1, stockholm',
				status: 'resolved',
				latitude: 59.3293,
				longitude: 18.0686
			}
		]);
		const { getPublicReviewMapData } = await loadModule();

		await expect(getPublicReviewMapData()).resolves.toEqual({
			markers: [{ ...publicReview, latitude: 59.3293, longitude: 18.0686 }],
			totalReviews: 1
		});
	});

	it('omits malformed coordinates without dropping the review count', async () => {
		mocks.geocodeRows.mockResolvedValueOnce([
			{
				addressKey: 'exempelgatan 1, stockholm',
				status: 'resolved',
				latitude: 100,
				longitude: 18.0686
			}
		]);
		const { getPublicReviewMapData } = await loadModule();

		await expect(getPublicReviewMapData()).resolves.toEqual({ markers: [], totalReviews: 1 });
	});

	it('reuses cached data until it is invalidated', async () => {
		const { getPublicReviewMapData, invalidatePublicReviewMapCache } = await loadModule();

		await getPublicReviewMapData();
		await getPublicReviewMapData();
		expect(mocks.barsFind).toHaveBeenCalledTimes(1);

		invalidatePublicReviewMapCache();
		await getPublicReviewMapData();
		expect(mocks.barsFind).toHaveBeenCalledTimes(2);
	});

	it('shares an in-flight map data read between simultaneous requests', async () => {
		let resolveRows: (value: (typeof publicReview)[]) => void;
		mocks.barRows.mockImplementationOnce(
			() => new Promise<(typeof publicReview)[]>((resolve) => (resolveRows = resolve))
		);
		const { getPublicReviewMapData } = await loadModule();

		const firstRequest = getPublicReviewMapData();
		const secondRequest = getPublicReviewMapData();
		expect(mocks.barsFind).toHaveBeenCalledTimes(1);

		resolveRows!([publicReview]);
		await expect(Promise.all([firstRequest, secondRequest])).resolves.toHaveLength(2);
	});

	it('normalizes whitespace, control characters, and Swedish casing in address cache keys', async () => {
		const { normalizeMapAddress } = await loadModule();

		expect(normalizeMapAddress('  MÅSgatan\u0000  4\n ')).toBe('måsgatan 4');
	});
});

describe('gradual public geocoding', () => {
	it.each([null, '', '  ', false, [], {}, '0x10'].map((value) => [value]))(
		'rejects malformed coordinates (%j) without converting them to a real point',
		(value) => {
			expect(coordinatesFromNominatimResult({ lat: value, lon: '0' })).toBeNull();
			expect(coordinatesFromNominatimResult({ lat: '0', lon: value })).toBeNull();
		}
	);

	it('resolves Grytan by name and street after verifying its nearby postal town', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
		const review = {
			_id: new ObjectId(),
			title: 'Grytan kök och bar',
			slug: 'grytan-kok-och-bar',
			location: 'Bergarvägen 31, 846 97 Bruksvallarna',
			rating: 0
		};
		mocks.barRows.mockResolvedValue([review]);
		const municipality = 'Härjedalens kommun';
		const responses = [
			[],
			[
				{
					name: 'Grytan Kök & Bar',
					category: 'amenity',
					type: 'restaurant',
					lat: '62.7009573',
					lon: '12.3879204',
					address: {
						road: 'Bergarvägen',
						village: 'Ramundberget',
						municipality,
						country_code: 'se'
					}
				}
			],
			[
				{
					name: 'Bruksvallarna',
					category: 'place',
					type: 'village',
					lat: '62.6403098',
					lon: '12.4422158',
					address: {
						village: 'Bruksvallarna',
						postcode: '846 97',
						municipality,
						country_code: 'se'
					}
				}
			]
		];
		const requests: { url: URL; time: number }[] = [];
		vi.stubGlobal('fetch', async (url: URL) => {
			requests.push({ url, time: Date.now() });
			return Response.json(responses.shift());
		});
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		const resolution = resolveOnePublicReviewMapMarker();
		await vi.advanceTimersByTimeAsync(2100);
		const marker = await resolution;
		expect(marker).toMatchObject({
			slug: review.slug,
			latitude: 62.7009573,
			longitude: 12.3879204
		});
		expect(marker).not.toHaveProperty('_id');
		expect(requests.map(({ url }) => url.searchParams.get('q'))).toEqual([
			review.location,
			'Grytan kök & bar, Bergarvägen',
			'Bruksvallarna'
		]);
		for (const [i, layer] of ['poi', 'address'].entries()) {
			const { time, url } = requests[i + 1];
			expect(time - requests[i].time).toBeGreaterThanOrEqual(1000);
			expect(Object.fromEntries(url.searchParams)).toMatchObject({
				layer,
				countrycodes: 'se',
				addressdetails: '1',
				limit: '5'
			});
		}
		expect(mocks.onGeocodeResolved).toHaveBeenCalledTimes(1);
	});

	it('skips saved pins in one read and tries another venue at the same cached empty address', async () => {
		const location = 'Bergarvägen 31, 846 97 Bruksvallarna';
		const first = { ...publicReview, title: 'Grytan', location };
		const second = { ...publicReview, title: 'Puben', slug: 'puben', location };
		mocks.barRows.mockResolvedValue([first, second]);
		mocks.geocodeRows.mockResolvedValue([
			{
				addressKey: createVenueGeocodeKey(first.title, location),
				status: 'resolved',
				latitude: 62.7,
				longitude: 12.38
			}
		]);
		mocks.geocodesFindOne.mockImplementation(async ({ addressKey }) =>
			addressKey === normalizeMapAddress(location)
				? {
						status: 'not_found',
						exactEmpty: true,
						strategyVersion: 3,
						retryAt: new Date(Date.now() + 60000)
					}
				: null
		);
		const fetchMock = vi.fn(async (_url: URL) =>
			Response.json([
				{
					name: 'Puben',
					category: 'amenity',
					type: 'pub',
					lat: 62.71,
					lon: 12.39,
					address: { country_code: 'se', road: 'Bergarvägen', village: 'Bruksvallarna' }
				}
			])
		);
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		await expect(resolveOnePublicReviewMapMarker()).resolves.toMatchObject({
			slug: 'puben',
			latitude: 62.71
		});
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0].searchParams.get('q')).toBe('Puben, Bergarvägen');
	});

	it('does not send a stale title after the address miss or cache a venue for it', async () => {
		vi.useFakeTimers();
		const review = { ...publicReview, location: 'Bergarvägen 31, 846 97 Bruksvallarna' };
		mocks.barRows.mockResolvedValue([review]);
		mocks.isCurrentPublicAddress.mockResolvedValueOnce(true).mockResolvedValue(false);
		const fetchMock = vi.fn(async () => Response.json([]));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		const resolution = resolveOnePublicReviewMapMarker();
		await vi.advanceTimersByTimeAsync(1100);
		await expect(resolution).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesUpdateOne).toHaveBeenCalledTimes(1);
		expect(mocks.onGeocodeResolved).not.toHaveBeenCalled();
	});

	it('stops after losing the address claim and never sends the venue name', async () => {
		mocks.barRows.mockResolvedValue([
			{ ...publicReview, location: 'Bergarvägen 31, 846 97 Bruksvallarna' }
		]);
		mocks.geocodesUpdateOne.mockResolvedValue({ modifiedCount: 0 });
		const fetchMock = vi.fn(async () => Response.json([]));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesInsertOne).toHaveBeenCalledTimes(1);
		expect(mocks.onGeocodeResolved).not.toHaveBeenCalled();
	});

	it.each(['exact', 'street', 'venue', 'town'])(
		'retries malformed %s coordinates in an hour',
		async (step) => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
			const location =
				step === 'street' ? tallinnReview.location : 'Bergarvägen 31, 846 97 Bruksvallarna';
			mocks.barRows.mockResolvedValue([{ ...publicReview, location }]);
			const venue = {
				name: publicReview.title,
				category: 'amenity',
				type: 'bar',
				lat: 62.7,
				lon: 12.39,
				address: { road: 'Bergarvägen', municipality: 'Härjedalens kommun', country_code: 'se' }
			};
			const replies: unknown[][] = [];
			if (step !== 'exact') replies.push([]);
			if (step === 'town') replies.push([venue]);
			replies.push([{ ...venue, lat: 'broken' }]);
			const count = replies.length;
			const fetchMock = vi.fn(async () => Response.json(replies.shift()));
			vi.stubGlobal('fetch', fetchMock);
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const { resolveOnePublicReviewMapMarker } = await loadModule();
			const resolution = resolveOnePublicReviewMapMarker();
			await vi.advanceTimersByTimeAsync(2100);
			await expect(resolution).resolves.toBeNull();
			expect(fetchMock).toHaveBeenCalledTimes(count);
			const saved = mocks.geocodesUpdateOne.mock.calls.at(-1)![1].$set;
			expect(saved.status).toBe('failed');
			expect(saved.retryAt.getTime() - saved.updatedAt.getTime()).toBe(60 * 60 * 1000);
			expect(mocks.onGeocodeResolved).not.toHaveBeenCalled();
		}
	);

	it('rechecks the exact address after waiting for the provider slot', async () => {
		vi.useFakeTimers();
		const fetchMock = vi.fn(async () => Response.json([]));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		await resolveOnePublicReviewMapMarker();
		mocks.barRows.mockResolvedValue([tallinnReview]);
		const resolution = resolveOnePublicReviewMapMarker();
		await vi.advanceTimersByTimeAsync(999);
		mocks.isCurrentPublicAddress.mockResolvedValue(false);
		await vi.advanceTimersByTimeAsync(1);
		await expect(resolution).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesUpdateOne).toHaveBeenCalledTimes(1);
	});

	it('stops before the street request when the public address changes', async () => {
		vi.useFakeTimers();
		mocks.barRows.mockResolvedValue([tallinnReview]);
		mocks.isCurrentPublicAddress.mockResolvedValueOnce(true).mockResolvedValue(false);
		const fetchMock = vi.fn(async () => Response.json([]));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		const resolution = resolveOnePublicReviewMapMarker();
		await vi.advanceTimersByTimeAsync(1000);
		await expect(resolution).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesUpdateOne).not.toHaveBeenCalled();
	});

	it.each(['empty', 'mismatched', 'ambiguous'])(
		'caches a valid %s venue response for 30 days',
		async (kind) => {
			vi.useFakeTimers();
			const location = 'Bergarvägen 31, 846 97 Bruksvallarna';
			mocks.barRows.mockResolvedValue([{ ...publicReview, location }, tallinnReview]);
			const match = {
				name: publicReview.title,
				category: 'amenity',
				type: 'bar',
				lat: 62.7,
				lon: 12.39,
				address: { country_code: 'se', road: 'Bergarvägen', town: 'Bruksvallarna' }
			};
			const venues =
				kind === 'empty'
					? []
					: kind === 'ambiguous'
						? [match, match]
						: [{ ...match, name: 'Puben' }];
			const fetchMock = vi
				.fn()
				.mockResolvedValueOnce(Response.json([]))
				.mockResolvedValueOnce(Response.json(venues));
			vi.stubGlobal('fetch', fetchMock);
			const { resolveOnePublicReviewMapMarker } = await loadModule();
			const resolution = resolveOnePublicReviewMapMarker();
			await vi.advanceTimersByTimeAsync(2100);
			await expect(resolution).resolves.toBeNull();
			expect(fetchMock).toHaveBeenCalledTimes(2);
			const [exact, venue] = mocks.geocodesUpdateOne.mock.calls;
			expect(exact[1].$set).toMatchObject({ status: 'not_found', exactEmpty: true });
			const saved = venue[1].$set;
			expect(saved).toMatchObject({ status: 'not_found', exactEmpty: false });
			expect(saved.retryAt.getTime() - saved.updatedAt.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
			expect(mocks.onGeocodeResolved).not.toHaveBeenCalled();
		}
	);

	it('skips repeated cached misses and reserves the retry for the next eligible review', async () => {
		const location = 'Bergarvägen 31, 846 97 Bruksvallarna';
		const review = { ...publicReview, location };
		mocks.barRows.mockResolvedValue([review, review, tallinnReview]);
		mocks.geocodesFindOne.mockImplementation(async ({ addressKey }) =>
			addressKey === normalizeMapAddress(tallinnReview.location)
				? null
				: {
						status: 'not_found',
						exactEmpty: addressKey === normalizeMapAddress(location),
						strategyVersion: 3,
						retryAt: new Date(Date.now() + 60000)
					}
		);
		const fetchMock = vi.fn(async () => Response.json([tallinnResult]));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		await expect(resolveOnePublicReviewMapMarker()).resolves.toMatchObject({
			slug: tallinnReview.slug
		});
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesFindOne).toHaveBeenCalledTimes(3);
	});

	it('stops after a fresh address miss even without an eligible venue', async () => {
		mocks.barRows.mockResolvedValue([publicReview, tallinnReview]);
		const fetchMock = vi.fn(async () => Response.json([]));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesInsertOne).toHaveBeenCalledTimes(1);
	});

	it('keeps venue timeouts temporary and separate from an empty address', async () => {
		vi.useFakeTimers();
		const location = 'Bergarvägen 31, 846 97 Bruksvallarna';
		mocks.barRows.mockResolvedValue([{ ...publicReview, location }]);
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(Response.json([]))
			.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));
		vi.stubGlobal('fetch', fetchMock);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { resolveOnePublicReviewMapMarker } = await loadModule();
		const resolution = resolveOnePublicReviewMapMarker();
		await vi.advanceTimersByTimeAsync(1100);
		await expect(resolution).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(mocks.geocodesUpdateOne).toHaveBeenLastCalledWith(
			expect.objectContaining({
				addressKey: createVenueGeocodeKey(publicReview.title, location)
			}),
			expect.objectContaining({
				$set: expect.objectContaining({ status: 'failed', exactEmpty: false })
			})
		);
	});

	it('accepts actual zero and decimal coordinates', () => {
		expect(coordinatesFromNominatimResult({ lat: '0', lon: 0 })).toEqual({
			latitude: 0,
			longitude: 0
		});
		expect(coordinatesFromNominatimResult({ lat: ' 57.70 ', lon: '-11.95' })).toEqual({
			latitude: 57.7,
			longitude: -11.95
		});
	});

	it('publishes a verified point without writing an address geocode or doing an external lookup', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const { preparePublishedReviewMapMarker, resolveOnePublicReviewMapMarker } = await loadModule();
		const position = {
			addressKey: normalizeMapAddress(publicReview.location),
			latitude: 59.3293,
			longitude: 18.0686
		};
		await preparePublishedReviewMapMarker({
			_id: new ObjectId(),
			title: publicReview.title,
			location: publicReview.location,
			mapPosition: position
		});
		mocks.barRows.mockResolvedValue([{ ...publicReview, mapPosition: position }]);
		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		expect(mocks.geocodesUpdateOne).not.toHaveBeenCalled();
		expect(mocks.geocodesInsertOne).not.toHaveBeenCalled();
		expect(mocks.geocodesFindOne).not.toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('queues the published address behind current work and ignores addresses that are no longer public', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
		const validResponse = () => Response.json([{ lat: '59.3293', lon: '18.0686' }]);
		const first = Promise.withResolvers<Response>();
		const fetchMock = vi
			.fn()
			.mockReturnValueOnce(first.promise)
			.mockImplementation(async () => validResponse());
		vi.stubGlobal('fetch', fetchMock);
		const { preparePublishedReviewMapMarker, resolveOnePublicReviewMapMarker } = await loadModule();
		const deleted = {
			_id: new ObjectId(),
			title: publicReview.title,
			location: 'Borttagen adress 1, Göteborg'
		};
		const published = {
			_id: new ObjectId(),
			title: publicReview.title,
			location: 'Ny adress 2, Göteborg'
		};
		mocks.isCurrentPublicAddress.mockImplementation(async ({ _id }) => !deleted._id.equals(_id));

		const recovery = resolveOnePublicReviewMapMarker();
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		await preparePublishedReviewMapMarker(deleted);
		await preparePublishedReviewMapMarker(published);
		expect(fetchMock).toHaveBeenCalledTimes(1);

		first.resolve(validResponse());
		await recovery;
		await vi.advanceTimersByTimeAsync(1_000);
		await vi.waitFor(() => expect(mocks.onGeocodeResolved).toHaveBeenCalledTimes(2));
		expect(fetchMock.mock.calls.map(([url]) => url.searchParams.get('q'))).toEqual([
			publicReview.location,
			published.location
		]);
		expect(mocks.isCurrentPublicAddress).toHaveBeenCalledWith(deleted);
		expect(mocks.isCurrentPublicAddress).toHaveBeenCalledWith(published);
	});

	it('persists a valid Nominatim result and invalidates the public map cache', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(
				new Response(JSON.stringify([{ lat: '59.3293', lon: '18.0686' }]), { status: 200 })
			);
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await expect(resolveOnePublicReviewMapMarker()).resolves.toEqual({
			...publicReview,
			latitude: 59.3293,
			longitude: 18.0686
		});
		expect(mocks.onGeocodeResolved).toHaveBeenCalledTimes(1);
		expect(mocks.onGeocodeResolved).toHaveBeenCalledAfter(mocks.geocodesUpdateOne);
		expect(mocks.geocodesInsertOne).toHaveBeenCalledWith(
			expect.objectContaining({
				addressKey: 'exempelgatan 1, stockholm',
				status: 'pending',
				strategyVersion: 3
			})
		);
		expect(mocks.geocodesUpdateOne).toHaveBeenCalledWith(
			{ addressKey: 'exempelgatan 1, stockholm', status: 'pending', retryAt: expect.any(Date) },
			expect.objectContaining({
				$set: expect.objectContaining({
					status: 'resolved',
					strategyVersion: 3,
					latitude: 59.3293,
					longitude: 18.0686
				})
			})
		);

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const request = fetchMock.mock.calls[0][0] as URL;
		expect(request.origin).toBe('https://nominatim.openstreetmap.org');
		expect(request.searchParams.get('q')).toBe(publicReview.location);
		expect(request.searchParams.get('limit')).toBe('1');
		expect(request.searchParams.get('addressdetails')).toBe('0');
	});

	it('does not call Nominatim again while an unresolved address is cached', async () => {
		mocks.geocodesFindOne.mockResolvedValueOnce({
			addressKey: 'exempelgatan 1, stockholm',
			status: 'not_found',
			strategyVersion: 3,
			retryAt: new Date(Date.now() + 60_000)
		});
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(mocks.onGeocodeResolved).not.toHaveBeenCalled();
	});

	it('keeps the saved marker when statistics cache invalidation throws', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(new Response(JSON.stringify([{ lat: '59.3293', lon: '18.0686' }])))
		);
		mocks.onGeocodeResolved.mockImplementation(() => {
			throw new Error('Statistics cache unavailable');
		});
		const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await expect(resolveOnePublicReviewMapMarker()).resolves.toEqual({
			...publicReview,
			latitude: 59.3293,
			longitude: 18.0686
		});
		expect(mocks.geocodesUpdateOne).toHaveBeenCalledExactlyOnceWith(
			{ addressKey: 'exempelgatan 1, stockholm', status: 'pending', retryAt: expect.any(Date) },
			expect.objectContaining({ $set: expect.objectContaining({ status: 'resolved' }) })
		);
		expect(logError).toHaveBeenCalledWith('Regional statistics cache invalidation failed.');
	});

	it('retries a cached negative result from an older geocoding strategy', async () => {
		mocks.geocodesFindOne.mockResolvedValueOnce({
			addressKey: 'exempelgatan 1, stockholm',
			status: 'not_found',
			retryAt: new Date(Date.now() + 60_000)
		});
		const fetchMock = vi
			.fn()
			.mockResolvedValue(
				new Response(JSON.stringify([{ lat: '59.3293', lon: '18.0686' }]), { status: 200 })
			);
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await expect(resolveOnePublicReviewMapMarker()).resolves.toMatchObject({
			slug: publicReview.slug,
			latitude: 59.3293,
			longitude: 18.0686
		});
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesUpdateOne.mock.calls[0][0]).toEqual(
			expect.objectContaining({
				addressKey: 'exempelgatan 1, stockholm',
				status: { $ne: 'resolved' }
			})
		);
		expect(mocks.geocodesUpdateOne.mock.calls[0][1]).toEqual(
			expect.objectContaining({
				$set: expect.objectContaining({ status: 'pending', strategyVersion: 3 })
			})
		);
	});

	it('resolves a validated fallback after removing a standalone street type', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
		mocks.barRows.mockResolvedValueOnce([tallinnReview]);
		const requestTimes: number[] = [];
		const responses = [
			new Response(JSON.stringify([]), { status: 200 }),
			new Response(JSON.stringify([tallinnResult]), { status: 200 })
		];
		const fetchMock = vi.fn((_input: RequestInfo | URL) => {
			requestTimes.push(Date.now());
			return Promise.resolve(responses.shift()!);
		});
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		const resolution = resolveOnePublicReviewMapMarker();
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		await vi.runOnlyPendingTimersAsync();
		await expect(resolution).resolves.toEqual({
			...tallinnReview,
			latitude: 59.4366859,
			longitude: 24.7444712
		});

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(requestTimes[1] - requestTimes[0]).toBeGreaterThanOrEqual(1_000);
		const fallbackRequest = fetchMock.mock.calls[1][0] as URL;
		expect(fallbackRequest.searchParams.get('q')).toBe('Kullassepa 4, 10146 Tallinn, Estland');
		expect(fallbackRequest.searchParams.get('limit')).toBe('5');
		expect(fallbackRequest.searchParams.get('addressdetails')).toBe('1');
		expect(fallbackRequest.searchParams.get('layer')).toBe('address');
	});

	it('rejects fallback results that do not match every required address component', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
		mocks.barRows.mockResolvedValueOnce([tallinnReview]);
		const mismatchedResults = [
			{ ...tallinnResult, address: { ...tallinnResult.address, road: 'Niguliste' } },
			{ ...tallinnResult, address: { ...tallinnResult.address, house_number: '5' } },
			{ ...tallinnResult, address: { ...tallinnResult.address, city: 'Tartu' } },
			{ ...tallinnResult, address: { ...tallinnResult.address, postcode: '99999' } }
		];
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
			.mockResolvedValueOnce(new Response(JSON.stringify(mismatchedResults), { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		const resolution = resolveOnePublicReviewMapMarker();
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		await vi.advanceTimersByTimeAsync(1_000);
		await expect(resolution).resolves.toBeNull();
		expect(mocks.geocodesUpdateOne).toHaveBeenLastCalledWith(
			{
				addressKey: 'kullassepa tn 4, 10146 tallinn, estland',
				status: 'pending',
				retryAt: expect.any(Date)
			},
			expect.objectContaining({
				$set: expect.objectContaining({ status: 'not_found', strategyVersion: 3 })
			})
		);
	});

	it('does not relax addresses without a supported standalone street type', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesUpdateOne).toHaveBeenLastCalledWith(
			{ addressKey: 'exempelgatan 1, stockholm', status: 'pending', retryAt: expect.any(Date) },
			expect.objectContaining({
				$set: expect.objectContaining({ status: 'not_found', strategyVersion: 3 })
			})
		);
	});

	it('stores Nominatim transport errors as temporary failures without a fallback request', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
		vi.stubGlobal('fetch', fetchMock);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(mocks.geocodesUpdateOne).toHaveBeenLastCalledWith(
			{ addressKey: 'exempelgatan 1, stockholm', status: 'pending', retryAt: expect.any(Date) },
			expect.objectContaining({
				$set: expect.objectContaining({ status: 'failed', strategyVersion: 3 })
			})
		);
	});

	it('rejects a Nominatim redirect without geocoding through the destination or fallback', async () => {
		mocks.barRows.mockResolvedValueOnce([tallinnReview]);
		const fetchMock = vi.fn<Fetch>().mockRejectedValue(new TypeError('Redirect refused'));
		vi.stubGlobal('fetch', fetchMock);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][1]?.redirect).toBe('error');
		expect(mocks.geocodesUpdateOne).toHaveBeenLastCalledWith(
			expect.objectContaining({ addressKey: normalizeMapAddress(tallinnReview.location) }),
			expect.objectContaining({ $set: expect.objectContaining({ status: 'failed' }) })
		);
	});

	it('does not start a second geocoding request while one is in flight', async () => {
		let resolveFetch: (value: Response) => void;
		const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (resolveFetch = resolve)));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		const firstResolution = resolveOnePublicReviewMapMarker();
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		await expect(resolveOnePublicReviewMapMarker()).resolves.toBeNull();
		resolveFetch!(
			new Response(JSON.stringify([{ lat: '59.3293', lon: '18.0686' }]), { status: 200 })
		);
		await expect(firstResolution).resolves.toMatchObject({ slug: publicReview.slug });
	});

	it('waits a second between Nominatim requests', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
		mocks.barRows
			.mockResolvedValueOnce([publicReview])
			.mockResolvedValueOnce([{ ...publicReview, slug: 'andra-baren', location: 'Andra gatan 2' }]);
		const fetchMock = vi.fn(async () => Response.json([{ lat: '59.3293', lon: '18.0686' }]));
		vi.stubGlobal('fetch', fetchMock);
		const { resolveOnePublicReviewMapMarker } = await loadModule();

		await resolveOnePublicReviewMapMarker();
		const secondResolution = resolveOnePublicReviewMapMarker();
		await vi.advanceTimersByTimeAsync(999);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		await secondResolution;
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
