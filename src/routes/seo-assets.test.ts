import { readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';

it('declares the Swedish document language', () => {
	const template = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
	expect(template).toContain('<html lang="sv"');
});

it('ships a navigation logo smaller than 20 KB', () => {
	const navbar = readFileSync(new URL('../lib/components/Navbar.svelte', import.meta.url), 'utf8');
	const filename = navbar.match(/<img\b[^>]*\bsrc="\/([^"?]+)"/)?.[1];
	expect(filename).toBeTruthy();
	expect(statSync(new URL(`../../static/${filename}`, import.meta.url)).size).toBeLessThan(20000);
});

it('uses the full site logo as the favicon', () => {
	const logo = readFileSync(new URL('../../static/logo.svg', import.meta.url));
	const favicon = readFileSync(new URL('../../static/favicon.svg', import.meta.url));
	expect(favicon.equals(logo)).toBe(true);
});

it('ships the logo, favicon and mugs as self-contained SVG', () => {
	const files = ['logo.svg', 'favicon.svg', ...[1, 2, 3].map((r) => `rating-glass/${r}.svg`)];
	for (const file of files) {
		const svg = readFileSync(new URL(`../../static/${file}`, import.meta.url), 'utf8');
		expect(svg, file).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="/);
		expect(svg, file).not.toMatch(/<script|<image|<text|href="(?!#)/);
	}
});

it.each([1, 2, 3])('keeps stamp %i legible at the 40px card size', async (rating) => {
	const svg = readFileSync(new URL(`../../static/rating-glass/${rating}.svg`, import.meta.url));
	const size = 40;
	const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
	const stamp = await sharp(svg)
		.resize(size, size, { fit: 'contain', background: transparent })
		.png()
		.toBuffer();
	const rgba = await sharp(stamp).ensureAlpha().raw().toBuffer();
	const opaqueColumns = Array.from({ length: size }, (_, x) => x).filter((x) =>
		Array.from({ length: size }, (_, y) => rgba[(y * size + x) * 4 + 3]).some(
			(alpha) => alpha >= 128
		)
	);
	const width = opaqueColumns.at(-1)! - opaqueColumns[0] + 1;
	expect(width).toBeGreaterThanOrEqual(30);
	expect(width).toBeLessThanOrEqual(36);

	// Follow the right silhouette on the lower body, where the beer sits behind the dark outline.
	const row = 28;
	const edge = opaqueColumns.findLast((x) => rgba[(row * size + x) * 4 + 3] >= 128)!;
	for (const [background, expected] of [
		['#211b16', 'light'],
		['#efe3d5', 'dark']
	] as const) {
		const rgb = await sharp(stamp).flatten({ background }).raw().toBuffer();
		const pixels = [edge - 2, edge - 1, edge, edge + 1].map((x) => {
			const offset = (row * size + x) * 3;
			return rgb.subarray(offset, offset + 3);
		});
		if (expected === 'light') {
			expect(Math.max(...pixels.map((pixel) => Math.min(...pixel)))).toBeGreaterThan(145);
		} else {
			expect(Math.min(...pixels.map((pixel) => Math.max(...pixel)))).toBeLessThan(110);
		}
	}
});
