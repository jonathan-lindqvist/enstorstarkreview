import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { renderAndroidIcons } from '../assets/glass/android-icon.mjs';
import { renderGlass, renderRatingStamp } from '../assets/glass/glass.mjs';
import { renderLogo } from '../assets/glass/logo.mjs';
import { variants } from '../assets/glass/variants.mjs';

const ios = 'mobile/ios/Sources/EnStorStark/Resources/Module.xcassets';
const icon = 'mobile/ios/Darwin/AppIcon.icon';
const android = 'mobile/android/app/src/main/res/drawable-nodpi';
const clear = { r: 0, g: 0, b: 0, alpha: 0 };

async function squarePng(svg, size) {
	const { width, height } = await sharp(svg).metadata();
	return sharp(svg, { density: (72 * size) / Math.max(width, height) })
		.resize(size, size, { fit: 'contain', background: clear })
		.png({ compressionLevel: 9 })
		.toBuffer();
}

async function generate(root, output) {
	const paths = [];
	const writeAsset = async (path, data) => {
		const destination = join(output, path);
		await mkdir(dirname(destination), { recursive: true });
		await writeFile(destination, data);
		paths.push(path);
	};
	const logo = Buffer.from(renderLogo());
	const nativeStamp = Buffer.from(renderGlass({ fill: 1, id: 'glass-3' }));
	for (const { name, fill } of variants) {
		await writeAsset(
			`static/rating-glass/${name}.svg`,
			renderRatingStamp({ fill, id: `glass-${name}` })
		);
	}
	await writeAsset('static/logo.svg', logo);
	await writeAsset('static/favicon.svg', logo);
	await writeAsset('static/favicon.png', await squarePng(logo, 32));
	await writeAsset('static/logo-social.png', await squarePng(logo, 512));
	await writeAsset(`${ios}/Logo.imageset/logo.svg`, logo);
	await writeAsset(`${ios}/StampGlass.imageset/stamp-glass.svg`, nativeStamp);
	await writeAsset(`${icon}/Assets/logo.svg`, logo);
	await writeAsset(`${android}/logo.png`, await squarePng(logo, 360));
	await writeAsset(`${android}/stamp_glass.png`, await squarePng(nativeStamp, 240));

	const layout = JSON.parse(await readFile(join(root, icon, 'icon.json'), 'utf8'));
	const logoLayer = layout.groups
		.flatMap(({ layers }) => layers)
		.find((layer) => layer['image-name'] === 'logo.svg');
	if (!logoLayer) throw new Error('The launcher icon configuration must include a logo.svg layer.');
	await renderAndroidIcons({
		logo,
		glow: await readFile(join(root, icon, 'Assets/glow.png')),
		position: logoLayer.position ?? {},
		writeAsset
	});
	return paths;
}

async function matches(source, destination) {
	const generated = await readFile(source);
	try {
		return generated.equals(await readFile(destination));
	} catch (error) {
		if (error.code === 'ENOENT') return false;
		throw error;
	}
}

const args = process.argv.slice(2);
const check = args.length === 1 && args[0] === '--check';
if (args.length && !check) throw new Error('Usage: node scripts/generate-images.js [--check]');

const root = process.cwd();
const output = await mkdtemp(join(tmpdir(), 'enstorstark-glass-'));
try {
	const paths = await generate(root, output);
	const drift = [];
	for (const path of paths) {
		const source = join(output, path);
		const destination = join(root, path);
		if (await matches(source, destination)) continue;
		if (check) {
			drift.push(path);
		} else {
			await mkdir(dirname(destination), { recursive: true });
			await copyFile(source, destination);
		}
	}
	if (drift.length) {
		console.error(
			`Missing or stale glass images:\n${drift.join('\n')}\nRun make -C assets/glass build.`
		);
		process.exitCode = 1;
	} else {
		console.log(`${check ? 'Verified' : 'Generated'} ${paths.length} glass images.`);
	}
} finally {
	await rm(output, { recursive: true, force: true });
}
