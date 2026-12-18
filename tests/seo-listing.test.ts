import { expect } from '@playwright/test';
import { ObjectId } from 'mongodb';
import {
	storedTokenKey,
	bars,
	legacySlug,
	apiPrivateSlug,
	mapGeocodes,
	runId,
	shortSlug,
	test,
	isolatedQuota,
	loginRateLimits,
	publisherUsername,
	publisherPassword,
	sessions
} from './fixtures/reviews';
import { installGeolocationMock, emitGeolocationPosition, login } from './fixtures/browser';
import { normalizeMapAddress } from '../src/lib/utils/map-address';

const search = `SEO-${runId}`;
const ids = Array.from({ length: 64 }, () => new ObjectId());
const title = (number: number) => `${search} ${String(number).padStart(3, '0')}`;
const slug = (number: number) => `seo-${runId}-${number}`;
const location = (number: number) => `Sökgatan ${number} ${runId}, Göteborg`;

test.beforeAll(async () => {
	const template = await bars.findOne({ slug: legacySlug }, { projection: { updatedAt: 0 } });
	await bars.insertMany(
		ids.map((_id, number) => ({
			...template,
			_id,
			title: title(number),
			slug: slug(number),
			location: location(number),
			description:
				number === 0
					? '</script><script>window.seoInjected=true</script> & gott öl'
					: 'En recension med **öl**.',
			createdAt: new Date(Date.UTC(2027, 0, 1) + (number === 2 ? 1 : number) * 1000),
			...(number === 59
				? {}
				: { updatedAt: new Date(Date.UTC(2027, 0, number >= 60 ? 3 : number <= 2 ? 2 : 1)) }),
			attributes: number === 58 ? [] : [number % 2 ? 'quiz' : 'darts'],
			publicationStatus:
				number === 60 ? 'draft' : number === 61 ? 'unknown' : number === 63 ? null : 'published',
			...(number === 62 ? { deletedAt: new Date() } : {}),
			changeLog: [{ updatedBy: 'private-history-sentinel', updatedAt: new Date(), changes: [] }]
		}))
	);
	await mapGeocodes.insertMany(
		ids.map((_, number) => ({
			addressKey: normalizeMapAddress(location(number)),
			address: location(number),
			status: 'resolved',
			latitude: 57.7 + number * 0.001,
			longitude: 12,
			updatedAt: new Date()
		}))
	);
});
test.afterAll(async () => {
	await bars.deleteMany({ _id: { $in: ids } });
	await mapGeocodes.deleteMany({
		addressKey: { $in: ids.map((_, number) => normalizeMapAddress(location(number))) }
	});
});
test.beforeEach(async ({ page }) => {
	await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ body: '' }));
});

test('server renders bounded, crawlable batches without JavaScript and omits unused history', async ({
	browser,
	request
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	try {
		const page = await context.newPage();
		const response = await page.goto(`/?search=${search}`);
		expect(response?.headers()['cache-control']).toBe('private, no-store');
		await expect(page.locator('main a h2')).toHaveCount(24);
		const discovered = await page
			.locator('main a:has(h2)')
			.evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname));
		await expect(page.getByRole('navigation', { name: 'Recensionssidor' })).toBeVisible();
		await page.getByRole('link', { name: 'Fler recensioner', exact: true }).click();
		await expect(page).toHaveURL(/page=2/);
		await expect(page.locator('main a h2')).toHaveCount(24);
		discovered.push(
			...(await page
				.locator('main a:has(h2)')
				.evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname)))
		);
		await page.getByRole('link', { name: 'Fler recensioner', exact: true }).click();
		await expect(page.locator('main a h2')).toHaveCount(12);
		discovered.push(
			...(await page
				.locator('main a:has(h2)')
				.evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname)))
		);
		expect(new Set(discovered).size).toBe(60);
		for (let number = 0; number < 60; number++) expect(discovered).toContain(`/${slug(number)}`);
		await expect(page.getByRole('link', { name: 'Fler recensioner', exact: true })).toHaveCount(0);
		const html = await (await request.get(`/?search=${search}`)).text();
		expect(html).not.toContain('private-history-sentinel');
		expect((await request.get('/?page=10001')).status()).toBe(400);
		expect((await request.get('/?page=9999')).status()).toBe(404);
	} finally {
		await context.close();
	}
});

