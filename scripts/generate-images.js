// Copies the glass and logo SVGs from assets/glass/output to the web and iOS, and renders PNGs
// only where SVG is not supported: the social image, the favicon fallback and Android.
// Run `make -C assets/glass build` first, then `node scripts/generate-images.js`.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const svg = (name) => root(`assets/glass/output/${name}.svg`);
const ios = 'mobile/ios/Sources/EnStorStark/Resources/Module.xcassets';
const android = 'mobile/android/app/src/main/res/drawable-nodpi';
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
copyFileSync(svg('logo'), root('static/favicon.svg'));
await png('logo', 32, 'static/favicon.png');
await png('logo', 512, 'static/logo-social.png');

copyFileSync(svg('logo'), root(`${ios}/Logo.imageset/logo.svg`));
copyFileSync(svg('3'), root(`${ios}/StampGlass.imageset/stamp-glass.svg`));
copyFileSync(svg('logo'), root('mobile/ios/Darwin/AppIcon.icon/Assets/logo.svg'));

await png('logo', 360, `${android}/logo.png`);
await png('3', 240, `${android}/stamp_glass.png`);

console.log(
	'Wrote the web, iOS and Android images; now run node mobile/ios/scripts/android-icon.mjs'
);
