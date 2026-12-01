import { expect, type Page } from '@playwright/test';
import { fillNewReviewSlug, login, nextWizardStep } from './fixtures/browser';
import {
	bars,
	decoySlug,
	fixtureImagePath,
	isolatedQuota,
	loginRateLimits,
	mapGeocodes,
	publisherPassword,
	publisherUsername,
	reviewRequestRateLimits,
	shortAddress,
	shortTitle,
	test,
	venueWizardSlug
} from './fixtures/reviews';

const selectionId = '00d1b0f4-736f-4abb-bc52-28f104b76cc4';
const venue = {
	name: 'Sökbaren',
	address: 'Söktorget 28, 413 30 Göteborg',
	placeSelectionId: selectionId
};
const searchPath = '**/admin/reviews/place-suggestions';

const signIn = (page: Page) =>
	isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));

test('a new venue selection updates the generated slug until the editor chooses a custom one', async ({
	page
}) => {
	await signIn(page);
	const otherVenue = { name: 'Kartbaren', address: 'Kartgatan 1, Göteborg' };
	await page.route(searchPath, (route) =>
		route.fulfill({ json: { suggestions: [venue, otherVenue] } })
	);
	await page.goto('/admin/reviews/create');
	const name = page.getByRole('combobox', { name: 'Barens namn' });
	const slug = page.getByLabel('URL-slug');

	await name.fill('sök');
	await page.getByRole('option', { name: /Sökbaren/ }).click();
	await expect(slug).toHaveValue('sokbaren');
	await name.fill('kart');
	await page.getByRole('option', { name: /Kartbaren/ }).click();
	await expect(slug).toHaveValue('kartbaren');

	await slug.fill('min-egen-lank');
	await name.fill('sök');
	await page.getByRole('option', { name: /Sökbaren/ }).click();
	await expect(slug).toHaveValue('min-egen-lank');
});

test('a suggestion selected with the keyboard stays on the wizard location step', async ({
	page
}, testInfo) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await signIn(page);
	await page.route(searchPath, (route) => route.fulfill({ json: { suggestions: [venue] } }));
	await page.goto('/admin/reviews/create/wizard');
	await page.locator('#image').setInputFiles(fixtureImagePath);
	await nextWizardStep(page);
	const name = page.getByRole('combobox', { name: 'Barens namn' });
	await name.fill('sökb');
	await expect(page.getByRole('option', { name: /Sökbaren/ })).toBeVisible();
	await expect(name).toHaveAttribute('type', 'text');
	await name.press('ArrowDown');
	await expect(name).toHaveAttribute('aria-activedescendant', 'bar-name-option-0');
	await page.screenshot({ path: testInfo.outputPath('desktop-light.png') });
	await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
	await page.screenshot({ path: testInfo.outputPath('desktop-dark.png') });
	await name.press('Enter');
	await expect(page.getByRole('heading', { name: 'Var är ni?' })).toBeVisible();
	await expect(name).toHaveValue(venue.name);
	await expect(page.getByLabel('Adress', { exact: true })).toHaveValue(venue.address);
	await expect(page.locator('input[name="place-selection-id"]')).toHaveValue(selectionId);
	await expect(name).toBeFocused();
	await page.getByLabel('Adress', { exact: true }).fill('En annan adress 5');
	await expect(page.locator('input[name="place-selection-id"]')).toHaveCount(0);
});

test.describe('touch address suggestions', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 740 } });

	test('tapping a result fills the draft address in dark mode', async ({
		baseURL,
		page
	}, testInfo) => {
		await page.context().addCookies([{ name: 'theme', value: 'dark', url: baseURL! }]);
		await signIn(page);
		await page.route(searchPath, (route) => route.fulfill({ json: { suggestions: [venue] } }));
		await page.goto(`/${decoySlug}/edit`);
		const name = page.getByRole('combobox', { name: 'Barens namn' });
		await name.fill('sökb');
		const option = page.getByRole('option', { name: /Sökbaren/ });
		await expect(option).toBeVisible();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
		await page.screenshot({ path: testInfo.outputPath('phone-dark.png') });
		await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
		await page.screenshot({ path: testInfo.outputPath('phone-light.png') });
		await option.tap();
		await expect(name).toHaveValue(venue.name);
		await expect(page.getByLabel('Adress', { exact: true })).toHaveValue(venue.address);
		await expect(name).toHaveAttribute('aria-expanded', 'false');
	});
});

test('an older search cannot replace the current suggestions and manual entry survives outages', async ({
	page
}) => {
	await signIn(page);
	const previous = Promise.withResolvers<void>();
	const clearPrevious = Promise.withResolvers<void>();
	await page.route(searchPath, async (route) => {
		const { query } = route.request().postDataJSON();
		if (query === 'Första') {
			previous.resolve();
			await clearPrevious.promise;
			await route
				.fulfill({ json: { suggestions: [{ ...venue, name: 'Gammalt förslag' }] } })
				.catch(() => {});
		} else if (query === 'Andra') {
			await route.fulfill({ json: { suggestions: [venue] } });
		} else {
			await route.fulfill({ status: 503 });
		}
	});
	await page.goto('/admin/reviews/create');
	const name = page.getByRole('combobox', { name: 'Barens namn' });
	await name.fill('Första');
	await previous.promise;
	await name.fill('Andra');
	await expect(page.getByRole('option', { name: /Sökbaren/ })).toBeVisible();
	clearPrevious.resolve();
	await expect(page.getByRole('option', { name: /Gammalt förslag/ })).toHaveCount(0);
	await name.press('Escape');
	await expect(name).toHaveAttribute('aria-expanded', 'false');
	await name.fill('Sökning nere');
	await expect(
		page.getByText('Adressökningen är tillfälligt otillgänglig.', { exact: false })
	).toBeVisible();
	const address = page.getByLabel('Adress', { exact: true });
	await address.fill('Manuell gata 1');
	await expect(address).toHaveValue('Manuell gata 1');
	await expect(page.locator('input[name="place-selection-id"]')).toHaveCount(0);
});

