import { expect } from '@playwright/test';
import {
	distanceFromMapCenter,
	emitGeolocationError,
	emitGeolocationPosition,
	installGeolocationMock,
	readGeolocationWatchCount
} from './fixtures/browser';
import { legacyTitle, test } from './fixtures/reviews';

test('links to the soda review parody only from FAQ content', async ({ page }) => {
	await page.goto('/about');
	const parody = page.getByRole('main').getByRole('link', { name: 'En stor läsk', exact: true });
	await expect(parody).toBeVisible();
	await expect(parody).toHaveAttribute('href', 'https://enstorlaskreview.se');
	await expect(parody.locator('..')).toContainText(
		'är en parodisida som recenserar läsk i stället för öl.'
	);
	await expect(
		page.getByRole('contentinfo').getByRole('link', { name: 'En stor läsk' })
	).toHaveCount(0);
	await page.goto('/');
	await expect(page.getByRole('link', { name: 'En stor läsk', exact: true })).toHaveCount(0);
});

test('the sticky navigation keeps its translucent tint and blur in both themes', async ({
	page
}) => {
	await page.goto('/about');
	const header = page.getByRole('banner');
	for (const [theme, tint] of [
		['light', 'rgba(244, 239, 228, 0.65)'],
		['dark', 'rgba(56, 58, 61, 0.65)']
	]) {
		await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
		await expect(header).toHaveCSS('background-color', tint);
		await expect(header).toHaveCSS('backdrop-filter', /blur\([1-9]\d*px\)/);
	}
});

test('navigation keeps its icons and aligns page titles at compact desktop widths', async ({
	page
}) => {
	await page.setViewportSize({ width: 1024, height: 820 });
	await page.route('https://tiles.openfreemap.org/styles/*', (route) =>
		route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
	);
	await page.goto('/');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	const nav = page.getByRole('navigation', { name: 'Huvudmeny' });
	const gear = nav.getByRole('button', { name: 'Inställningar' });
	await expect(gear.locator('svg')).toBeVisible();
	await expect(gear).toHaveText('');
	expect(await gear.evaluate((el) => el.clientWidth <= el.clientHeight)).toBe(true);
	const title = page.getByRole('heading', { level: 1 });
	const size = await title.evaluate((el) => getComputedStyle(el).fontSize);
	const top = (await title.boundingBox())!.y;
	const edge = (await nav.locator('img').boundingBox())!.x;
	for (const name of ['Karta', 'Utmärkelser', 'Statistik', 'FAQ', 'Hem']) {
		const link = nav.getByRole('link', { name, exact: true });
		await expect(link.locator('svg')).toBeVisible();
		await link.click();
		await expect(link).toHaveAttribute('aria-current', 'page');
		await expect(title).toHaveCSS('font-size', size);
		const box = (await title.boundingBox())!;
		expect(box.x).toBeCloseTo(edge);
		expect(box.y).toBeCloseTo(top);
	}
});

test('FAQ uses both columns on desktop and stacks them on phones', async ({ page }) => {
	await page.goto('/about');
	const first = page.getByRole('heading', { name: 'Hur recenserar ni?' });
	const follow = page.getByRole('heading', { name: 'Hur följer jag nya recensioner?' });
	for (const width of [1280, 375]) {
		await page.setViewportSize({ width, height: 800 });
		const start = (await first.boundingBox())!;
		const other = (await follow.boundingBox())!;
		if (width === 1280) {
			expect(other.x).toBeGreaterThan(start.x + start.width);
			expect(other.y).toBeCloseTo(start.y);
		} else {
			expect(other.x).toBeCloseTo(start.x);
			expect(other.y).toBeGreaterThan(start.y);
		}
	}
});

