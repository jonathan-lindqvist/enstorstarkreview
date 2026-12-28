import { randomBytes } from 'node:crypto';
import { expect, type APIResponse } from '@playwright/test';
import { readFile, unlink } from 'node:fs/promises';
import {
	installGeolocationMock,
	readGeolocationWatchCount,
	emitGeolocationPosition
} from './fixtures/browser';
import { openApiDocument } from './fixtures/openapi';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { ObjectId } from 'mongodb';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import sharp from 'sharp';
import {
	storedTokenKey,
	apiPrivateImage,
	apiPrivateSlug,
	apiSlug,
	bars,
	fixtureImagePath,
	isolatedQuota,
	legacyAddress,
	legacyImage,
	legacySlug,
	loginRateLimits,
	mapGeocodes,
	publisherPassword,
	publisherUsername,
	reviewImageDirectory,
	reviewRequestRateLimits,
	runId,
	sessions,
	test
} from './fixtures/reviews';

const json = { 'content-type': 'application/json' };
const validator = new Ajv2020({ strict: false });
addFormats(validator);
validator.addSchema(openApiDocument, 'contract');

const expectSchema = (name: string, value: unknown) => {
	const validate = validator.getSchema(`contract#/components/schemas/${name}`);
	if (!validate) throw new Error(`Unknown schema: ${name}`);
	expect(validate(value), JSON.stringify(validate.errors)).toBe(true);
};

const expectProblem = async (response: APIResponse, status: number, code: string) => {
	expect(response.status()).toBe(status);
	expect(response.headers()['content-type']).toContain('application/problem+json');
	expect(response.headers()['cache-control']).toBe('no-store');
	const body = await response.json();
	expectSchema('Problem', body);
	expect(body).toMatchObject({ status, code });
	return body;
};

let token: string;
let auth: { authorization: string };
test.beforeAll(async ({ request }) => {
	await isolatedQuota(loginRateLimits, async () => {
		const response = await request.post('/api/v1/sessions', {
			headers: json,
			data: { username: publisherUsername, password: publisherPassword }
		});
		expect(response.status()).toBe(201);
		const body = await response.json();
		expectSchema('SessionCreated', body);
		token = body.token;
		auth = { authorization: `Bearer ${token}` };
	});
});
test.afterAll(async () => {
	if (token) await sessions.deleteOne({ _id: storedTokenKey(token) });
});

const editableInput = (slug: string) => ({
	title: `API-recension ${runId}`,
	description: 'Ändrad via API:t.',
	location: `API-gatan ${runId}`,
	slug,
	ratings: {
		atmosphere: 4,
		service: 4,
		selection: 3,
		quality: 5,
		price: 3,
		cleanliness: 4,
		soundLevel: 2,
		barhopPotential: 5
	},
	beer: { brand: 'Falcon Export', priceKr: 59, isHappyHourPrice: true },
	authors: [publisherUsername],
	imageFocus: { x: 30, y: 60 }
});

const withEditableReview = async (run: (slug: string) => Promise<void>, initialSlug?: string) => {
	const original = await bars.findOne({ slug: apiPrivateSlug });
	if (!original) throw new Error('Missing API fixture');
	const id = new ObjectId();
	const slug = initialSlug ?? `api-edit-${id}`;
	await bars.insertOne({ ...original, _id: id, slug });
	try {
		await run(slug);
	} finally {
		const saved = await bars.findOne({ _id: id });
		await bars.deleteOne({ _id: id });
		if (saved?.image && saved.image !== apiPrivateImage) {
			await unlink(join(reviewImageDirectory, saved.image));
		}
	}
};

