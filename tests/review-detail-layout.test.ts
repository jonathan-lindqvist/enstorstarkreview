import { expect } from '@playwright/test';
import { expectSquare } from './fixtures/browser';
import { legacySlug, legacyTitle, test } from './fixtures/reviews';

for (const width of [375, 820, 1440]) {
	test(`keeps detail ratings in aligned rows at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(`/${legacySlug}`);
		const photo = page.getByRole('img', { name: legacyTitle, exact: true });
		await expectSquare(photo);
		await page.evaluate(() => document.fonts.ready);

		const rows = page
			.locator('article section')
			.filter({
				has: page.getByRole('heading', { name: 'Betygsfördelning' })
			})
			.getByRole('listitem');
		await expect(rows).toHaveCount(8);
		const bounds = await rows.evaluateAll((items) =>
			items.map((item) => {
				const label = item.firstElementChild!.getBoundingClientRect();
				const scale = item.querySelector('[aria-hidden="true"]')!.getBoundingClientRect();
				const score = item.lastElementChild!.getBoundingClientRect();
				return { label, scale, score };
			})
		);
		for (const { label, scale, score } of bounds) {
			expect(label.right).toBeLessThanOrEqual(scale.left);
			expect(scale.right).toBeLessThanOrEqual(score.left);
			expect(scale.left).toBe(bounds[0].scale.left);
			expect(scale.top).toBeGreaterThanOrEqual(Math.max(label.top, score.top));
			expect(scale.bottom).toBeLessThanOrEqual(Math.min(label.bottom, score.bottom));
		}

		const image = (await photo.boundingBox())!;
		const review = (await page.getByTestId('review-description').boundingBox())!;
		if (width >= 1024) {
			expect(review.x + review.width).toBeLessThan(image.x);
			expect(review.y).toBeLessThan(image.y + image.height);
		} else {
			expect(image.y + image.height).toBeLessThan(review.y);
		}
	});
}