test('appends automatically and restores loaded reviews and scroll position on back navigation', async ({
	page
}) => {
	await page.goto(`/?search=${search}`);
	await expect(page.getByRole('navigation', { name: 'Recensionssidor' })).toHaveCount(0);
	await expect(page.locator('main a h2')).toHaveCount(24);
	await page.locator('main a h2').last().scrollIntoViewIfNeeded();
	await expect(page.locator('main a h2')).toHaveCount(48);
	await page.locator('main a h2').last().scrollIntoViewIfNeeded();
	await expect(page.locator('main a h2')).toHaveCount(60);
	const target = page.locator(`main a[href="/${slug(15)}"]`);
	await target.scrollIntoViewIfNeeded();
	const before = await page.evaluate(() => window.scrollY);
	await target.click();
	await expect(page).toHaveURL(new RegExp(`/${slug(15)}$`));
	await expect(page.getByRole('heading', { name: title(15), exact: true })).toBeVisible();
	await page.goBack();
	await expect(page.locator('main a h2')).toHaveCount(60);
	await expect(page.locator('#search')).toHaveValue(search);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 150);
});

test('rapid shallow sort changes preserve focus and scroll without reloading the page', async ({
	page
}) => {
	await page.goto(`/?search=${search}`);
	const sort = page.getByLabel('Sortera');
	await sort.focus();
	const before = await page.evaluate(() => window.scrollY);
	const documentRequests: string[] = [];
	page.on('request', (request) => {
		if (request.isNavigationRequest()) documentRequests.push(request.url());
	});
	await sort.selectOption('oldest');
	await sort.selectOption('score');
	await sort.selectOption('oldest');
	await expect(page.locator('main a h2').first()).toHaveText(title(0));
	await expect(sort).toBeFocused();
	expect(await page.evaluate(() => window.scrollY)).toBe(before);
	expect(documentRequests).toEqual([]);
	await page.reload();
	await expect(sort).toHaveValue('oldest');
	await expect(page.locator('main a h2').first()).toHaveText(title(0));
});

test('search and filters cover reviews beyond the loaded batch and preserve direct links', async ({
	page
}) => {
	await page.goto(`/?search=${search}`);
	await page.locator('#search').fill(title(0));
	await expect(page.locator('main a h2')).toHaveText([title(0)]);
	await page.locator('#search').fill(search);
	await page.getByLabel('Sortera').selectOption('oldest');
	await expect(page.locator('main a h2').first()).toHaveText(title(0));
	await page.getByRole('button', { name: 'Filter', exact: true }).click();
	await page.getByRole('button', { name: 'Quiz', exact: true }).click();
	await expect(page.locator('main a h2').first()).toHaveText(title(1));
	await page.reload();
	await expect(page.locator('main a h2')).toHaveCount(24);
	await expect(page.locator('main a h2').first()).toHaveText(title(1));
	await page.locator('main a h2').last().scrollIntoViewIfNeeded();
	await expect(page.locator('main a h2')).toHaveCount(30);
});

test('sorts the entire homepage by last update across reloads, filters and later batches', async ({
	page,
	request
}) => {
	await page.goto(`/?search=${search}`);
	const reviews = page.locator('main a h2');
	const sort = page.getByLabel('Sortera');
	await expect(sort).toHaveValue('latest');
	await expect(reviews.first()).toHaveText(title(59));
	await expect(reviews.filter({ hasText: title(0) })).toHaveCount(0);
	await sort.selectOption({ label: 'Senast uppdaterad' });
	await expect(page).toHaveURL(`/?search=${search}&sort=updated`);
	const ordered = [2, 1, 0, ...Array.from({ length: 56 }, (_, index) => 58 - index), 59];
	await expect(reviews).toHaveText(ordered.slice(0, 24).map(title));
	await page.reload();
	await expect(sort).toHaveValue('updated');
	await expect(reviews).toHaveText(ordered.slice(0, 24).map(title));
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
	await reviews.last().scrollIntoViewIfNeeded();
	await expect(reviews).toHaveText(ordered.slice(0, 48).map(title));
	await reviews.last().scrollIntoViewIfNeeded();
	await expect(reviews).toHaveText(ordered.map(title));

	const apiResponse = await request.get(`/api/v1/reviews?search=${search}&sort=updated`);
	expect(apiResponse.status()).toBe(200);
	const { reviews: apiReviews } = await apiResponse.json();
	expect(apiReviews.map((review: { slug: string }) => review.slug)).toEqual(ordered.map(slug));

	await page.getByRole('button', { name: 'Filter', exact: true }).click();
	await page.getByRole('button', { name: 'Quiz', exact: true }).click();
	await expect(sort).toHaveValue('updated');
	await expect(reviews).toHaveText(
		ordered
			.filter((number) => number % 2)
			.slice(0, 24)
			.map(title)
	);
});