test('native client API: sign in, create, edit, publish, read', async ({ request }) => {
	const metadata = await (await request.get('/api/v1/review-metadata')).json();
	expect(metadata.limits.imageMaxPixels).toBe(55_000_000);
	expect(metadata.barAttributes).toContainEqual({ key: 'quiz', label: 'Quiz' });

	// A production build without an Origin header, as a native client sends it.
	const signIn = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			headers: json,
			data: { username: publisherUsername, password: publisherPassword }
		})
	);
	expect(signIn.status()).toBe(201);
	const auth = { authorization: `Bearer ${(await signIn.json()).token}` };

	const input = {
		title: `API-recension ${runId}`,
		description: 'Skapad via API:t.',
		location: process.env.PLAYWRIGHT_TEST_BASE_URL
			? `API-gatan ${runId}`
			: `Markörvägen 3, ${runId}`,
		slug: apiSlug,
		ratings: {
			atmosphere: 4,
			service: 4,
			selection: 3,
			quality: 5,
			price: 3,
			cleanliness: 4,
			soundLevel: 2,
			barhopPotential: 5
		},
		beer: { brand: 'Falcon Export', priceKr: 59, isHappyHourPrice: true },
		authors: [publisherUsername],
		imageFocus: { x: 30, y: 60 }
	};

	const created = await request.post('/api/v1/reviews', {
		headers: { ...json, ...auth },
		data: {
			...input,
			attributes: ['quiz', 'darts'],
			image: {
				contentType: 'image/png',
				data: (await readFile(fixtureImagePath)).toString('base64')
			}
		}
	});
	expect(created.status()).toBe(201);
	expect(await created.json()).toMatchObject({
		slug: apiSlug,
		publicationStatus: 'draft',
		attributes: ['quiz', 'darts']
	});
	expect((await request.get(`/api/v1/reviews/${apiSlug}`)).status()).toBe(404);

	const updated = await request.put(`/api/v1/reviews/${apiSlug}`, {
		headers: { ...json, ...auth, 'if-match': created.headers()['etag'] },
		data: { ...input, description: 'Ändrad via API:t.' }
	});
	expect(updated.status()).toBe(200);

	const published = await request.post(`/api/v1/reviews/${apiSlug}/publication`, {
		headers: auth
	});
	expect(published.status()).toBe(200);

	const review = await request.get(`/api/v1/reviews/${apiSlug}`);
	const body = await review.json();
	// The edit omitted `attributes`, so the review keeps them.
	expect(body).toMatchObject({
		description: 'Ändrad via API:t.',
		publicationStatus: 'published',
		attributes: ['quiz', 'darts']
	});
	expect((await request.get(body.image.url)).status()).toBe(200);
	if (!process.env.PLAYWRIGHT_TEST_BASE_URL) {
		const addressKey = input.location.toLowerCase();
		try {
			await expect
				.poll(async () => (await (await request.get('/api/v1/map')).json()).markers)
				.toContainEqual(
					expect.objectContaining({ slug: apiSlug, latitude: 57.701, longitude: 11.957 })
				);
		} finally {
			await mapGeocodes.deleteOne({ addressKey });
		}
	}
});

test('place suggestions require bearer authentication and publish the chosen address once', async ({
	request
}) => {
	test.skip(Boolean(process.env.PLAYWRIGHT_TEST_BASE_URL), 'Requires the local venue mock.');
	const path = '/api/v1/place-suggestions';
	await expectProblem(
		await request.post(path, { headers: json, data: { query: 'Sökbaren' } }),
		401,
		'unauthorized'
	);
	await expectProblem(
		await request.post(path, { headers: { ...json, ...auth }, data: { query: '   ' } }),
		422,
		'validation_failed'
	);
	await expectProblem(
		await request.post(path, { headers: { ...json, ...auth }, data: { query: 'x'.repeat(2_048) } }),
		413,
		'payload_too_large'
	);
	await isolatedQuota(reviewRequestRateLimits, async () => {
		const search = await request.post(path, {
			headers: { ...json, ...auth },
			data: { query: 'Sökbaren' }
		});
		expect(search.status()).toBe(200);
		const result = await search.json();
		expectSchema('PlaceSuggestions', result);
		const [suggestion] = result.suggestions;
		expect(suggestion).toMatchObject({
			name: 'Sökbaren',
			address: 'Söktorget 28, 413 30 Göteborg',
			placeSelectionId: expect.any(String),
			position: { latitude: 57.699, longitude: 11.953 }
		});
		const params = new URLSearchParams({
			address: suggestion.address,
			placeSelectionId: suggestion.placeSelectionId
		});
		const comparison = await request.get(`/api/v1/nearby-reviews?${params}`, { headers: auth });
		expect(comparison.status()).toBe(200);
		const nearby = await comparison.json();
		expectSchema('NearbyReviews', nearby);
		expect(nearby.addressKnown).toBe(true);
		const published = await bars.findOne({ slug: legacySlug });
		const recent = new Date(Date.now() + 60_000);
		await reviewRequestRateLimits.updateOne(
			{ scope: 'place_search_global' },
			{ $set: { attempts: [recent, recent] } }
		);
		const publishedMatches = await request.post(path, {
			headers: { ...json, ...auth },
			data: { query: published!.title }
		});
		expect(publishedMatches.status()).toBe(200);
		expect((await publishedMatches.json()).suggestions).toContainEqual({
			name: published!.title,
			address: published!.location
		});
		await expectProblem(
			await request.post(path, {
				headers: { ...json, ...auth },
				data: { query: 'Okänt sökord utan träff' }
			}),
			429,
			'rate_limited'
		);
		const addressKey = suggestion.address.toLowerCase();
		await withEditableReview(async (slug) => {
			try {
				const draft = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
				const edited = await request.put(`/api/v1/reviews/${slug}`, {
					headers: { ...json, ...auth, 'if-match': draft.headers()['etag'] },
					data: {
						...editableInput(slug),
						title: suggestion.name,
						location: suggestion.address,
						placeSelectionId: suggestion.placeSelectionId
					}
				});
				expect(edited.status()).toBe(200);
				expect(await edited.json()).not.toHaveProperty('mapPosition');
				expect(await mapGeocodes.findOne({ addressKey })).toBeNull();
				const mapBefore = await (await request.get('/api/v1/map')).json();
				expect(mapBefore.markers).not.toContainEqual(expect.objectContaining({ slug }));

				const publish = () =>
					request.post(`/api/v1/reviews/${slug}/publication`, { headers: auth });
				const responses = await Promise.all([publish(), publish()]);
				expect(responses.map((response) => response.status()).sort()).toEqual([200, 409]);
				expect(await mapGeocodes.findOne({ addressKey })).toBeNull();
				const mapAfter = await (await request.get('/api/v1/map')).json();
				expect(mapAfter.markers.filter((marker: { slug: string }) => marker.slug === slug)).toEqual(
					[
						expect.objectContaining({
							slug,
							location: suggestion.address,
							latitude: 57.699,
							longitude: 11.953
						})
					]
				);
			} finally {
				await mapGeocodes.deleteOne({ addressKey });
			}
		});
	});
});

