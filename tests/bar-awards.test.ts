import { expect, type APIRequestContext } from '@playwright/test';
import { ObjectId } from 'mongodb';
import {
	barAwards,
	bars,
	decoySlug,
	isolatedQuota,
	legacySlug,
	loginRateLimits,
	publisherPassword,
	publisherUsername,
	runId,
	sessions,
	test
} from './fixtures/reviews';

const keys = ['bast-sunkhak', 'bast-pris', 'bast-lage', 'bast-vibe'];
const search = `Favoritbaren ${runId}`;
const ids = Array.from({ length: 30 }, () => new ObjectId());
const title = (index: number) => `${search} ${index}`;
const slug = (index: number) => `favoritbaren-${runId}-${index}`;
const address = (index: number) => `Favoritgatan ${index}, ${runId}`;
const json = { 'content-type': 'application/json' };
let savedAssignments: { _id: string; reviewId: ObjectId | null; version: number }[];
let token: string;

const assign = (
	request: APIRequestContext,
	category: string,
	reviewId: string | null,
	version: number
) =>
	request.put(`/api/v1/bar-awards/${category}`, {
		headers: { ...json, authorization: `Bearer ${token}` },
		data: { reviewId, version }
	});

test.beforeAll(async ({ request }) => {
	const template = await bars.findOne({ slug: legacySlug });
	if (!template) throw new Error('Missing published review fixture');
	await bars.insertMany(
		ids.map((_id, index) => ({
			...template,
			_id,
			title: title(index),
			slug: slug(index),
			location: address(index),
			createdAt: new Date(Date.UTC(2027, 0, 1) + index * 1000)
		}))
	);
	await isolatedQuota(loginRateLimits, async () => {
		const response = await request.post('/api/v1/sessions', {
			headers: json,
			data: { username: publisherUsername, password: publisherPassword }
		});
		expect(response.status()).toBe(201);
		token = (await response.json()).token;
	});
});

test.beforeEach(async ({ page }) => {
	savedAssignments = await barAwards.find({ _id: { $in: keys } }).toArray();
	await barAwards.deleteMany({ _id: { $in: keys } });
	await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ body: '' }));
});

test.afterEach(async () => {
	if (!savedAssignments) return;
	await barAwards.deleteMany({ _id: { $in: keys } });
	if (savedAssignments.length) await barAwards.insertMany(savedAssignments);
});

test.afterAll(async () => {
	await bars.deleteMany({ _id: { $in: ids } });
	if (token) await sessions.deleteOne({ _id: token });
});