test('shares exact review ordering and public visibility across the web and API sorts', async ({
	request
}) => {
	const term = `sorteringsordning-${runId}`;
	const template = await bars.findOne(
		{ slug: legacySlug },
		{ projection: { updatedAt: 0, publicationStatus: 0 } }
	);
	if (!template) throw new Error('Missing legacy review fixture');
	const rows = [
		{ createdAt: new Date('2020-01-01'), rating: 3 },
		{ createdAt: new Date('2020-01-02'), rating: 0, updatedAt: new Date('2020-01-05') },
		{ createdAt: new Date('2020-01-02'), rating: 3, updatedAt: new Date('2020-01-04') },
		{ createdAt: new Date('2020-01-03'), rating: 3, updatedAt: new Date('2020-01-04') },
		{
			createdAt: new Date('2020-01-06'),
			updatedAt: new Date('2020-01-06'),
			rating: 3,
			publicationStatus: 'draft'
		}
	].map((row, index) => ({
		...template,
		...(index === 0 ? {} : { publicationStatus: 'published' }),
		...row,
		_id: new ObjectId(),
		slug: `${term}-${index}`,
		title: `${term} ${index}`
	}));
	await bars.insertMany(rows);
	try {
		for (const [sort, order] of [
			['latest', [3, 2, 1, 0]],
			['oldest', [0, 1, 2, 3]],
			['score', [3, 2, 0, 1]],
			['updated', [1, 3, 2, 0]]
		] as const) {
			const query = `?search=${term}&sort=${sort}`;
			const [web, api] = await Promise.all([
				request.get(`/recensioner/data${query}`),
				request.get(`/api/v1/reviews${query}`)
			]);
			expect(web.status()).toBe(200);
			expect(api.status()).toBe(200);
			const expected = order.map((index) => rows[index].slug);
			expect(
				(await web.json()).bars.map((bar: { slug: string }) => bar.slug),
				sort
			).toEqual(expected);
			expect(
				(await api.json()).reviews.map((bar: { slug: string }) => bar.slug),
				sort
			).toEqual(expected);
		}
	} finally {
		await bars.deleteMany({ _id: { $in: rows.map((row) => row._id) } });
	}
});

test('promotes an older review after saving an edit in the browser', async ({ page }) => {
	const term = `sortering-efter-redigering-${runId}`;
	const template = await bars.findOne({ slug: shortSlug });
	if (!template) throw new Error('Missing published review fixture');
	const rows = ['2020-01-01', '2020-01-02'].map((date, index) => ({
		...template,
		_id: new ObjectId(),
		slug: `${term}-${index}`,
		title: `${term} ${index}`,
		createdAt: new Date(date),
		updatedAt: new Date(date)
	}));
	const [older, newer] = rows;
	await bars.insertMany(rows);
	try {
		await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
		const homepage = `/?search=${term}&sort=updated`;
		const cards = page.locator('main a h2');
		await page.goto(homepage);
		await expect(cards).toHaveText([newer.title, older.title]);
		await page
			.getByRole('link')
			.filter({ has: page.getByRole('heading', { name: older.title }) })
			.click();
		await page.getByRole('link', { name: 'Redigera recension' }).click();
		const description = 'Den här recensionen har fått en ny beskrivning.';
		await page.getByLabel('Din recension').fill(description);
		await page.getByRole('button', { name: 'Uppdatera recension' }).click();
		await expect(page).toHaveURL(`/${older.slug}`);
		await expect(page.getByText(description, { exact: true })).toBeVisible();
		await page.goto(homepage);
		await expect(page.getByLabel('Sortera')).toHaveValue('updated');
		await expect(cards).toHaveText([older.title, newer.title]);
	} finally {
		await bars.deleteMany({ _id: { $in: rows.map((row) => row._id) } });
	}
});

test('nearest ordering includes the closest review outside the initial batch without transmitting visitor coordinates', async ({
	page
}) => {
	const requests: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('/recensioner/data')) requests.push(request.url());
	});
	await installGeolocationMock(page);
	await page.goto(`/?search=${search}&sort=nearest`);
	await expect(page.locator('main a h2').first()).toHaveText(title(59));
	await emitGeolocationPosition(page, 57.7, 12, 50);
	await expect(page.locator('main a h2').first()).toHaveText(title(0));
	await expect(page.locator('main a h2')).toHaveCount(24);
	expect(requests.some((url) => url.includes('view=index'))).toBe(true);
	expect(requests.every((url) => !/latitude|longitude|57\.7/.test(url))).toBe(true);
});