test('resolves a Swedish venue at publication and on web and API retries', async ({
	request,
	page,
	baseURL
}) => {
	test.skip(Boolean(process.env.PLAYWRIGHT_TEST_BASE_URL), 'Requires the local geocoder mock.');
	test.slow();
	await withEditableReview(async (slug) => {
		const location = `Bergarvägen ${process.pid}, 846 97 Bruksvallarna`;
		const addressKey = location.toLowerCase();
		const position = { latitude: 62.7009573, longitude: 12.3879204 };
		const title = 'Grytan kök och bar';
		const path = `/api/v1/reviews/${slug}`;
		try {
			await bars.updateOne({ slug }, { $set: { title, location, rating: 0 } });
			expect((await request.post(path + '/publication', { headers: auth })).status()).toBe(200);
			const marker = expect.objectContaining({ slug, title, location, ...position });
			await expect
				.poll(async () => (await (await request.get('/api/v1/map')).json()).markers, {
					timeout: 15000
				})
				.toContainEqual(marker);
			expect(await mapGeocodes.findOne({ addressKey })).toMatchObject({
				status: 'not_found',
				exactEmpty: true,
				strategyVersion: 3
			});
			const venue = await mapGeocodes.findOne({ address: location, status: 'resolved' });
			expect(venue).toMatchObject(position);
			expect(venue!.addressKey).not.toBe(addressKey);
			const review = await bars.findOne({ slug });
			expect(review).not.toHaveProperty('mapPosition');
			const home = await (await request.get('/recensioner/data?view=index')).json();
			expect(home.index).toContainEqual(
				expect.objectContaining({ id: review!._id.toString(), coordinates: position })
			);
			const stats = await (await request.get('/api/v1/statistics?region=sverige')).json();
			expect(stats.priceComparison).toContainEqual(expect.objectContaining({ slug }));
			await installGeolocationMock(page);
			await page.goto('/' + slug);
			await expect.poll(() => readGeolocationWatchCount(page)).toBe(1);
			await emitGeolocationPosition(page, position.latitude, position.longitude, 1);
			await expect(page.getByText('0,0 km', { exact: true })).toBeVisible();

			// Reproduce a still-cached version 2 miss, then a different uncached venue attempt.
			await mapGeocodes.deleteOne({ _id: venue!._id });
			await mapGeocodes.updateOne(
				{ addressKey },
				{ $set: { strategyVersion: 2 }, $unset: { exactEmpty: '' } }
			);
			const resolved = await request.post('/api/v1/map/geocoding', { headers: auth });
			expect(resolved.status()).toBe(200);
			const map = await resolved.json();
			expectSchema('ReviewMap', map);
			expect(map.markers).toContainEqual(marker);
			await mapGeocodes.deleteOne({ addressKey: venue!.addressKey });
			const headers = { origin: new URL(baseURL!).origin, cookie: `auth_session=${token}` };
			const web = await request.post('/karta/next-marker', { headers });
			expect(web.status()).toBe(200);
			expect((await web.json()).map.markers).toContainEqual(marker);
			expect(await mapGeocodes.findOne({ addressKey: venue!.addressKey })).toMatchObject(position);
		} finally {
			await mapGeocodes.deleteMany({ address: location });
		}
	});
});

