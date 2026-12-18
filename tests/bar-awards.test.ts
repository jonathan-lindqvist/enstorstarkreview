import { expect, type APIRequestContext } from '@playwright/test';
import { ObjectId } from 'mongodb';
import {
	storedTokenKey,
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
	if (token) await sessions.deleteOne({ _id: storedTokenKey(token) });
});

test('reviewers scroll through a continuous list, search by address, and choose a winner', async ({
	page,
	context,
	baseURL
}) => {
	await context.addCookies([
		{ name: 'auth_session', value: token, url: baseURL! },
		{ name: 'analytics_consent', value: 'denied', url: baseURL! }
	]);
	await page.setViewportSize({ width: 320, height: 720 });
	await page.goto('/utmarkelser');
	const award = page.locator('#bast-sunkhak');
	const addCard = award.getByRole('link', { name: 'Välj bar för Bäst sunkhak' });
	await expect(addCard).toHaveCSS('border-top-style', 'dashed');
	await expect(addCard).toHaveAccessibleDescription(
		'Sliten inredning, enkel öl och gott om karaktär.'
	);
	const cardBounds = (await addCard.boundingBox())!;
	const plusBounds = (await addCard.locator('svg').boundingBox())!;
	const nextCard = page.getByRole('link', { name: 'Välj bar för Bäst pris' });
	expect(cardBounds.x + cardBounds.width).toBeLessThan((await nextCard.boundingBox())!.x);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	expect(plusBounds.x + plusBounds.width / 2).toBeCloseTo(cardBounds.x + cardBounds.width / 2, 0);
	expect(plusBounds.y + plusBounds.height / 2).toBeCloseTo(cardBounds.y + cardBounds.height / 2, 0);
	await addCard.focus();
	await page.keyboard.press('Enter');
	await expect(award.getByText('Sliten inredning, enkel öl och gott om karaktär.')).toBeVisible();
	const query = award.getByRole('searchbox');
	await expect(query).toBeFocused();
	await query.fill(search);
	const items = award.getByRole('list', { name: 'Publicerade recensioner' }).getByRole('listitem');
	await expect(items).toHaveCount(24);
	await expect(award.getByRole('link', { name: 'Visa fler' })).toHaveCount(0);
	await items.last().scrollIntoViewIfNeeded();
	await expect(items).toHaveCount(ids.length);
	const candidate = award.getByRole('button', { name: `Välj ${title(0)}`, exact: true });
	await expect(candidate.locator('img')).toHaveAttribute('src', /\/images\/.+\?preview=/);
	await expect(candidate).toContainText(address(0));
	await expect(candidate).toHaveAccessibleDescription(address(0));
	await query.fill(address(0));
	await expect(items).toHaveCount(1);
	await candidate.focus();
	await page.keyboard.press('Enter');
	const winner = award.getByRole('link', { name: title(0) });
	await expect(winner).toHaveAttribute('href', `/${slug(0)}`);
	await award.getByRole('link', { name: 'Byt bar' }).click();
	await award.getByRole('searchbox').fill(address(0));
	await expect(award.getByRole('button', { name: `Vald bar: ${title(0)}` })).toBeDisabled();
	await award.getByRole('link', { name: 'Stäng' }).click();
	await expect(award.getByRole('link', { name: 'Byt bar' })).toBeFocused();
	await award.getByRole('button', { name: 'Ta bort utmärkelsen' }).click();
	await expect(addCard).toBeVisible();
});