test('keeps cards readable on a failed append and offers a retry instead of pagination controls', async ({
	page
}) => {
	let failures = 1;
	await page.route('**/recensioner/data?**', (route) => {
		if (failures-- > 0) return route.fulfill({ status: 503, body: '{}' });
		return route.continue();
	});
	await page.goto(`/?search=${search}`);
	await page.locator('main a h2').last().scrollIntoViewIfNeeded();
	await expect(page.getByRole('alert')).toContainText('Kunde inte hämta');
	await expect(page.locator('main a h2')).toHaveCount(24);
	await page.getByRole('button', { name: 'Försök igen', exact: true }).click();
	await expect(page.locator('main a h2')).toHaveCount(48);
});

test('publishes canonical metadata and safe structured data, with no private sitemap entries', async ({
	page,
	request
}) => {
	await page.goto('/?page=2');
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		'href',
		'https://enstorstark.se/?page=2'
	);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
	const listingSchema = await page
		.locator('head script[type="application/ld+json"]')
		.allTextContents();
	expect(listingSchema.map((text) => JSON.parse(text)['@type'])).toEqual(
		expect.arrayContaining(['WebSite', 'ItemList'])
	);
	const detailResponse = await page.goto(`/${slug(0)}`);
	await expect(page.locator('html')).toHaveAttribute('lang', 'sv');
	await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
		'content',
		new RegExp(search)
	);
	const reviewSchema = { '@type': 'Review', reviewBody: 'window.seoInjected=true & gott öl' };
	const ssr = await detailResponse?.text();
	const script = ssr?.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)?.[1];
	expect(JSON.parse(script ?? '')).toMatchObject(reviewSchema);
	const schema = await page.locator('head script[type="application/ld+json"]').allTextContents();
	expect(schema.map((text) => JSON.parse(text))).toContainEqual(
		expect.objectContaining(reviewSchema)
	);
	expect(await page.evaluate(() => 'seoInjected' in window)).toBe(false);
	await page.goto(`/?search=${search}`);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
	await expect(page.locator('head script[type="application/ld+json"]')).toHaveCount(0);
	const xml = await (await request.get('/sitemap.xml')).text();
	expect(xml).toContain(`/${slug(0)}`);
	for (const number of [60, 61, 62, 63]) expect(xml).not.toContain(`/${slug(number)}<`);
	expect(xml).not.toContain(apiPrivateSlug);
	expect((await request.get('/robots.txt')).status()).toBe(200);
	const data = await request.get(`/recensioner/data?search=${search}`);
	expect(data.headers()['cache-control']).toBe('private, no-store');
	expect((await data.json()).bars).toHaveLength(24);
	expect((await request.get('/recensioner/data?ids=bad')).status()).toBe(400);
});

test('redirects public detail aliases and serves canonical HTML without JavaScript', async ({
	browser,
	request,
	baseURL
}) => {
	const canonical = slug(1);
	const alias = canonical.replace('seo-', 'seo--');
	const query = '?utm_source=gsc&x=%2F';
	for (const method of ['GET', 'HEAD']) {
		const response = await request.fetch(`/${alias}${query}`, { method, maxRedirects: 0 });
		expect(response.status()).toBe(308);
		expect(response.headers().location).toBe(`/${canonical}${query}`);
		expect(response.headers()['cache-control']).toBe('private, no-store');
	}
	const context = await browser.newContext({ javaScriptEnabled: false });
	try {
		const page = await context.newPage();
		const response = await page.goto(`/${alias}${query}`);
		expect(response?.status()).toBe(200);
		expect(new URL(page.url()).pathname).toBe(`/${canonical}`);
		expect(new URL(page.url()).search).toBe(query);
		await expect(page.getByRole('heading', { name: title(1), exact: true })).toBeVisible();
		await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
			'href',
			`https://enstorstark.se/${canonical}`
		);
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
		const schema = await page.locator('script[type="application/ld+json"]').allTextContents();
		expect(schema.map((text) => JSON.parse(text))).toContainEqual(
			expect.objectContaining({ '@type': 'Review', url: `https://enstorstark.se/${canonical}` })
		);
		await page.getByRole('link', { name: 'Visa ändringslogg' }).click();
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
	} finally {
		await context.close();
	}
	const api = await request.get(`/api/v1/reviews/${alias}`, { maxRedirects: 0 });
	expect(api.status()).toBe(200);
	expect(api.headers().location).toBeUndefined();
	expect(await api.json()).toMatchObject({ slug: canonical });
	const publish = await request.post(`/${alias}?/publish`, {
		headers: { origin: new URL(baseURL!).origin, accept: 'text/html' },
		form: {},
		maxRedirects: 0
	});
	expect(publish.status()).toBe(401);
	expect(publish.headers().location).toBeUndefined();
});