test('a failed publication lookup leaves the review public and the address eligible for retry', async ({
	request
}) => {
	test.skip(Boolean(process.env.PLAYWRIGHT_TEST_BASE_URL), 'Requires the local geocoder mock.');
	await withEditableReview(async (slug) => {
		const location = `Markörvägen 4, ${slug}`;
		const addressKey = location.toLowerCase();
		try {
			const draft = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
			const edited = await request.put(`/api/v1/reviews/${slug}`, {
				headers: { ...json, ...auth, 'if-match': draft.headers()['etag'] },
				data: { ...editableInput(slug), location }
			});
			expect(edited.status()).toBe(200);
			expect(
				(await request.post(`/api/v1/reviews/${slug}/publication`, { headers: auth })).status()
			).toBe(200);
			expect((await request.get(`/api/v1/reviews/${slug}`)).status()).toBe(200);
			await expect
				.poll(() => mapGeocodes.findOne({ addressKey }))
				.toMatchObject({ status: 'failed', retryAt: expect.any(Date) });
		} finally {
			await mapGeocodes.deleteOne({ addressKey });
		}
	});
});

test('public API response bodies conform to the contract', async ({ request }) => {
	for (const [path, schema] of [
		['/review-metadata', 'ReviewMetadata'],
		['/reviews', 'ReviewList'],
		['/reviews?sort=updated', 'ReviewList'],
		[`/reviews/${legacySlug}`, 'Review'],
		[`/reviews/${legacySlug}/history`, 'ReviewHistory'],
		['/map', 'ReviewMap'],
		['/statistics', 'ReviewStatistics']
	]) {
		const response = await request.get(`/api/v1${path}`);
		expect(response.status()).toBe(200);
		expectSchema(schema, await response.json());
	}
});

test('requires bearer authentication before parsing protected writes', async ({ request }) => {
	const original = await bars.findOne({ slug: apiPrivateSlug });
	const credentials: Record<string, string>[] = [
		{},
		{ authorization: 'Bearer invalid' },
		{ cookie: `auth_session=${token}` }
	];
	for (const headers of credentials) {
		const options = { headers: { ...json, ...headers }, data: Buffer.from('{') };
		await expectProblem(await request.post('/api/v1/reviews', options), 401, 'unauthorized');
		await expectProblem(
			await request.put(`/api/v1/reviews/${apiPrivateSlug}`, options),
			401,
			'unauthorized'
		);
		await expectProblem(
			await request.post(`/api/v1/reviews/${apiPrivateSlug}/publication`, options),
			401,
			'unauthorized'
		);
		await expectProblem(
			await request.delete(`/api/v1/reviews/${apiPrivateSlug}`, {
				headers: { ...headers, 'if-match': '"any"' }
			}),
			401,
			'unauthorized'
		);
		await expectProblem(await request.post('/api/v1/map/geocoding', options), 401, 'unauthorized');
		await expectProblem(await request.get('/api/v1/users', { headers }), 401, 'unauthorized');
	}
	expect(await bars.findOne({ slug: apiPrivateSlug })).toEqual(original);
});

test('keeps draft details, history, images, and cache validators private', async ({ request }) => {
	const detail = await request.get(`/api/v1/reviews/${apiPrivateSlug}`, { headers: auth });
	expect(detail.status()).toBe(200);
	expectSchema('Review', await detail.json());
	expect(detail.headers()['cache-control']).toBe('private, no-store');
	expect(detail.headers()['vary']).toBe('Authorization');
	for (const path of [
		`/reviews/${apiPrivateSlug}`,
		`/reviews/${apiPrivateSlug}/history`,
		`/images/${apiPrivateImage}`
	]) {
		await expectProblem(
			await request.get(`/api/v1${path}`, {
				headers: { 'if-none-match': detail.headers()['etag'], cookie: `auth_session=${token}` }
			}),
			404,
			'not_found'
		);
	}
	const image = await request.get(`/api/v1/images/${apiPrivateImage}`, { headers: auth });
	expect(image.status()).toBe(200);
	expect(image.headers()['cache-control']).toBe('private, no-store');
	const anonymous = await (await request.get('/api/v1/reviews')).json();
	const authenticated = await (await request.get('/api/v1/reviews', { headers: auth })).json();
	expect(anonymous.reviews.map((review: { slug: string }) => review.slug)).not.toContain(
		apiPrivateSlug
	);
	expect(authenticated.reviews.map((review: { slug: string }) => review.slug)).toContain(
		apiPrivateSlug
	);
});

