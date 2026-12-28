import { expect } from '@playwright/test';
import { fillNewReviewSlug, login, nextWizardStep, rateEveryAspect } from './fixtures/browser';
import {
	bars,
	fixtureImagePath,
	isolatedQuota,
	legacySlug,
	loginRateLimits,
	publisherPassword,
	publisherUsername,
	runId,
	test
} from './fixtures/reviews';

for (const wizard of [false, true]) {
	test(`shows draft upload progress and retries after a lost connection in the ${wizard ? 'wizard' : 'regular form'}`, async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: wizard ? 375 : 1280, height: 812 });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
		const path = '/admin/reviews/create' + (wizard ? '/wizard' : '');
		await page.goto(path);
		await page.locator('#image').setInputFiles(fixtureImagePath);
		if (wizard) await nextWizardStep(page);
		const title = `Uppladdning ${runId}`;
		await page.getByLabel('Barens namn', { exact: true }).fill(title);
		await page.getByLabel('Adress').fill('Testgatan 1');
		if (wizard) await fillNewReviewSlug(page, legacySlug);
		else await page.locator('#slug').fill(legacySlug);
		if (wizard) await nextWizardStep(page);
		await page.getByLabel('Pris för en stor stark').fill('65');
		if (wizard) {
			await nextWizardStep(page);
			await rateEveryAspect(page, 3);
		}
		await page
			.getByLabel(wizard ? 'Recension' : 'Din recension', { exact: wizard })
			.fill('En trevlig kväll.');
		if (wizard) await nextWizardStep(page);

		// Hold only the first transfer so intermediate progress is deterministic even on localhost.
		await page.evaluate(() => {
			const send = XMLHttpRequest.prototype.send;
			XMLHttpRequest.prototype.send = function () {
				XMLHttpRequest.prototype.send = send;
				this.upload.dispatchEvent(
					new ProgressEvent('progress', {
						lengthComputable: true,
						loaded: 68,
						total: 100
					})
				);
				window.addEventListener(
					'finish-upload',
					() => this.upload.dispatchEvent(new ProgressEvent('load')),
					{ once: true }
				);
				window.addEventListener(
					'lose-connection',
					() => this.dispatchEvent(new ProgressEvent('error')),
					{ once: true }
				);
			};
		});
		let posts = 0;
		page.on('request', (request) => {
			if (request.method() === 'POST' && new URL(request.url()).pathname === path) posts++;
		});
		const save = page.getByRole('button', { name: 'Spara utkast' });
		await save.press('Enter');
		const progress = page.getByRole('progressbar', { name: 'Laddar upp bilden' });
		await expect(progress).toHaveAttribute('aria-valuenow', '68');
		await expect(page.getByText('68 %')).toBeVisible();
		await expect(progress).toBeInViewport();
		for (const theme of ['light', 'dark']) {
			await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
			await page.screenshot({ path: testInfo.outputPath(`upload-${theme}.png`) });
		}
		await page.locator('#image').evaluate((input: HTMLInputElement) => input.form!.requestSubmit());
		await expect(progress).toHaveAttribute('aria-valuenow', '68');
		await page.evaluate(() => window.dispatchEvent(new Event('finish-upload')));
		await expect(page.getByText('Bilden är uppladdad. Sparar utkastet…')).toBeInViewport();
		await expect(progress).toHaveCount(0);
		await page.evaluate(() => window.dispatchEvent(new Event('lose-connection')));
		await expect(page.getByRole('alert')).toContainText('försök igen');
		await expect(save).toBeEnabled();
		expect(posts).toBe(0);
		expect(
			await page.locator('#image').evaluate((input: HTMLInputElement) => input.files?.length)
		).toBe(1);
		expect(await bars.findOne({ title })).toBeNull();

		// Retry through the real action with the selected photo and a conflicting slug.
		await save.click();
		await expect(page.getByRole('alert').filter({ hasText: 'Sluggen finns redan' })).toBeVisible();
		await expect(page.locator('#slug')).toBeFocused();
		expect(posts).toBe(1);
		expect(await bars.findOne({ title })).toBeNull();
	});
}

test('focuses the server error when the session expires before saving', async ({ page }) => {
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	await page.goto('/admin/reviews/create');
	const title = `Utloggad ${runId}`;
	await page.locator('#bar-name').fill(title);
	await page.locator('#address').fill('Testgatan 1');
	await page.locator('#beer-price').fill('65');
	await page.locator('#description').fill('En trevlig kväll.');
	await page.locator('#image').setInputFiles(fixtureImagePath);
	await page.context().clearCookies();
	const response = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url() === page.url()
	);
	await page.getByRole('button', { name: 'Spara utkast' }).click();
	expect((await response).status()).toBe(401);
	const alert = page.getByRole('alert').filter({ hasText: 'Du är inte inloggad' });
	await expect(alert).toBeFocused();
	await expect(alert).toBeInViewport();
	expect(await bars.findOne({ title })).toBeNull();
});

test.describe('native draft submission', () => {
	test.use({ javaScriptEnabled: false });
	for (const path of ['/admin/reviews/create', '/admin/reviews/create/wizard']) {
		test(`submits ${path} without scripts`, async ({ page }) => {
			await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
			await page.goto(path);
			await page.locator('#image').setInputFiles(fixtureImagePath);
			await page.locator('#bar-name').fill('Utan skript');
			await page.locator('#authors-section input[name=authors]').first().check();
			await page.locator('#address').fill('Testgatan 1');
			await page.locator('#beer-price').fill('65');
			await page.locator('#description').fill('En trevlig kväll.');
			if (path.endsWith('/wizard')) await fillNewReviewSlug(page, legacySlug);
			else await page.locator('#slug').fill(legacySlug);
			await page.getByRole('button', { name: 'Spara utkast' }).click();
			await expect(
				page.getByRole('alert').filter({ hasText: 'Sluggen finns redan' })
			).toBeVisible();
			await expect(page.getByRole('progressbar')).toHaveCount(0);
		});
	}
});