test('FAQ questions align with the title without an enclosing panel', async ({
	page
}, testInfo) => {
	const path = '/about';
	const title = 'Vanliga frågor';
	const content = 'Hur recenserar ni?';
	await page.goto(path);
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	const heading = page.getByRole('heading', { name: title, exact: true });
	const panel = page.getByRole('heading', { name: content, exact: true });
	const headingBounds = await heading.boundingBox();
	const panelBounds = await panel.boundingBox();
	expect(panelBounds!.x).toBeCloseTo(headingBounds!.x);
	expect(panelBounds!.y - headingBounds!.y - headingBounds!.height).toBeGreaterThanOrEqual(24);
	await expect(page.getByRole('contentinfo')).toBeVisible();
	for (const width of [375, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		for (const theme of ['light', 'dark']) {
			await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
			await page.screenshot({
				path: testInfo.outputPath(`${path.slice(1)}-${width}-${theme}.png`),
				fullPage: true
			});
		}
	}
});

test('map status messages remain readable below controls on a short screen', async ({
	page
}, testInfo) => {
	await installGeolocationMock(page);
	await page.route('https://tiles.openfreemap.org/styles/*', (route) => route.abort());
	for (const width of [320, 667, 1440]) {
		await page.setViewportSize({ width, height: width === 1440 ? 900 : 375 });
		await page.goto('/karta?attributes=karaoke');
		if (width === 320) await page.getByRole('button', { name: 'Avböj', exact: true }).click();
		await expect.poll(() => readGeolocationWatchCount(page)).toBe(1);
		await emitGeolocationError(page, 1);
		await expect(
			page.getByText('Kartan kunde inte laddas just nu. Försök igen om en liten stund.')
		).toBeVisible();
		const locationError = page.getByText(
			'Platsåtkomst nekades. Ändra behörigheten i webbläsaren om du vill visa din position.',
			{ exact: true }
		);
		await expect(locationError).toBeVisible();
		const emptyState = page.getByText('Inga barer matchar dina filter.', { exact: true });
		if (width === 1440) {
			const warning = (await locationError.boundingBox())!;
			expect(warning.width).toBeLessThanOrEqual(512);
			expect(
				await page.evaluate(
					(y) =>
						document
							.elementFromPoint(innerWidth * 0.75, y)
							?.classList.contains('maplibregl-canvas'),
					warning.y + warning.height / 2
				)
			).toBe(true);
		}
		const start = (await emptyState.boundingBox())!;
		await page.mouse.move(start.x + start.width / 2, start.y + 4);
		await page.mouse.wheel(0, 600);
		await expect(locationError).toBeInViewport({ ratio: 1 });
		await expect(page.getByRole('heading', { name: 'Karta', exact: true })).toBeInViewport({
			ratio: 1
		});
		expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(
			true
		);
		await page.mouse.wheel(0, -600);
		await expect(emptyState).toBeInViewport({ ratio: 1 });
		const messages = page.getByRole('region', { name: 'Kartmeddelanden', exact: true });
		await messages.focus();
		await page.keyboard.press('End');
		await expect(locationError).toBeInViewport({ ratio: 1 });
		await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeInViewport({
			ratio: 1
		});
		for (const theme of ['light', 'dark']) {
			await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
			await page.screenshot({ path: testInfo.outputPath(`map-errors-${width}-${theme}.png`) });
		}
		await page.keyboard.press('Home');
		await expect(emptyState).toBeInViewport({ ratio: 1 });
	}
});

test('long map titles keep preview actions visible in landscape', async ({ page }, testInfo) => {
	await installGeolocationMock(page);
	await page.route('https://tiles.openfreemap.org/styles/*', (route) =>
		route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
	);
	let title = '';
	await page.route('**/karta', async (route) => {
		const response = await route.fetch();
		await route.fulfill({
			response,
			body: (await response.text()).replaceAll(legacyTitle, title)
		});
	});
	for (const [index, name] of [
		'Den långa baren med många namn och ett extra långt namn '.repeat(6).slice(0, 300),
		'Göteborgsbaren'.repeat(24).slice(0, 300)
	].entries()) {
		title = name;
		await page.setViewportSize({ width: 667, height: 375 });
		await page.goto('/karta');
		if (index === 0) await page.getByRole('button', { name: 'Avböj', exact: true }).click();
		await expect.poll(() => readGeolocationWatchCount(page)).toBe(1);
		await emitGeolocationPosition(page, 57.72, 12.03, 20);
		const marker = page.getByRole('button', { name: `Visa ${title} på kartan`, exact: true });
		await marker.focus();
		await marker.press('Enter');
		const preview = page.getByRole('region', { name: `Information om ${title}`, exact: true });
		await expect(preview.getByRole('heading')).toHaveText(title);
		for (const viewport of [
			{ width: 667, height: 375 },
			{ width: 375, height: 568 }
		]) {
			await page.setViewportSize(viewport);
			for (const theme of ['light', 'dark']) {
				await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
				await expect(preview.getByRole('link', { name: 'Läs recension' })).toBeInViewport({
					ratio: 1
				});
				await expect(preview.getByRole('button', { name: 'Stäng förhandsvisning' })).toBeInViewport(
					{
						ratio: 1
					}
				);
				expect(
					await preview.evaluate((element) => element.scrollWidth <= element.clientWidth)
				).toBe(true);
				await page.screenshot({
					path: testInfo.outputPath(`long-preview-${index}-${viewport.width}-${theme}.png`)
				});
			}
		}
		await preview.getByRole('button', { name: 'Stäng förhandsvisning' }).click();
		await expect(preview).toHaveCount(0);
		await expect(marker).toBeFocused();
	}
});

test('brand table headers stay separate with enlarged text on a phone', async ({
	page
}, testInfo) => {
	await page.setViewportSize({ width: 320, height: 812 });
	await page.goto('/statistik');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	const table = page
		.getByRole('region', { name: 'Snittpris per ölmärke', exact: true })
		.getByRole('table');
	for (const theme of ['light', 'dark']) {
		await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
		await page.addStyleTag({ content: 'html { font-size: 20px; }' });
		let previousRight = 0;
		for (const button of await table.getByRole('button').all()) {
			const label = (await button.locator('span').boundingBox())!;
			const bounds = (await button.boundingBox())!;
			expect(label.x).toBeGreaterThanOrEqual(previousRight + 4);
			expect(label.x).toBeGreaterThanOrEqual(bounds.x - 0.5);
			expect(label.x + label.width).toBeLessThanOrEqual(bounds.x + bounds.width + 0.5);
			expect(bounds.width).toBeGreaterThanOrEqual(44);
			expect(bounds.height).toBeGreaterThanOrEqual(44);
			previousRight = label.x + label.width;
			await button.focus();
			await button.press('Enter');
			await expect(button.locator('..')).toHaveAttribute('aria-sort', /ascending|descending/);
		}
		const panel = page.getByRole('region', { name: 'Snittpris per ölmärke', exact: true });
		expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
			true
		);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
			true
		);
		await panel.screenshot({ path: testInfo.outputPath(`brand-table-enlarged-${theme}.png`) });
	}
});