test('rejects expired and revoked sessions and exposes only usernames', async ({ request }) => {
	const current = await sessions.findOne({ _id: storedTokenKey(token) });
	if (!current) throw new Error('Missing API session');
	expect(await sessions.countDocuments({ _id: token })).toBe(0);
	const replay = await request.get('/api/v1/sessions/current', {
		headers: { authorization: 'Bearer ' + current._id }
	});
	expect(replay.status()).toBe(401);
	const expired = 's1_' + randomBytes(32).toString('base64url');
	const revoked = 's1_' + randomBytes(32).toString('base64url');
	const expiredKey = storedTokenKey(expired);
	const revokedKey = storedTokenKey(revoked);
	await sessions.insertMany([
		{ ...current, _id: expiredKey, expires_at: new Date(0) },
		{ ...current, _id: revokedKey }
	]);
	try {
		await expectProblem(
			await request.get('/api/v1/sessions/current', {
				headers: { authorization: `Bearer ${expired}` }
			}),
			401,
			'unauthorized'
		);
		const logout = await request.delete('/api/v1/sessions/current', {
			headers: { authorization: `Bearer ${revoked}` }
		});
		expect(logout.status()).toBe(204);
		expect(await sessions.findOne({ _id: revokedKey })).toBeNull();
		await expectProblem(
			await request.get('/api/v1/users', {
				headers: { authorization: `Bearer ${revoked}` }
			}),
			401,
			'unauthorized'
		);
		const response = await request.get('/api/v1/users', { headers: auth });
		const body = await response.json();
		expectSchema('UserList', body);
		for (const user of body.users) expect(Object.keys(user)).toEqual(['username']);
	} finally {
		await sessions.deleteMany({ _id: { $in: [expiredKey, revokedKey] } });
	}
});

test('bounds anonymous input and counts malformed login attempts against the shared IP quota', async ({
	request
}) => {
	await isolatedQuota(loginRateLimits, async () => {
		await expectProblem(
			await request.post('/api/v1/sessions', {
				headers: json,
				data: 'x'.repeat(16 * 1024 + 1)
			}),
			413,
			'payload_too_large'
		);
		await expectProblem(
			await request.post('/api/v1/sessions', {
				headers: json,
				data: { username: publisherUsername, password: 'wrong-password' }
			}),
			401,
			'invalid_credentials'
		);
		for (let attempt = 0; attempt < 6; attempt++) {
			await expectProblem(
				await request.post('/api/v1/sessions', { headers: json, data: Buffer.from('{') }),
				400,
				'bad_request'
			);
		}
		const blocked = await request.post('/api/v1/sessions', {
			headers: json,
			data: { username: publisherUsername, password: publisherPassword }
		});
		await expectProblem(blocked, 429, 'rate_limited');
		expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);
	});
});

test('counts malformed review requests before any delivery can occur', async ({ request }) => {
	await isolatedQuota(reviewRequestRateLimits, async () => {
		for (let attempt = 0; attempt < 5; attempt++) {
			await expectProblem(
				await request.post('/api/v1/review-requests', {
					headers: json,
					data: Buffer.from('{')
				}),
				400,
				'bad_request'
			);
		}
		const blocked = await request.post('/api/v1/review-requests', { headers: json, data: '{}' });
		await expectProblem(blocked, 429, 'rate_limited');
		expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);
	});
});

test('rejects a chunked oversized body before the client finishes sending it', async ({
	baseURL
}) => {
	await isolatedQuota(loginRateLimits, async () => {
		await new Promise<void>((resolve, reject) => {
			const outgoing = httpRequest(
				new URL('/api/v1/sessions', baseURL),
				{
					method: 'POST',
					headers: { ...json, 'transfer-encoding': 'chunked' }
				},
				(incoming) => {
					const chunks: Buffer[] = [];
					incoming.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
					incoming.on('error', reject);
					incoming.on('end', () => {
						try {
							expect(incoming.statusCode).toBe(413);
							expect(incoming.headers.connection).toBe('close');
							const body = JSON.parse(Buffer.concat(chunks).toString());
							expectSchema('Problem', body);
							expect(body.code).toBe('payload_too_large');
							resolve();
						} catch (error) {
							reject(error);
						} finally {
							outgoing.destroy();
						}
					});
				}
			);
			outgoing.on('error', reject);
			outgoing.setTimeout(5000, () => outgoing.destroy(new Error('No early 413 response')));
			// Deliberately leave the request open; admission must not await the full body.
			outgoing.write(Buffer.alloc(17 * 1024, 0x61));
		});
	});
});

test('rejects wildcard, weak, absent, and stale edit versions without changing the review', async ({
	request
}) => {
	await withEditableReview(async (slug) => {
		const detail = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
		const tag = detail.headers()['etag'];
		const original = await bars.findOne({ slug });
		for (const [header, status, code] of [
			[undefined, 428, 'precondition_required'],
			['*', 412, 'precondition_failed'],
			[`*, ${tag}`, 412, 'precondition_failed'],
			[`W/${tag}`, 412, 'precondition_failed'],
			['"stale"', 412, 'precondition_failed']
		] as const) {
			await expectProblem(
				await request.put(`/api/v1/reviews/${slug}`, {
					headers: { ...json, ...auth, ...(header ? { 'if-match': header } : {}) },
					data: editableInput(slug)
				}),
				status,
				code
			);
			expect(await bars.findOne({ slug })).toEqual(original);
		}
		const updated = await request.put(`/api/v1/reviews/${slug}`, {
			headers: { ...json, ...auth, 'if-match': `"older", ${tag}` },
			data: editableInput(slug)
		});
		expect(updated.status()).toBe(200);
		expectSchema('Review', await updated.json());
		expect(updated.headers()['etag']).not.toBe(tag);
		await expectProblem(
			await request.put(`/api/v1/reviews/${slug}`, {
				headers: { ...json, ...auth, 'if-match': tag },
				data: editableInput(slug)
			}),
			412,
			'precondition_failed'
		);
	});
});

