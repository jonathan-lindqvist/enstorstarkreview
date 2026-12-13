import { expect, type Page } from '@playwright/test';
import {
	isolatedQuota,
	legacySlug,
	loginRateLimits,
	publisherPassword,
	publisherUsername,
	test
} from './fixtures/reviews';
import {
	emitGeolocationPosition,
	installGeolocationMock,
	login,
	readGeolocationState,
	readGeolocationWatchCount
} from './fixtures/browser';

const changeLocationPreference = (page: Page, enabled: boolean) =>
	page.evaluate((value) => {
		document.cookie = `location_enabled=${value}; Path=/; SameSite=Lax`;
		window.dispatchEvent(new Event('preferenceschange'));
	}, enabled);

const consentCommands = (page: Page) =>
	page.evaluate(() =>
		((window as typeof window & { dataLayer?: Array<ArrayLike<unknown>> }).dataLayer ?? [])
			.map((entry) => Array.from(entry))
			.filter((entry) => entry[0] === 'consent')
	);

test.beforeEach(async ({ page }) => {
	await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ body: '' }));
	await page.route(/https:\/\/[^/]*google-analytics\.com\//, (route) => route.abort());
	await installGeolocationMock(page);
});

async function openSettings(page: Page) {
	if (await page.getByRole('button', { name: 'Meny', exact: true }).isVisible()) {
		await page.getByRole('button', { name: 'Meny', exact: true }).click();
	}
	await page.getByLabel('Huvudmeny').getByRole('button', { name: 'Inställningar' }).click();
	await expect(page.getByRole('dialog', { name: 'Inställningar' })).toBeVisible();
}

async function closeSettings(page: Page) {
	await page.getByRole('button', { name: 'Stäng inställningar' }).click();
	await expect(page.getByRole('dialog', { name: 'Inställningar' })).not.toBeVisible();
}

test('settings open over the current page and return focus without losing the search', async ({
	page
}) => {
	await page.goto('/?search=bar');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	const trigger = page.getByLabel('Huvudmeny').getByRole('button', { name: 'Inställningar' });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Inställningar' });
	await expect(dialog).toBeVisible();
	await expect(page).toHaveURL('/?search=bar');
	await page.keyboard.press('Escape');
	await expect(dialog).not.toBeVisible();
	await expect(trigger).toBeFocused();
	await expect(page.getByRole('searchbox')).toHaveValue('bar');
});

test('settings and phone menu share motion and a dark backdrop', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await page.goto('/about');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	const appearance = (element: Element) => ({
		transition: getComputedStyle(element).transitionProperty,
		duration: getComputedStyle(element).transitionDuration,
		backdrop: getComputedStyle(element, '::backdrop').backgroundColor
	});
	for (const reducedMotion of ['no-preference', 'reduce'] as const) {
		await page.emulateMedia({ reducedMotion });
		await page.getByRole('button', { name: 'Meny', exact: true }).click();
		const menu = page.getByRole('dialog', { name: 'Meny' });
		const expected = await menu.evaluate(appearance);
		const settings = menu.getByRole('button', { name: 'Inställningar' });
		await expect(settings).toHaveText('Inställningar');
		await expect(settings.locator('svg')).toBeVisible();
		await settings.click();
		const dialog = page.getByRole('dialog', { name: 'Inställningar' });
		expect(await dialog.evaluate(appearance)).toEqual(expected);
		expect(expected.transition).toContain(reducedMotion === 'reduce' ? 'none' : 'scale');
		expect(['rgba(0, 0, 0, 0.5)', 'oklab(0 0 0 / 0.5)']).toContain(expected.backdrop);
		await closeSettings(page);
	}
});