test('statistics sections share edges and gaps at every breakpoint', async ({ page }, testInfo) => {
	await page.goto('/statistik');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	const names = ['Överblick', 'Billigast och dyrast', 'Öl för pengarna', 'Snittpris per ölmärke'];
	for (const width of [320, 375, 640, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		for (const theme of ['light', 'dark']) {
			await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
			if (width === 1280) {
				const subtitle = page.getByText(
					'Allt bygger på publicerade recensioner. Snittpriser och prisjämförelser bygger på ordinarie priser.',
					{ exact: true }
				);
				const lineCount = await subtitle.evaluate((element) => {
					const range = document.createRange();
					range.selectNodeContents(element);
					return range.getClientRects().length;
				});
				expect(lineCount).toBe(1);
			}
			const bounds = [];
			for (const name of names) {
				const panel = page.getByRole('region', { name, exact: true });
				const heading = page.getByRole('heading', { level: 1 });
				expect((await panel.boundingBox())!.x).toBeCloseTo((await heading.boundingBox())!.x);
				bounds.push((await panel.boundingBox())!);
			}
			const [overview, prices, value, brands] = bounds;
			expect(value.x).toBeCloseTo(overview.x);
			expect(brands.x).toBeCloseTo(overview.x);
			expect(brands.width).toBeCloseTo(value.width);
			expect(brands.y - value.y - value.height).toBeCloseTo(24);
			expect(prices.y - overview.y - overview.height).toBeCloseTo(24);
			expect(value.y - prices.y - prices.height).toBeCloseTo(24);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
				true
			);
			if (width === 375 || width === 1280) {
				await page.screenshot({
					path: testInfo.outputPath(`statistics-${width}-${theme}.png`),
					fullPage: true
				});
			}
		}
	}
});

