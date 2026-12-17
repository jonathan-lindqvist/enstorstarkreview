import { ObjectId } from 'mongodb';
import { beforeEach, expect, it, vi } from 'vitest';
import { PUBLIC_REVIEW_FILTER } from '#lib/server/review-publication.js';
import { actions, load } from './+page.server';
import { GET as candidates } from './recensioner/+server';
import { GET as apiList } from '../api/v1/bar-awards/+server';
import { PUT as apiAssign } from '../api/v1/bar-awards/[category]/+server';

const mocks = vi.hoisted(() => ({
	awards: vi.fn(),
	list: vi.fn(),
	audit: vi.fn(),
	update: vi.fn()
}));
vi.mock('#lib/server/bar-awards.js', () => ({
	loadBarAwards: mocks.awards,
	updateBarAward: mocks.update
}));
vi.mock('#lib/db/bars.js', () => ({ bars: { find: mocks.list } }));
vi.mock('#lib/server/audit.js', () => ({ logAuditEvent: mocks.audit }));

const origin = 'https://enstorstark.test';
const reviewId = new ObjectId().toHexString();
const event = (path = '/utmarkelser', authenticated = true, request?: Request) => ({
	url: new URL(path, origin),
	request: request ?? new Request(new URL(path, origin)),
	locals: { user: authenticated ? { username: 'test' } : null },
	getClientAddress: () => 'test-ip',
	params: { category: 'bast-pris' },
	setHeaders: vi.fn()
});

beforeEach(() => {
	vi.resetAllMocks();
	mocks.awards.mockResolvedValue([]);
	mocks.list.mockReturnValue({ toArray: async () => [] });
	mocks.update.mockResolvedValue({ status: 204 });
});

it('provides public award data without opening the picker for an anonymous query', async () => {
	expect(await load(event('/utmarkelser?redigera=bast-pris', false) as never)).toEqual({
		categories: [],
		picker: null
	});
	expect(mocks.list).not.toHaveBeenCalled();
	expect((await apiList(event('/api/v1/bar-awards', false) as never)).status).toBe(200);
});

it('projects only the documented API fields from the award view', async () => {
	mocks.awards.mockResolvedValue([
		{
			key: 'bast-pris',
			label: 'Bäst pris',
			version: 1,
			description: 'En stor stark som är ovanligt billig.',
			winner: {
				id: reviewId,
				title: 'Bar',
				slug: 'bar',
				photo: { image: `${reviewId}.webp` }
			}
		},
		{ key: 'bast-vibe', label: 'Bäst vibe', version: 0, winner: null }
	]);
	const response = await apiList(event('/api/v1/bar-awards', false) as never);
	expect(await response.json()).toStrictEqual({
		categories: [
			{
				key: 'bast-pris',
				label: 'Bäst pris',
				version: 1,
				winner: { id: reviewId, title: 'Bar', slug: 'bar' }
			},
			{ key: 'bast-vibe', label: 'Bäst vibe', version: 0, winner: null }
		]
	});
});

it('server renders a signed-in picker and uses a bounded public projection', async () => {
	const ids = Array.from({ length: 25 }, () => new ObjectId());
	const createdAt = new Date('2026-12-01T10:00:00Z');
	const anchor = new ObjectId();
	const photo = { image: `${ids[0].toHexString()}.webp`, imageFocusX: 24, imageFocusY: 72 };
	mocks.list.mockReturnValue({
		toArray: async () =>
			ids.map((_id, index) => ({
				_id,
				createdAt,
				title: 'Bar',
				location: 'Gatan',
				author: 'private',
				...photo,
				...(index === 1 ? { image: 'https://other.example/bar.webp' } : {})
			}))
	});
	const cursor = `${createdAt.getTime()}.${anchor.toHexString()}`;
	const result = await load(
		event(`/utmarkelser?redigera=bast-pris&search=.%2A&cursor=${cursor}`) as never
	);
	expect(result?.picker?.reviews).toHaveLength(24);
	expect(result?.picker?.reviews[0]).toEqual({
		id: ids[0].toHexString(),
		title: 'Bar',
		location: 'Gatan',
		photo
	});
	expect(result?.picker?.reviews[1]?.photo).toBeUndefined();
	expect(result?.picker?.cursor).toBe(cursor);
	expect(result?.picker?.nextCursor).toBe(`${createdAt.getTime()}.${ids[23].toHexString()}`);
	const pattern = { $regex: '\\.\\*', $options: 'i' };
	expect(mocks.list).toHaveBeenCalledWith(
		{
			$and: [
				{
					$and: [
						{ $or: [{ title: pattern }, { location: pattern }] },
						{
							$or: [
								{ createdAt: { $lt: createdAt } },
								{ createdAt, _id: { $lt: anchor } },
								{ $or: [{ createdAt: { $exists: false } }, { createdAt: { $type: 'null' } }] }
							]
						}
					]
				},
				PUBLIC_REVIEW_FILTER
			]
		},
		expect.objectContaining({
			projection: {
				_id: 1,
				title: 1,
				location: 1,
				createdAt: 1,
				image: 1,
				imageDimensions: 1,
				imageFocusX: 1,
				imageFocusY: 1
			},
			sort: { createdAt: -1, _id: -1 },
			limit: 25
		})
	);
});