test('offers public settings with the existing defaults and no location watcher', async ({
	page
}) => {
	const response = await page.goto('/about');
	await openSettings(page);
	expect(response?.status()).toBe(200);
	await expect(page.getByRole('heading', { name: 'Inställningar', exact: true })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Använd min position' })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'Ljust', exact: true })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'Tillåt analyscookies' })).not.toBeChecked();
	await expect(page.getByRole('radio', { name: 'Avböj analyscookies' })).not.toBeChecked();
	await expect(page.getByRole('button', { name: 'Mörkt läge' })).toHaveCount(0);
	expect(await readGeolocationWatchCount(page)).toBe(0);
});

test('saves theme immediately, persists across navigation, and renders the saved first paint', async ({
	page
}) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.goto('/about');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	await openSettings(page);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.getByRole('radio', { name: 'Mörkt', exact: true }).check();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(28, 29, 31)');
	await expect(page.getByRole('radio', { name: 'Mörkt', exact: true })).toHaveCSS(
		'accent-color',
		'rgb(255, 202, 86)'
	);
	await closeSettings(page);
	await page.getByRole('link', { name: 'Hem', exact: true }).click();
	await page
		.getByLabel('Huvudmeny')
		.getByRole('button', { name: 'Inställningar', exact: true })
		.click();
	await expect(page.getByRole('radio', { name: 'Mörkt', exact: true })).toBeChecked();
	const response = await page.reload();
	await openSettings(page);
	expect(await response?.text()).toContain('data-theme="dark"');
	await page.getByRole('radio', { name: 'Ljust', exact: true }).check();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('synchronizes banner and settings consent and handles unavailable analytics', async ({
	page
}) => {
	await page.goto('/');
	await page
		.getByText('Vi använder Google Analytics')
		.locator('..')
		.getByRole('button', { name: 'Inställningar' })
		.click();
	await expect(page.getByRole('radio', { name: 'Tillåt analyscookies' })).not.toBeChecked();
	await closeSettings(page);
	await page.getByRole('button', { name: 'Godkänn', exact: true }).click();
	await openSettings(page);
	await expect(page.getByRole('radio', { name: 'Tillåt analyscookies' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Godkänn', exact: true })).toHaveCount(0);
	await page.getByRole('radio', { name: 'Avböj analyscookies' }).check();
	expect((await consentCommands(page)).slice(-2)).toEqual(
		['granted', 'denied'].map((value) => [
			'consent',
			'update',
			{
				analytics_storage: value,
				ad_storage: 'denied',
				ad_user_data: 'denied',
				ad_personalization: 'denied'
			}
		])
	);
	await page.reload();
	await openSettings(page);
	await expect(page.getByRole('radio', { name: 'Avböj analyscookies' })).toBeChecked();
	expect((await consentCommands(page))[0][2]).toMatchObject({ analytics_storage: 'denied' });
	await page.evaluate(() => Reflect.deleteProperty(window, 'gtag'));
	await page.getByRole('radio', { name: 'Tillåt analyscookies' }).check();
	await page.reload();
	await openSettings(page);
	await expect(page.getByRole('radio', { name: 'Tillåt analyscookies' })).toBeChecked();
	expect((await consentCommands(page))[0][2]).toMatchObject({ analytics_storage: 'granted' });
});

test('a settings consent choice dismisses the banner and survives client navigation', async ({
	page
}) => {
	await page.goto('/about');
	await openSettings(page);
	await page.getByRole('radio', { name: 'Avböj analyscookies' }).check();
	await expect(page.getByRole('button', { name: 'Avböj', exact: true })).toHaveCount(0);
	await closeSettings(page);
	await page.getByRole('link', { name: 'Hem', exact: true }).click();
	await page
		.getByRole('navigation', { name: 'Huvudmeny' })
		.getByRole('button', { name: 'Inställningar', exact: true })
		.click();
	await expect(page.getByRole('radio', { name: 'Avböj analyscookies' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Godkänn', exact: true })).toHaveCount(0);
});

test('disabled location blocks home, detail, map, and explicit review-form requests', async ({
	page
}) => {
	await page.goto('/about');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	await openSettings(page);
	await page.getByRole('checkbox', { name: 'Använd min position' }).uncheck();
	await page.reload();
	await openSettings(page);
	await expect(page.getByRole('checkbox', { name: 'Använd min position' })).not.toBeChecked();
	const cookie = (await page.context().cookies()).find(
		(entry) => entry.name === 'location_enabled'
	);
	expect(cookie).toMatchObject({ value: 'false', path: '/', sameSite: 'Lax' });
	expect(cookie!.expires).toBeGreaterThan(Date.now() / 1000 + 360 * 86400);
	await page.goto('/?sort=nearest');
	await expect(page.getByRole('status')).toContainText('Platsåtkomst är avstängd');
	await expect(
		page.getByRole('status').getByRole('button', { name: 'Inställningar' })
	).toBeVisible();
	expect(await readGeolocationWatchCount(page)).toBe(0);
	await page.goto(`/${legacySlug}`);
	await expect(page.getByTestId('review-distance')).toHaveCount(0);
	expect(await readGeolocationWatchCount(page)).toBe(0);
	await page.goto('/karta');
	await expect(page.locator('.maplibregl-canvas')).toBeVisible();
	await expect(page.getByRole('img', { name: 'Din aktuella position' })).toHaveCount(0);
	expect(await readGeolocationWatchCount(page)).toBe(0);
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	await page.goto(`/${legacySlug}/edit`);
	await page.getByLabel('Adress', { exact: true }).fill('Okänd inställningsgata');
	const guidance = page.getByRole('region', { name: 'Recenserade barer i närheten' });
	await expect(guidance.getByRole('button', { name: 'Använd min position' })).toBeDisabled();
	await expect(guidance.getByRole('button', { name: 'Inställningar' })).toBeVisible();
	expect(await readGeolocationWatchCount(page)).toBe(0);
	await guidance.getByRole('button', { name: 'Inställningar' }).click();
	await page.getByRole('checkbox', { name: 'Använd min position' }).check();
	await closeSettings(page);
	await expect(page.getByLabel('Adress', { exact: true })).toHaveValue('Okänd inställningsgata');
	expect(await readGeolocationWatchCount(page)).toBe(0);
	await page.getByRole('link', { name: 'Hem', exact: true }).click();
	await expect.poll(() => readGeolocationWatchCount(page)).toBe(1);
});

test('stops active location, clears distances and map markers, and ignores late fixes', async ({
	page,
	baseURL
}) => {
	await page.context().addCookies([{ name: 'analytics_consent', value: 'denied', url: baseURL! }]);
	for (const path of ['/?sort=nearest', `/${legacySlug}`, '/karta']) {
		await page.goto(path);
		await expect.poll(() => readGeolocationWatchCount(page)).toBe(1);
		await emitGeolocationPosition(page, 57.72, 12.03, 80);
		if (path === '/karta')
			await expect(page.getByRole('img', { name: 'Din aktuella position' })).toBeAttached();
		else await expect(page.getByTestId('review-distance').first()).toBeVisible();
		await changeLocationPreference(page, false);
		await expect.poll(async () => (await readGeolocationState(page)).clearWatchIds).toContain(73);
		await emitGeolocationPosition(page, 57.73, 12.04, 80);
		await expect(page.getByRole('img', { name: 'Din aktuella position' })).toHaveCount(0);
		await expect(page.getByTestId('review-distance')).toHaveCount(0);
		if (path.startsWith('/?'))
			await expect(page.getByRole('status')).toContainText('Platsåtkomst är avstängd');
		await changeLocationPreference(page, true);
		await expect.poll(() => readGeolocationWatchCount(page)).toBe(2);
		await emitGeolocationPosition(page, 57.72, 12.03, 80);
		if (path === '/karta')
			await expect(page.getByRole('img', { name: 'Din aktuella position' })).toBeAttached();
		else await expect(page.getByTestId('review-distance').first()).toBeVisible();
	}
});

test('malformed preferences agree between server rendering, controls, and analytics bootstrap', async ({
	page,
	baseURL
}) => {
	await page.context().addCookies([
		{ name: 'location_enabled', value: 'unknown', url: baseURL! },
		{ name: 'theme', value: 'system', url: baseURL! },
		{ name: 'analytics_consent', value: 'granted-extra', url: baseURL! }
	]);
	const response = await page.goto('/about');
	await openSettings(page);
	expect(await response?.text()).toContain('data-theme="light"');
	await expect(page.getByRole('checkbox', { name: 'Använd min position' })).not.toBeChecked();
	await expect(page.getByRole('radio', { name: 'Ljust', exact: true })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'Tillåt analyscookies' })).not.toBeChecked();
	await expect(page.getByRole('radio', { name: 'Avböj analyscookies' })).not.toBeChecked();
	expect((await consentCommands(page))[0][2]).toMatchObject({ analytics_storage: 'denied' });
});

test('navigation and controls fit phone and desktop in both themes, including signed-in navigation', async ({
	page
}, testInfo) => {
	await page.goto('/about');
	await page.getByRole('button', { name: 'Avböj', exact: true }).click();
	for (const width of [375, 1024, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		for (const theme of ['Ljust', 'Mörkt']) {
			await openSettings(page);
			await page.getByRole('radio', { name: theme, exact: true }).check();
			const dialog = page.getByRole('dialog', { name: 'Inställningar' });
			await expect(dialog.getByRole('button', { name: 'Stäng inställningar' })).toBeInViewport();
			expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
			await page.screenshot({
				path: testInfo.outputPath(`dialog-${width}-${theme}.png`),
				animations: 'disabled'
			});
			await closeSettings(page);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
			).toBe(true);
			if (width < 1024) await page.getByRole('button', { name: 'Meny', exact: true }).click();
			const navigation =
				width < 1024
					? page.getByRole('dialog', { name: 'Meny', exact: true })
					: page.getByRole('navigation', { name: 'Huvudmeny' }).getByRole('list').first();
			const currentLink = navigation.getByRole('link', { name: 'FAQ', exact: true });
			await expect(currentLink).toBeVisible();
			await expect(currentLink).toHaveAttribute('aria-current', 'page');
			if (theme === 'Mörkt') {
				await expect(currentLink).toHaveCSS('background-color', 'rgb(255, 202, 86)');
				await expect(currentLink).toHaveCSS('color', 'rgb(48, 35, 13)');
			}
			await expect(
				navigation.getByRole('link', { name: 'Utmärkelser', exact: true })
			).toBeVisible();
			if (width < 1024) {
				await page.keyboard.press('Escape');
				await expect(page.getByRole('dialog', { name: 'Meny', exact: true })).not.toBeVisible();
			}
			await page.screenshot({
				path: testInfo.outputPath(`settings-${width}-${theme}.png`),
				animations: 'disabled',
				fullPage: true
			});
		}
	}
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	await page.goto('/about');
	for (const width of [375, 1024, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		for (const theme of ['Ljust', 'Mörkt']) {
			await openSettings(page);
			await page.getByRole('radio', { name: theme, exact: true }).check();
			await closeSettings(page);
			if (width < 1024) await page.getByRole('button', { name: 'Meny', exact: true }).click();
			const logout = page.getByRole('button', { name: 'Logga ut', exact: true });
			await expect(logout).toBeInViewport();
			if (width >= 1024) {
				await page.evaluate(() => document.fonts.ready.then(() => undefined));
				const name = page
					.getByRole('navigation', { name: 'Huvudmeny' })
					.getByText('En Stor Stark Review', { exact: true });
				expect(await name.evaluate((text) => text.scrollWidth <= text.clientWidth)).toBe(true);
			}
			await page.getByRole('link', { name: 'Skapa utkast' }).focus();
			await page.keyboard.press('Tab');
			await expect(logout).toBeFocused();
			expect(await logout.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
			).toBe(true);
			await page.screenshot({
				path: testInfo.outputPath(`settings-reviewer-${width}-${theme}.png`),
				animations: 'disabled'
			});
			if (width < 1024) {
				await page.keyboard.press('Escape');
				await expect(page.getByRole('dialog', { name: 'Meny', exact: true })).not.toBeVisible();
			}
		}
	}
	await page.setViewportSize({ width: 1024, height: 900 });
	await openSettings(page);
	await page.getByRole('checkbox', { name: 'Använd min position' }).focus();
	await page.keyboard.press('Space');
	await expect(page.getByRole('checkbox', { name: 'Använd min position' })).not.toBeChecked();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('radio', { name: 'Mörkt', exact: true })).toBeFocused();
	await closeSettings(page);
	await page.setViewportSize({ width: 375, height: 900 });
	await page.getByRole('button', { name: 'Meny', exact: true }).click();
	await page.getByRole('button', { name: 'Logga ut', exact: true }).click();
	await expect(page).toHaveURL('/');
});

test('disabling location clears a completed review-form position without restarting its watch', async ({
	page
}) => {
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	await page.goto(`/${legacySlug}/edit`);
	await page.getByLabel('Adress', { exact: true }).fill('Okänd inställningsgata');
	const guidance = page.getByRole('region', { name: 'Recenserade barer i närheten' });
	await guidance.getByRole('button', { name: 'Använd min position' }).click();
	await emitGeolocationPosition(page, 57.72, 12.03, 80);
	await expect(guidance.locator('dd').first()).toBeVisible();
	await expect.poll(async () => (await readGeolocationState(page)).clearWatchIds).toContain(73);
	await changeLocationPreference(page, false);
	await expect(guidance.locator('dd')).toHaveCount(0);
	await expect(guidance.getByRole('button', { name: 'Använd min position' })).toBeDisabled();
	await expect(guidance.getByRole('button', { name: 'Inställningar' })).toBeVisible();
	await changeLocationPreference(page, true);
	await expect(guidance.getByRole('button', { name: 'Använd min position' })).toBeEnabled();
	expect(await readGeolocationWatchCount(page)).toBe(1);
});
