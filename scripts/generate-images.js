// Renders the glass and logo SVGs from assets/glass-svg/output to every app image.
// Run `make -C assets/glass-svg build` first, then `node scripts/generate-images.js`.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const svg = (name) => readFileSync(root(`assets/glass-svg/output/${name}.svg`));
const ios = 'mobile/ios/Sources/EnStorStark/Resources/Module.xcassets';
const android = 'mobile/android/app/src/main/res/drawable-nodpi';
const clear = { r: 0, g: 0, b: 0, alpha: 0 };

// The SVG drawn sharp at `content` pixels on a transparent `size` square.
async function square(name, size, content = size) {
	const source = svg(name);
	const { width, height } = await sharp(source).metadata();
	const density = (72 * content) / Math.max(width, height);
	const drawn = await sharp(source, { density })
		.resize(content, content, { fit: 'contain', background: clear })
		.png()
		.toBuffer();
	const margin = Math.floor((size - content) / 2);
	return sharp(drawn).extend({
		top: margin,
		bottom: size - content - margin,
		left: margin,
		right: size - content - margin,
		background: clear
	});
}

const png = async (name, size, path, content) =>
	(await square(name, size, content)).png({ compressionLevel: 9 }).toFile(root(path));

for (const rating of [0, 1, 2, 3]) {
	await png(String(rating), 768, `static/rating-glass/${rating}.png`);
}
for (const rating of [1, 2, 3]) {
	for (const width of [128, 256, 512, 768]) {
		await sharp(root(`static/rating-glass/${rating}.png`))
			.resize({ width })
			.webp({ lossless: true })
			.toFile(root(`static/rating-glass/${rating}-${width}.webp`));
	}
}

await png('logo', 1254, 'static/logo.png');
await png('logo', 512, 'static/logo-social.png');
await (await square('logo', 128)).webp({ lossless: true }).toFile(root('static/logo-128.webp'));
await png('3', 32, 'static/favicon.png');

await png('logo', 360, `${ios}/Logo.imageset/logo.png`);
await png('3', 240, `${ios}/StampGlass.imageset/stamp-glass.png`);
await png('logo', 360, `${android}/logo.png`);
await png('3', 240, `${android}/stamp_glass.png`);
// The app icon keeps a margin around the logo; android-icon.mjs builds Android's from it.
await png('logo', 1024, 'mobile/ios/Darwin/AppIcon.icon/Assets/logo.png', 800);

console.log(
	'Wrote the web, iOS and Android images; now run node mobile/ios/scripts/android-icon.mjs'
);