test('retains weak cache validation for public and authenticated reads', async ({ request }) => {
	for (const headers of [{}, auth]) {
		const detail = await request.get(`/api/v1/reviews/${legacySlug}`, { headers });
		for (const tag of ['*', `W/${detail.headers()['etag']}`]) {
			const cached = await request.get(`/api/v1/reviews/${legacySlug}`, {
				headers: { ...headers, 'if-none-match': tag }
			});
			expect(cached.status()).toBe(304);
			expect(await cached.body()).toHaveLength(0);
			expect(cached.headers()['vary']).toBe('Authorization');
		}
	}
});

test('rejects invalid authors, ratings, image data, and publication-status injection', async ({
	request
}) => {
	await withEditableReview(async (slug) => {
		const original = await bars.findOne({ slug });
		const detail = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
		for (const change of [
			{ authors: [] },
			{ authors: ['nonexistent-reviewer'] },
			{ publicationStatus: 'published' },
			{ ratings: { ...editableInput(slug).ratings, atmosphere: 2.5 } },
			{ image: { contentType: 'image/png', data: 'bad!base64' } },
			{ image: { contentType: 'image/png', data: Buffer.from('not-a-png').toString('base64') } }
		]) {
			await expectProblem(
				await request.put(`/api/v1/reviews/${slug}`, {
					headers: { ...json, ...auth, 'if-match': detail.headers()['etag'] },
					data: { ...editableInput(slug), ...change }
				}),
				422,
				'validation_failed'
			);
			expect(await bars.findOne({ slug })).toEqual(original);
		}
	});
});

test('rejects reserved review addresses whether supplied or generated from the title', async ({
	request
}) => {
	const image = {
		contentType: 'image/png',
		data: (await readFile(fixtureImagePath)).toString('base64')
	};
	for (const { slug, title, explicit } of [
		{ slug: 'statistik', title: `API-recension ${runId}`, explicit: true },
		{ slug: 'logout', title: 'Logout', explicit: false }
	]) {
		const filter = { slug, title, author: publisherUsername };
		try {
			const problem = await expectProblem(
				await request.post('/api/v1/reviews', {
					headers: { ...json, ...auth },
					data: { ...editableInput(slug), slug: explicit ? slug : undefined, title, image }
				}),
				422,
				'validation_failed'
			);
			expect(problem.errors).toEqual([
				{ pointer: '/slug', detail: 'Välj en annan adress för recensionen.' }
			]);
			expect(await bars.countDocuments(filter)).toBe(0);
		} finally {
			const saved = await bars.findOneAndDelete(filter);
			if (saved?.image) await unlink(join(reviewImageDirectory, saved.image));
		}
	}
});

test('rejects a reserved address on edit and allows renaming a conflicting legacy review', async ({
	request
}) => {
	await withEditableReview(async (slug) => {
		const path = `/api/v1/reviews/${slug}`;
		const current = await request.get(path, { headers: auth });
		expect(current.status()).toBe(200);
		const headers = { ...json, ...auth, 'if-match': current.headers()['etag'] };
		const original = await bars.findOne({ slug });
		if (!original) throw new Error('Missing legacy review');

		const problem = await expectProblem(
			await request.put(path, { headers, data: editableInput('logout') }),
			422,
			'validation_failed'
		);
		expect(problem.errors).toEqual([
			{ pointer: '/slug', detail: 'Välj en annan adress för recensionen.' }
		]);
		expect(await bars.findOne({ slug })).toEqual(original);

		const updated = await request.put(path, { headers, data: editableInput('admin') });
		expect(updated.status()).toBe(200);
		const saved = await updated.json();
		expectSchema('Review', saved);
		expect(saved.slug).toBe('admin');
		expect(await bars.findOne({ _id: original._id })).toMatchObject({ slug: 'admin' });
	}, 'login');
});