test('visitors see all categories and homepage cards show awards in the top-left in both themes', async ({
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
	for (const width of [375, 1152]) {
		for (const theme of ['light', 'dark']) {
			await page.setViewportSize({ width, height: 780 });
			await context.addCookies([{ name: 'theme', value: theme, url: baseURL! }]);
			await page.goto(`/?search=${encodeURIComponent(search)}`);
			await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
			const card = page.locator(`main a[href="/${slug(29)}"]`);
			const label = card.getByText('Bäst sunkhak', { exact: true });
			await expect(label).toBeVisible();
			await expect(card.getByText('Bäst pris', { exact: true })).toBeVisible();
			await expect(card.getByText('+1', { exact: true })).toBeVisible();
			const cardBounds = (await card.boundingBox())!;
			const labelBounds = (await label.boundingBox())!;
			expect(labelBounds.x - cardBounds.x).toBeCloseTo(12, 0);
			expect(labelBounds.y - cardBounds.y).toBeCloseTo(12, 0);
		}
	}
	expect((await assign(request, 'bast-vibe', ids[0].toHexString(), 0)).status()).toBe(204);
	await page.reload();
	const awardCard = page.locator(`main a[href="/${slug(0)}"]`);
	await expect(awardCard).toHaveCount(0);
	await page.locator('main .grid:has(h2) a').last().scrollIntoViewIfNeeded();
	await expect(awardCard.getByText('Bäst vibe', { exact: true })).toBeVisible();
});

test('the picker supports native search, loading more, and assigning with JavaScript off', async ({
	browser,
	baseURL
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	try {
		await context.addCookies([{ name: 'auth_session', value: token, url: baseURL! }]);
		const page = await context.newPage();
		await page.goto('/utmarkelser?redigera=bast-pris');
		const award = page.locator('#bast-pris');
		await award.getByRole('searchbox').fill(search);
		await award.getByRole('button', { name: 'Sök', exact: true }).click();
		await award.getByRole('link', { name: 'Visa fler' }).click();
		await award.getByRole('button', { name: `Välj ${title(0)}`, exact: true }).click();
		await expect(award.getByRole('link', { name: title(0) })).toBeVisible();
	} finally {
		await context.close();
	}
});

test('scrolling retains later public reviews when a previously seen review is deleted', async ({
	request
}) => {
	const readBatch = async (position: Record<string, string> = {}) => {
		const params = new URLSearchParams({ search, ...position });
		const response = await request.get(`/utmarkelser/recensioner?${params}`, {
			headers: { cookie: `auth_session=${token}` }
		});
		expect(response.status()).toBe(200);
		return response.json();
	};
	const first = await readBatch();
	expect(first.reviews).toHaveLength(24);
	expect(first.nextCursor).toEqual(expect.any(String));
	const next = { cursor: first.nextCursor };
	const before = await readBatch(next);
	expect(before.reviews).toHaveLength(6);
	try {
		await bars.updateOne({ _id: ids[29] }, { $set: { deletedAt: new Date() } });
		expect((await readBatch(next)).reviews).toEqual(before.reviews);
	} finally {
		await bars.updateOne({ _id: ids[29] }, { $unset: { deletedAt: '' } });
	}
});

for (const javaScriptEnabled of [true, false]) {
	test(`keeps the picker and search after a stale save with JavaScript ${javaScriptEnabled ? 'on' : 'off'}`, async ({
		browser,
		baseURL,
		request
	}) => {
		const context = await browser.newContext({ javaScriptEnabled });
		try {
			await context.addCookies([
				{ name: 'auth_session', value: token, url: baseURL! },
				{ name: 'analytics_consent', value: 'denied', url: baseURL! }
			]);
			const page = await context.newPage();
			await page.goto('/utmarkelser?redigera=bast-pris#bast-pris');
			const award = page.locator('#bast-pris');
			const query = award.getByRole('searchbox');
			const submitSearch = award.getByRole('button', { name: 'Sök', exact: true });
			if (javaScriptEnabled) await expect(submitSearch).toHaveCount(0);
			await query.fill(address(0));
			if (!javaScriptEnabled) await submitSearch.click();
			const candidate = award.getByRole('button', { name: `Välj ${title(0)}`, exact: true });
			await expect(candidate).toBeVisible();
			expect((await assign(request, 'bast-pris', ids[29].toHexString(), 0)).status()).toBe(204);
			await candidate.click();
			await expect(award.getByRole('alert')).toContainText(/utmärkelsen/i);
			await expect(query).toHaveValue(address(0));
			expect(await barAwards.findOne({ _id: 'bast-pris' })).toMatchObject({
				reviewId: ids[29],
				version: 1
			});
			await candidate.click();
			await expect(award.getByRole('link', { name: title(0) })).toBeVisible();
			expect(await barAwards.findOne({ _id: 'bast-pris' })).toMatchObject({
				reviewId: ids[0],
				version: 2
			});
		} finally {
			await context.close();
		}
	});
}

test('award writes enforce credentials, public visibility, body limits and atomic versions', async ({
	request,
	baseURL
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
	expect(
		(await request.get('/utmarkelser/recensioner', { headers: { authorization } })).status()
	).toBe(401);
	expect(
		(
			await request.post('/utmarkelser?/winner', {
				headers: { cookie, origin: 'https://other.example' },
				form: { category: 'bast-lage', reviewId, version: '0' }
			})
		).status()
	).toBe(403);
	expect(
		(
			await request.post('/utmarkelser?/winner', {
				headers: { cookie, origin: baseURL!, accept: 'text/html' },
				form: { category: 'bast-lage', reviewId: 'x'.repeat(1024), version: '0' }
			})
		).status()
	).toBe(413);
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