test('autocomplete debounces pauses and waits for Retry-After before sending the latest query', async ({
	page
}) => {
	await signIn(page);
	const queries: string[] = [];
	let throttledAt = 0;
	let resumedAt = 0;
	await page.route(searchPath, async (route) => {
		const { query } = route.request().postDataJSON();
		queries.push(query);
		if (query === 'Andra') {
			throttledAt = Date.now();
			await route.fulfill({ status: 429, headers: { 'Retry-After': '2' } });
		} else {
			resumedAt = Date.now();
			await route.fulfill({ json: { suggestions: [venue] } });
		}
	});
	await page.goto('/admin/reviews/create');
	const name = page.getByRole('combobox', { name: 'Barens namn' });
	await page.clock.install();
	await page.clock.pauseAt(new Date(Date.now() + 1_000));
	await name.fill('Första');
	await page.clock.runFor(450);
	await name.fill('Andra');
	await page.clock.resume();
	await expect(page.getByText('Vänta en stund och försök igen', { exact: false })).toBeVisible();
	await name.fill('Tredje');
	await name.fill('Sista');
	await expect(page.getByRole('option', { name: /Sökbaren/ })).toBeVisible();
	expect(queries).toEqual(['Andra', 'Sista']);
	expect(resumedAt - throttledAt).toBeGreaterThanOrEqual(1_900);
});

test('uses the selected venue for nearby guidance and publishes and corrects its pin', async ({
	page,
	request
}) => {
	test.skip(Boolean(process.env.PLAYWRIGHT_TEST_BASE_URL), 'Requires the local venue mock.');
	await signIn(page);
	const neighbour = await mapGeocodes.findOneAndUpdate(
		{ addressKey: shortAddress.toLowerCase() },
		{ $set: { latitude: 57.699, longitude: 11.954 } }
	);
	if (!neighbour) throw new Error('Missing nearby review fixture');
	const mapPin = async () => {
		const { markers } = await (await request.get('/api/v1/map')).json();
		return markers.find(({ slug }: { slug: string }) => slug === venueWizardSlug);
	};
	try {
		await isolatedQuota(reviewRequestRateLimits, async () => {
			await page.goto('/admin/reviews/create/wizard');
			await page.locator('#image').setInputFiles(fixtureImagePath);
			await nextWizardStep(page);
			const name = page.getByRole('combobox', { name: 'Barens namn' });
			await name.fill('Sökbaren');
			await page.getByRole('option', { name: /Sökbaren/ }).click();
			await fillNewReviewSlug(page, venueWizardSlug);
			await nextWizardStep(page);
			await page.getByLabel('Pris för en stor stark').fill('65');
			await nextWizardStep(page);
			for (let aspect = 0; aspect < 7; aspect += 1) await nextWizardStep(page);
			const guidance = page.getByRole('region', { name: 'Recenserade barer i närheten' });
			await expect(guidance.getByRole('link', { name: shortTitle })).toBeVisible();
			await nextWizardStep(page);
			await nextWizardStep(page);
			await page.getByLabel('Recension', { exact: true }).fill('En stor stark i Göteborg.');
			await nextWizardStep(page);
			await page.getByRole('button', { name: 'Spara utkast' }).click();
			await page.waitForURL(`**/${venueWizardSlug}`);
			expect(await bars.findOne({ slug: venueWizardSlug })).toMatchObject({
				publicationStatus: 'draft',
				mapPosition: { latitude: 57.699, longitude: 11.953 }
			});
			expect(await mapPin()).toBeUndefined();

			await page.getByRole('button', { name: 'Publicera recension', exact: true }).click();
			await expect.poll(mapPin).toMatchObject({ latitude: 57.699, longitude: 11.953 });

			await page.goto(`/${venueWizardSlug}/edit`);
			await name.fill('Sökbare');
			await page.getByRole('option', { name: /Sökbaren.*OpenStreetMap/ }).click();
			await expect(
				page.getByText('Jämförelsen utgår från den valda barens position.', { exact: false })
			).toBeVisible();
			await expect(page.getByLabel('Adress', { exact: true })).toHaveValue(venue.address);
			await page.getByRole('button', { name: 'Uppdatera recension', exact: true }).click();
			await expect.poll(mapPin).toMatchObject({ latitude: 57.701, longitude: 11.953 });
		});
	} finally {
		await mapGeocodes.replaceOne({ _id: neighbour._id }, neighbour);
	}
});

test('the web suggestion route rejects anonymous and cross-origin requests', async ({
	page,
	request,
	baseURL
}) => {
	const path = '/admin/reviews/place-suggestions';
	const data = { query: 'Sökbaren' };
	const origin = new URL(baseURL!).origin;
	expect((await request.post(path, { data, headers: { origin } })).status()).toBe(401);
	await signIn(page);
	const session = (await page.context().cookies()).find(({ name }) => name === 'auth_session');
	if (!session) throw new Error('Missing authenticated test session');
	// Send the session explicitly to exercise the route's origin check independently of the browser.
	const cookie = `${session.name}=${session.value}`;
	expect(
		(
			await request.post(path, { data, headers: { cookie, origin: 'https://other.example' } })
		).status()
	).toBe(403);
});