test('clears the beer brand with null but rejects a blank brand', async ({ request }) => {
	await withEditableReview(async (slug) => {
		await bars.updateOne({ slug }, { $set: { beerBrand: 'Falcon Export' } });
		const detail = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
		const original = await bars.findOne({ slug });
		for (const brand of ['', ' ']) {
			const problem = await expectProblem(
				await request.put(`/api/v1/reviews/${slug}`, {
					headers: { ...json, ...auth, 'if-match': detail.headers()['etag'] },
					data: { ...editableInput(slug), beer: { ...editableInput(slug).beer, brand } }
				}),
				422,
				'validation_failed'
			);
			expect(problem.errors).toEqual([{ pointer: '/beer/brand', detail: expect.any(String) }]);
			expect(await bars.findOne({ slug })).toEqual(original);
		}

		const updated = await request.put(`/api/v1/reviews/${slug}`, {
			headers: { ...json, ...auth, 'if-match': detail.headers()['etag'] },
			data: { ...editableInput(slug), beer: { ...editableInput(slug).beer, brand: null } }
		});
		expect(updated.status()).toBe(200);
		const body = await updated.json();
		expectSchema('Review', body);
		expect(body.beer).toMatchObject({ brand: null, priceKr: 59 });
		const saved = await bars.findOne({ slug });
		expect(saved?.beerBrand).toBeNull();
		expect(saved?.changeLog?.at(-1)?.changes).toContainEqual(
			expect.objectContaining({
				field: 'beerBrand',
				before: 'Falcon Export',
				after: 'Öl ej angiven'
			})
		);
	});
});

test('rejects a replacement over the pixel limit without changing the review', async ({
	request
}) => {
	await withEditableReview(async (slug) => {
		const original = await bars.findOne({ slug });
		const detail = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
		const bytes = await sharp({
			create: { width: 11_001, height: 5000, channels: 3, background: 'white' }
		})
			.jpeg()
			.toBuffer();
		const body = await expectProblem(
			await request.put(`/api/v1/reviews/${slug}`, {
				headers: { ...json, ...auth, 'if-match': detail.headers()['etag'] },
				data: {
					...editableInput(slug),
					image: { contentType: 'image/jpeg', data: bytes.toString('base64') }
				}
			}),
			422,
			'validation_failed'
		);
		expect(body.errors).toEqual([
			{ pointer: '/image', detail: 'Bilden får ha högst 55 megapixlar.' }
		]);
		expect(await bars.findOne({ slug })).toEqual(original);
	});
});

test('accepts a valid multi-megabyte image through the full API workflow', async ({ request }) => {
	await withEditableReview(async (slug) => {
		const detail = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
		const image = await readFile(fixtureImagePath);
		// PNG decoders ignore trailing bytes after IEND; re-encoding strips this padding.
		const padded = Buffer.concat([
			image,
			Buffer.alloc(Math.max(0, 4 * 1024 * 1024 - image.length))
		]);
		const response = await request.put(`/api/v1/reviews/${slug}`, {
			headers: { ...json, ...auth, 'if-match': detail.headers()['etag'] },
			data: {
				...editableInput(slug),
				image: { contentType: 'image/png', data: padded.toString('base64') }
			}
		});
		expect(response.status()).toBe(200);
		const body = await response.json();
		expectSchema('Review', body);
		const download = await request.get(body.image.url, { headers: auth });
		expect(download.status()).toBe(200);
		expect((await download.body()).length).toBeLessThan(padded.length);
	});
});

test('publication is one-way and preserves credited authors', async ({ request }) => {
	await withEditableReview(async (slug) => {
		const original = await bars.findOne({ slug });
		const response = await request.post(`/api/v1/reviews/${slug}/publication`, { headers: auth });
		expect(response.status()).toBe(200);
		expectSchema('Review', await response.json());
		expect(await bars.findOne({ slug })).toMatchObject({
			publicationStatus: 'published',
			author: original?.author,
			coAuthors: original?.coAuthors
		});
		await expectProblem(
			await request.post(`/api/v1/reviews/${slug}/publication`, {
				headers: auth
			}),
			409,
			'already_published'
		);
	});
});

test('deletes only the current version of a review and hides it afterwards', async ({
	request
}) => {
	await withEditableReview(async (slug) => {
		const detail = await request.get(`/api/v1/reviews/${slug}`, { headers: auth });
		const tag = detail.headers()['etag'];
		const original = await bars.findOne({ slug });
		for (const [header, status, code] of [
			[undefined, 428, 'precondition_required'],
			['*', 412, 'precondition_failed'],
			[`W/${tag}`, 412, 'precondition_failed'],
			['"stale"', 412, 'precondition_failed']
		] as const) {
			await expectProblem(
				await request.delete(`/api/v1/reviews/${slug}`, {
					headers: { ...auth, ...(header ? { 'if-match': header } : {}) }
				}),
				status,
				code
			);
			expect(await bars.findOne({ slug })).toEqual(original);
		}

		const deleted = await request.delete(`/api/v1/reviews/${slug}`, {
			headers: { ...auth, 'if-match': tag }
		});
		expect(deleted.status()).toBe(204);
		expect(await deleted.text()).toBe('');
		expect(await bars.findOne({ slug })).toMatchObject({
			deletedBy: publisherUsername,
			publicationStatus: original?.publicationStatus
		});

		for (const path of [`/reviews/${slug}`, `/reviews/${slug}/history`]) {
			await expectProblem(await request.get(`/api/v1${path}`, { headers: auth }), 404, 'not_found');
		}
		const list = await (await request.get('/api/v1/reviews', { headers: auth })).json();
		expect(list.reviews.map((review: { slug: string }) => review.slug)).not.toContain(slug);
		await expectProblem(
			await request.delete(`/api/v1/reviews/${slug}`, { headers: { ...auth, 'if-match': tag } }),
			404,
			'not_found'
		);
	});
});