test('keeps draft batches session-protected and out of the sitemap for signed-in visitors', async ({
	request
}) => {
	const login = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			headers: { 'content-type': 'application/json' },
			data: { username: publisherUsername, password: publisherPassword }
		})
	);
	expect(login.status()).toBe(201);
	const { token } = await login.json();
	try {
		const path = `/recensioner/data?ids=${ids[60].toHexString()}`;
		const updatedPath = `/recensioner/data?search=${search}&sort=updated`;
		const deniedHeaders: Record<string, string>[] = [
			{},
			{ cookie: 'auth_session=invalid' },
			{ authorization: `Bearer ${token}` }
		];
		for (const headers of deniedHeaders) {
			expect((await (await request.get(path, { headers })).json()).bars).toEqual([]);
			const sorted = await request.get(updatedPath, { headers });
			expect(sorted.headers()['cache-control']).toBe('private, no-store');
			expect((await sorted.json()).bars[0].slug).toBe(slug(2));
			for (const number of [60, 61, 62, 63]) {
				const alias = slug(number).replace('seo-', 'seo--');
				const response = await request.get(`/${alias}`, { headers, maxRedirects: 0 });
				expect(response.status()).toBe(404);
				expect(response.headers().location).toBeUndefined();
				expect(await response.text()).not.toContain(title(number));
			}
		}
		const headers = { cookie: `auth_session=${token}` };
		const updated = await (await request.get(updatedPath, { headers })).json();
		expect(updated.bars.map((bar: { slug: string }) => bar.slug)).toContain(slug(60));
		expect(updated.bars.map((bar: { slug: string }) => bar.slug)).not.toContain(slug(62));
		const api = await request.get(`/api/v1/reviews?search=${search}&sort=updated`, {
			headers: { authorization: `Bearer ${token}` }
		});
		expect(api.headers()['cache-control']).toBe('private, no-store');
		const apiSlugs = (await api.json()).reviews.map((review: { slug: string }) => review.slug);
		expect(apiSlugs).toContain(slug(60));
		expect(apiSlugs).not.toContain(slug(62));
		const alias = slug(60).replace('seo-', 'seo--');
		const redirect = await request.get(`/${alias}`, { headers, maxRedirects: 0 });
		expect(redirect.status()).toBe(308);
		expect(redirect.headers().location).toBe(`/${slug(60)}`);
		expect(redirect.headers()['cache-control']).toBe('private, no-store');
		const draftHtml = await (await request.get(`/${alias}`, { headers })).text();
		expect(draftHtml).toContain('content="noindex, follow"');
		expect(draftHtml).not.toContain('"@type":"Review"');
		const deleted = await request.get(`/${slug(62).replace('seo-', 'seo--')}`, {
			headers,
			maxRedirects: 0
		});
		expect(deleted.status()).toBe(404);
		expect(deleted.headers().location).toBeUndefined();
		const draft = await request.get(path, { headers });
		expect(draft.headers()['cache-control']).toBe('private, no-store');
		const body = await draft.json();
		expect(body.bars[0]).toMatchObject({ slug: slug(60), publicationStatus: 'draft' });
		expect(body.bars[0]).not.toHaveProperty('changeLog');
		const xml = await (await request.get('/sitemap.xml', { headers })).text();
		for (const number of [60, 61, 62, 63]) expect(xml).not.toContain(`/${slug(number)}<`);
		const unknown = await (await request.get(`/${slug(63)}`, { headers })).text();
		expect(unknown).toContain('content="noindex, follow"');
		expect(unknown).not.toContain('"@type":"Review"');
	} finally {
		await sessions.deleteOne({ _id: storedTokenKey(token) });
	}
});