it('checks candidate authorization and query bounds before querying', async () => {
	expect(
		(await candidates(event('/utmarkelser/recensioner?cursor=invalid', false) as never)).status
	).toBe(401);
	for (const search of [
		'cursor=invalid',
		`cursor=8640000000000001.${reviewId}`,
		`cursor=0.${reviewId}&cursor=0.${reviewId}`
	]) {
		await expect(
			candidates(event(`/utmarkelser/recensioner?${search}`) as never)
		).rejects.toMatchObject({ status: 400 });
	}
	expect(mocks.list).not.toHaveBeenCalled();
	const response = await candidates(event('/utmarkelser/recensioner') as never);
	expect(await response.json()).toEqual({ reviews: [], nextCursor: null });
	expect(response.headers.get('cache-control')).toBe('private, no-store');
});

it('fails with generic feedback when public or picker reads are unavailable', async () => {
	mocks.list.mockImplementation(() => {
		throw new Error('test failure');
	});
	expect((await candidates(event('/utmarkelser/recensioner') as never)).status).toBe(503);
	mocks.awards.mockRejectedValue(new Error('test failure'));
	await expect(load(event() as never)).rejects.toMatchObject({ status: 503 });
});

const form = (body: string, headers: Record<string, string> = {}) =>
	new Request(`${origin}/utmarkelser?/winner`, {
		method: 'POST',
		headers: { origin, 'content-type': 'application/x-www-form-urlencoded', ...headers },
		body
	});

it('rejects unauthorized and invalid form input before the shared award write', async () => {
	for (const [status, authenticated, request] of [
		[401, false, form('')],
		[403, true, form('', { origin: 'https://other.example' })],
		[415, true, form('', { 'content-type': 'text/plain' })],
		[413, true, form('x'.repeat(1025))],
		[400, true, form('category=bast-pris&version=0&version=1')]
	] as const) {
		await expect(
			actions.winner(event('/utmarkelser?/winner', authenticated, request) as never)
		).resolves.toMatchObject({ status });
	}
	expect(mocks.update).not.toHaveBeenCalled();
});

it('passes a versioned clear to the shared workflow and redirects to the award', async () => {
	const request = form('category=bast-pris&version=1&reviewId=');
	await expect(
		actions.winner(event('/utmarkelser?/winner', true, request) as never)
	).rejects.toMatchObject({
		status: 303,
		location: '/utmarkelser#bast-pris'
	});
	expect(mocks.update).toHaveBeenCalledWith(
		'bast-pris',
		{ version: 1, reviewId: null },
		{
			username: 'test',
			ip: 'test-ip'
		}
	);
});

it('maps API authentication and schema failures before the shared write', async () => {
	const path = '/api/v1/bar-awards/bast-pris';
	const request = new Request(`${origin}${path}`, {
		method: 'PUT',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ reviewId, version: 0, privateField: true })
	});
	expect((await apiAssign(event(path, false, request) as never)).status).toBe(401);
	const response = await apiAssign(event(path, true, request) as never);
	expect(response.status).toBe(422);
	expect(await response.json()).toMatchObject({ code: 'validation_failed' });
	expect(mocks.update).not.toHaveBeenCalled();
});