test('map fills the viewport and keeps overlays usable while resizing and navigating', async ({
	page
}, testInfo) => {
	await installGeolocationMock(page);
	await page.route('https://tiles.openfreemap.org/styles/*', (route) =>
		route.fulfill({
			json: {
				version: 8,
				sources: {
					fixture: {
						type: 'geojson',
						data: { type: 'FeatureCollection', features: [] },
						attribution: 'OpenFreeMap | © OpenMapTiles Data from OpenStreetMap'
					}
				},
				layers: [{ id: 'fixture', type: 'circle', source: 'fixture' }]
			}
		})
	);
	await page.setViewportSize({ width: 375, height: 812 });
	await page.goto('/karta');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	const map = page.locator('[aria-label="Karta över recenserade barer"]');
	await expect(page.locator('.maplibregl-canvas')).toBeVisible();
	for (const viewport of [
		{ width: 375, height: 812 },
		{ width: 320, height: 568 },
		{ width: 1280, height: 900 },
		{ width: 667, height: 375 }
	]) {
		await page.setViewportSize(viewport);
		for (const theme of ['light', 'dark']) {
			await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
			const navigation = await page
				.getByRole('navigation', { name: 'Huvudmeny' })
				.locator('..')
				.boundingBox();
			const bounds = (await map.boundingBox())!;
			expect(bounds.x).toBe(0);
			expect(bounds.width).toBe(viewport.width);
			expect(bounds.y).toBeCloseTo(navigation!.y + navigation!.height);
			expect(bounds.y + bounds.height).toBeCloseTo(viewport.height);
			await expect(page.getByRole('contentinfo')).toHaveCount(0);
			await expect(page.getByRole('heading', { name: 'Karta', exact: true })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(
				true
			);
			const filterButton = page.getByRole('button', { name: 'Filter', exact: true });
			await filterButton.click();
			const filters = page.getByRole('group', { name: 'Filtrera på aktiviteter och utbud' });
			await expect(filters).toBeVisible();
			expect(await map.boundingBox()).toEqual(bounds);
			const filterBounds = (await filters.boundingBox())!;
			expect(filterBounds.x).toBeGreaterThanOrEqual(0);
			expect(filterBounds.x + filterBounds.width).toBeLessThanOrEqual(viewport.width);
			expect(filterBounds.y + filterBounds.height).toBeLessThanOrEqual(viewport.height);
			await filters.getByRole('button', { name: 'Quiz', exact: true }).focus();
			await page.keyboard.press('Escape');
			await expect(filters).toBeHidden();
			await expect(filterButton).toBeFocused();
			await expect.poll(() => readGeolocationWatchCount(page)).toBe(1);
			await emitGeolocationPosition(page, 57.72, 12.03, 20);
			if (viewport.width === 375) {
				await expect.poll(() => distanceFromMapCenter(page)).toBeLessThan(4);
			}
			const marker = page.getByRole('button', { name: `Visa ${legacyTitle} på kartan` });
			await marker.focus();
			await page.keyboard.press('Enter');
			const preview = page.getByRole('region', { name: `Information om ${legacyTitle}` });
			await expect(preview).toBeVisible();
			await expect(preview.getByRole('link', { name: 'Läs recension' })).toBeInViewport({
				ratio: 1
			});
			const previewBounds = (await preview.boundingBox())!;
			expect(previewBounds.y).toBeGreaterThanOrEqual(bounds.y);
			expect(viewport.height - previewBounds.y - previewBounds.height).toBeCloseTo(16);
			const attribution = page.locator('.maplibregl-ctrl-attrib');
			const attributionToggle = attribution.locator('summary');
			const credits = attribution.locator('.maplibregl-ctrl-attrib-inner');
			const zoom = (await page.locator('.maplibregl-ctrl-group').boundingBox())!;
			const markerPositioner = marker.locator('..');
			const markerBounds = await markerPositioner.boundingBox();
			for (const expanded of [true, false]) {
				if ((await credits.isVisible()) !== expanded) await attributionToggle.click();
				if (expanded) {
					await expect(credits).toBeVisible();
					await expect(
						credits.getByRole('link', { name: 'MapLibre', exact: true })
					).toHaveAttribute('href', 'https://maplibre.org/');
				} else {
					await expect(credits).toBeHidden();
				}
				const attributionBounds = (await attribution.boundingBox())!;
				expect(attributionBounds.y).toBeGreaterThanOrEqual(zoom.y + zoom.height + 8);
				expect(attributionBounds.x).toBeGreaterThanOrEqual(0);
				expect(attributionBounds.x + attributionBounds.width).toBeLessThanOrEqual(viewport.width);
				expect(
					attributionBounds.y + attributionBounds.height <= previewBounds.y ||
						attributionBounds.x >= previewBounds.x + previewBounds.width
				).toBe(true);
				expect(await preview.boundingBox()).toEqual(previewBounds);
				expect(await markerPositioner.boundingBox()).toEqual(markerBounds);
				await expect(preview.getByRole('button', { name: 'Stäng förhandsvisning' })).toBeInViewport(
					{ ratio: 1 }
				);
				await page.screenshot({
					path: testInfo.outputPath(
						`map-${viewport.width}-${theme}-${expanded ? 'credits' : 'info'}.png`
					)
				});
			}
			await filterButton.click();
			await filters.getByRole('button', { name: 'Quiz', exact: true }).focus();
			await page.keyboard.press('Escape');
			await expect(filters).toBeHidden();
			await expect(preview).toBeVisible();
			await expect(filterButton).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(preview).toHaveCount(0);
			await expect(marker).toBeFocused();
		}
	}
	await page.getByRole('button', { name: 'Meny', exact: true }).click();
	await page
		.getByRole('dialog', { name: 'Meny', exact: true })
		.getByRole('link', { name: 'FAQ' })
		.click();
	await expect(page.getByRole('heading', { name: 'Vanliga frågor', exact: true })).toBeVisible();
	await expect(page.getByRole('contentinfo')).toBeVisible();
	await expect(page.getByRole('dialog', { name: 'Meny', exact: true })).toBeHidden();
});