test('aligns review details across cards with and without activities', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(`/?search=${search}`);
	const cards = page.locator('main a:has(h2)');
	await expect(cards.nth(3)).toBeAttached();
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	const rows = await cards.evaluateAll((links) =>
		links.slice(0, 4).map((link) => ({
			tagged: !!link.querySelector('ul'),
			positions: [...link.querySelectorAll('h2, p')]
				.slice(0, 3)
				.map((el) => Math.round(el.getBoundingClientRect().bottom))
		}))
	);
	expect(new Set(rows.map((row) => row.tagged)).size).toBe(2);
	const bottom = (await cards.first().boundingBox())!;
	expect(bottom.y + bottom.height - rows[0].positions[2]).toBeLessThanOrEqual(18);
	for (const row of rows) expect(row.positions).toEqual(rows[0].positions);
});

test('fits one to four reviews per row within the navigation edges', async ({ page }) => {
	await page.goto(`/?search=${search}`);
	const cards = page.locator('main a:has(h2)');
	await expect(cards.nth(4)).toBeAttached();
	for (const [width, columns] of [
		[375, 1],
		[640, 2],
		[1024, 3],
		[1279, 3],
		[1280, 4],
		[1600, 4]
	]) {
		await page.setViewportSize({ width, height: 900 });
		const first = (await cards.first().boundingBox())!;
		const last = (await cards.nth(columns - 1).boundingBox())!;
		const next = (await cards.nth(columns).boundingBox())!;
		const logo = (await page.getByLabel('Huvudmeny').locator('img').boundingBox())!;
		expect(first.x).toBeCloseTo(logo.x);
		expect(last.y).toBeCloseTo(first.y);
		expect(next.y).toBeGreaterThan(first.y);
		expect(next.x).toBeCloseTo(first.x);
		expect(first.width).toBeCloseTo(first.height, 0);
	}
});

test('keeps the first review identifiable without scrolling in both themes', async ({
	page,
	baseURL
}, testInfo) => {
	await page.context().addCookies([
		{ name: 'analytics_consent', value: 'denied', url: baseURL! },
		{ name: 'location_enabled', value: 'false', url: baseURL! }
	]);
	for (const width of [375, 1280]) {
		await page.setViewportSize({ width, height: 844 });
		await page.goto(`/?search=${search}`);
		for (const theme of ['light', 'dark']) {
			await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
			await expect(page.locator('main a h2').first()).toHaveText(title(59));
			const firstReview = page.locator('main a:has(h2)').first();
			await expect(firstReview.getByRole('heading')).toBeInViewport({ ratio: 1 });
			await expect(firstReview.getByRole('img', { name: 'Helhetsbetyg 2 av 3' })).toBeInViewport({
				ratio: 1
			});
			await expect(firstReview.getByText('65 kr', { exact: true })).toBeInViewport({ ratio: 1 });
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
			).toBe(true);
			await page.screenshot({
				path: testInfo.outputPath(`listing-${width}-${theme}.png`),
				animations: 'disabled'
			});
		}
	}
});

test('draws the sort control like the search field instead of the native menu button', async ({
	page
}) => {
	await page.goto('/');
	const sort = page.getByLabel('Sortera');
	const search = page.locator('#search');
	for (const theme of ['light', 'dark']) {
		await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
		// Compare settled field colours, rather than capturing an intermediate theme transition.
		await search.evaluate(async (input) => {
			await Promise.all(input.getAnimations().map((animation) => animation.finished));
		});
		// WebKit on macOS otherwise draws its own control, ignoring the field's height and padding.
		await expect(sort).toHaveCSS('appearance', 'none');
		await expect(sort).toHaveCSS('padding-right', '44px');
		for (const property of ['background-color', 'border-color', 'border-radius', 'color']) {
			// Both controls transition when the theme changes; compare their live values.
			await expect
				.poll(async () => {
					const [expected, actual] = await Promise.all([
						search.evaluate(
							(input, name) => getComputedStyle(input).getPropertyValue(name),
							property
						),
						sort.evaluate((input, name) => getComputedStyle(input).getPropertyValue(name), property)
					]);
					return actual === expected;
				})
				.toBe(true);
		}
		await expect(page.locator('label', { has: sort }).locator('svg')).toBeVisible();
	}
});

test('explains first-hand reviews through the homepage method link', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('link', { name: 'Så recenserar vi', exact: true }).click();
	await expect(page).toHaveURL(/\/about#sa-recenserar-vi$/);
	const method = page.locator('#sa-recenserar-vi');
	await expect(method.getByRole('heading', { name: 'Hur recenserar ni?' })).toBeInViewport();
	await expect(method).toContainText('Vi besöker barer');
	await expect(method).toContainText('Foton');
	await expect(method).toContainText('Priser och utbud kan ha ändrats');
});
