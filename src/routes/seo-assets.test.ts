import { readFileSync, statSync } from 'node:fs';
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
