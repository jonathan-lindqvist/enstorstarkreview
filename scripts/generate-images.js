// Copies the glass and logo SVGs from assets/glass/output to the web, and renders PNGs only
// where SVG is not supported: the social image and the favicon fallback.
// Run `make -C assets/glass build` first, then `node scripts/generate-images.js`.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const svg = (name) => root(`assets/glass/output/${name}.svg`);
const clear = { r: 0, g: 0, b: 0, alpha: 0 };

// The SVG drawn sharp, centred on a transparent `size` square.
async function png(name, size, path) {
	const source = readFileSync(svg(name));
	const { width, height } = await sharp(source).metadata();
	await sharp(source, { density: (72 * size) / Math.max(width, height) })
		.resize(size, size, { fit: 'contain', background: clear })
		.png({ compressionLevel: 9 })
		.toFile(root(path));
}

mkdirSync(root('static/rating-glass'), { recursive: true });
for (const rating of [1, 2, 3]) {
	copyFileSync(svg(String(rating)), root(`static/rating-glass/${rating}.svg`));
}
copyFileSync(svg('logo'), root('static/logo.svg'));
copyFileSync(svg('3'), root('static/favicon.svg'));
await png('3', 32, 'static/favicon.png');
await png('logo', 512, 'static/logo-social.png');

console.log('Wrote the web images');