test('compares nearby reviews for a saved address, excluding the edited review', async ({
	request
}) => {
	const nearby = (query: string, headers: Record<string, string> = auth) =>
		request.get(`/api/v1/nearby-reviews?${query}`, { headers });
	const address = encodeURIComponent(legacyAddress);

	const response = await nearby(`address=${address}&exclude=${legacySlug}`);
	expect(response.status()).toBe(200);
	expect(response.headers()['cache-control']).toBe('no-store');
	const body = await response.json();
	expectSchema('NearbyReviews', body);
	// The same numbers the web edit form shows for this review.
	expect(body).toMatchObject({ addressKnown: true, radiiMetres: [250, 500, 1000] });
	expect(body.summary.counts[0]).toBe(2);
	expect(body.summary.nearest.map((bar: { slug: string }) => bar.slug)).not.toContain(legacySlug);

	const unknown = await (
		await nearby(`address=${encodeURIComponent(`Okänd gata ${runId}`)}`)
	).json();
	expect(unknown).toEqual({ addressKnown: false, radiiMetres: [250, 500, 1000], summary: null });

	for (const headers of [
		{},
		{ authorization: 'Bearer invalid' },
		{ cookie: `auth_session=${token}` }
	] as Record<string, string>[]) {
		await expectProblem(await nearby(`address=${address}`, headers), 401, 'unauthorized');
	}
	for (const query of [
		'',
		'address=',
		`address=${address}&address=${address}`,
		`address=${'a'.repeat(301)}`,
		`address=${address}&exclude=%25`,
		`address=${address}&exclude=${legacySlug}&exclude=${legacySlug}`
	]) {
		await expectProblem(await nearby(query), 400, 'bad_request');
	}
	expect((await nearby(`address=${'å'.repeat(300)}`)).status()).toBe(200);
	await expectProblem(
		await nearby(`address=${address}&exclude=finns-inte-${runId}`),
		404,
		'not_found'
	);
});

test('serves compact image previews with the same access rules', async ({ request }) => {
	const original = await request.get(`/api/v1/images/${legacyImage}`);
	const preview = await request.get(`/api/v1/images/${legacyImage}?preview=card-v1`);
	expect(preview.status()).toBe(200);
	expect(preview.headers()['content-type']).toBe('image/webp');
	expect(preview.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
	expect(preview.headers()['vary']).toBe('Authorization');
	expect((await preview.body()).length).toBeLessThan((await original.body()).length / 2);
	expect((await sharp(await preview.body()).metadata()).width).toBeLessThanOrEqual(768);
	const detail = await request.get(`/api/v1/images/${legacyImage}?preview=detail-v1`);
	expect((await sharp(await detail.body()).metadata()).width).toBeLessThanOrEqual(1280);

	for (const query of ['preview=100000', 'preview=', 'preview=card-v1&preview=detail-v1']) {
		await expectProblem(
			await request.get(`/api/v1/images/${legacyImage}?${query}`),
			400,
			'bad_request'
		);
	}
	await expectProblem(
		await request.get(`/api/v1/images/${new ObjectId()}.png?preview=card-v1`, { headers: auth }),
		404,
		'not_found'
	);

	const draftPath = `/api/v1/images/${apiPrivateImage}?preview=detail-v1`;
	const draft = await request.get(draftPath, { headers: auth });
	expect(draft.status()).toBe(200);
	expect(draft.headers()['content-type']).toBe('image/webp');
	expect(draft.headers()['cache-control']).toBe('private, no-store');
	// Authorization must still run when the preview is already on disk, and cookies never count.
	await expectProblem(await request.get(draftPath), 404, 'not_found');
	await expectProblem(
		await request.get(draftPath, { headers: { cookie: `auth_session=${token}` } }),
		404,
		'not_found'
	);
});

test('unknown API paths and unreferenced images reveal no resource data', async ({ request }) => {
	await expectProblem(await request.get('/api/v1/does-not-exist'), 404, 'not_found');
	await expectProblem(
		await request.get(`/api/v1/images/${new ObjectId()}.png`, { headers: auth }),
		404,
		'not_found'
	);
});