test('visitors see all award categories and can open the awarded reviews', async ({
	page,
	context,
	baseURL,
	request
}) => {
	for (const key of keys.slice(0, 3)) {
		expect((await assign(request, key, ids[29].toHexString(), 0)).status()).toBe(204);
	}
	await context.addCookies([{ name: 'analytics_consent', value: 'denied', url: baseURL! }]);
	await page.setViewportSize({ width: 1152, height: 900 });
	await page.goto('/');
	const awardsLink = page.getByRole('link', { name: 'Utmärkelser', exact: true });
	await expect(awardsLink).toHaveAttribute('href', '/utmarkelser');
	await awardsLink.click();
	await expect(page).toHaveURL('/utmarkelser');
	await expect(page.getByRole('heading', { name: 'Utmärkelser', level: 1 })).toBeVisible();
	await expect(page).toHaveTitle(/^Utmärkelser \|/);
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		'href',
		'https://enstorstark.se/utmarkelser'
	);
	const sitemap = await request.get('/sitemap.xml');
	expect(await sitemap.text()).toContain('<loc>https://enstorstark.se/utmarkelser</loc>');
	await expect(page.locator('#bast-pris')).toContainText('En stor stark som är ovanligt billig.');
	await expect(page.locator('#bast-vibe')).toContainText(
		'Stämningen som får oss att vilja stanna en öl till.'
	);
	await expect(page.getByRole('heading', { name: 'Utdelade utmärkelser' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Öppna kategorier' })).toBeVisible();
	await expect(page.locator('main')).not.toContainText(/vinnare/i);
	await expect(page.getByRole('heading', { level: 3 })).toHaveCount(11);
	await expect(page.locator('#bast-vibe')).toContainText('Bäst vibe');
	await expect(page.getByRole('link', { name: title(29) })).toHaveCount(3);
	await expect(page.getByRole('link', { name: 'Välj bar för' })).toHaveCount(0);
	const winnerCard = page.locator('#bast-sunkhak').getByRole('link', { name: title(29) });
	const locationCard = page.locator('#bast-lage').getByRole('link', { name: title(29) });
	expect((await winnerCard.boundingBox())!.y).toBeCloseTo((await locationCard.boundingBox())!.y, 0);
	await expect(winnerCard.locator('img')).toHaveAttribute('src', /\/images\/.+\?preview=/);
	await page
		.locator('#bast-sunkhak')
		.getByRole('link', { name: title(29) })
		.click();
	await expect(page).toHaveURL(new RegExp(`/${slug(29)}$`));
});

test('award API writes enforce credentials, public visibility, body limits and atomic versions', async ({
	request
}) => {
	const url = '/api/v1/bar-awards/bast-lage';
	const reviewId = ids[0].toHexString();
	const cookie = `auth_session=${token}`;
	const authorization = `Bearer ${token}`;
	expect(
		(
			await request.put(url, { headers: { ...json, cookie }, data: { reviewId, version: 0 } })
		).status()
	).toBe(401);
	expect(
		(
			await request.put(url, {
				headers: { ...json, authorization: 'Bearer invalid' },
				data: { reviewId, version: 0 }
			})
		).status()
	).toBe(401);
	const oversized = await request.put(url, {
		headers: { ...json, authorization },
		data: { reviewId: 'x'.repeat(1024), version: 0 }
	});
	expect(oversized.status()).toBe(413);
	expect(await oversized.json()).toMatchObject({ code: 'payload_too_large' });
	const draft = await bars.findOne({ slug: decoySlug });
	expect((await assign(request, 'bast-lage', draft!._id.toHexString(), 0)).status()).toBe(404);
	expect(await barAwards.findOne({ _id: 'bast-lage' })).toBeNull();
	const competing = await Promise.all([
		assign(request, 'bast-lage', reviewId, 0),
		assign(request, 'bast-lage', ids[1].toHexString(), 0)
	]);
	expect(competing.map((response) => response.status()).sort()).toEqual([204, 409]);
	expect(await competing.find((response) => response.status() === 409)!.json()).toMatchObject({
		code: 'concurrent_update'
	});
	expect((await assign(request, 'bast-lage', reviewId, 1)).status()).toBe(204);
	try {
		await bars.updateOne({ _id: ids[0] }, { $set: { title: 'Nytt namn', slug: `${slug(0)}-ny` } });
		const renamed = await request.get('/api/v1/bar-awards');
		expect((await renamed.json()).categories).toContainEqual({
			key: 'bast-lage',
			label: 'Bäst läge',
			version: 2,
			winner: { id: reviewId, title: 'Nytt namn', slug: `${slug(0)}-ny` }
		});
		await bars.updateOne({ _id: ids[0] }, { $set: { deletedAt: new Date() } });
		const reopened = await request.get('/api/v1/bar-awards', { headers: { cookie } });
		expect((await reopened.json()).categories).toContainEqual({
			key: 'bast-lage',
			label: 'Bäst läge',
			version: 2,
			winner: null
		});
		expect((await assign(request, 'bast-lage', reviewId, 2)).status()).toBe(404);
		expect((await assign(request, 'bast-lage', null, 2)).status()).toBe(204);
	} finally {
		await bars.updateOne(
			{ _id: ids[0] },
			{ $set: { title: title(0), slug: slug(0) }, $unset: { deletedAt: '' } }
		);
	}
});
