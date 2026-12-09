// Shares the iOS launcher artwork. Android launchers mask adaptive icons to different
// shapes, so the logo is scaled to fit the safe zone. The monochrome layer (themed icons,
// Android 13+) uses the logo's dark outlines as line art.
import sharp from 'sharp';

// Adaptive layers are 108 dp; legacy icons are 48 dp.
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const MASTER = 1024;
// Radius, as a fraction of the 108 dp canvas, that the farthest logo pixel may reach. Android
// guarantees a 66 dp circle (0.306); the circular mask shows 72 dp (0.333). Only the tips of the
// ribbon come near this edge.
const LOGO_RADIUS = 0.32;
// Pixels darker than this (0–255 luminance) count as outline for the monochrome layer.
const OUTLINE_LUMINANCE = 90;

const gradient = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${MASTER}" height="${MASTER}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2c2926"/>
      <stop offset="1" stop-color="#080808"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
</svg>`);

/** The farthest opaque logo pixel from the image centre, in pixels. */
const logoRadius = async (logo) => {
	const { data, info } = await sharp(logo)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const cx = info.width / 2;
	const cy = info.height / 2;
	let max = 0;
	for (let y = 0; y < info.height; y++) {
		for (let x = 0; x < info.width; x++) {
			if (data[(y * info.width + x) * 4 + 3] > 24) {
				max = Math.max(max, Math.hypot(x + 0.5 - cx, y + 0.5 - cy));
			}
		}
	}
	return max;
};

/** Scales the logo so its farthest pixel lands on LOGO_RADIUS, centred on a MASTER canvas. */
const placedLogo = async (logo) => {
	const scale = (LOGO_RADIUS * MASTER) / (await logoRadius(logo));
	const size = Math.round(MASTER * scale);
	const resized = await sharp(logo).resize(size, size).png().toBuffer();
	const offset = Math.round((MASTER - size) / 2);
	return sharp({
		create: {
			width: MASTER,
			height: MASTER,
			channels: 4,
			background: { r: 0, g: 0, b: 0, alpha: 0 }
		}
	})
		.composite([{ input: resized, left: offset, top: offset }])
		.png()
		.toBuffer();
};

/** A soft, slightly lowered shadow from the logo's alpha, like iOS's neutral shadow at 50%. */
const shadowOf = async (logo) => {
	const alpha = await sharp(logo).extractChannel('alpha').toBuffer();
	const black = await sharp({
		create: { width: MASTER, height: MASTER, channels: 3, background: { r: 0, g: 0, b: 0 } }
	})
		.joinChannel(alpha)
		.png()
		.toBuffer();
	const { data, info } = await sharp(black)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i] * 0.5);
	const faded = await sharp(data, { raw: info }).png().toBuffer();
	const blurred = await sharp(faded)
		.blur(MASTER * 0.012)
		.png()
		.toBuffer();
	return sharp({
		create: {
			width: MASTER,
			height: MASTER,
			channels: 4,
			background: { r: 0, g: 0, b: 0, alpha: 0 }
		}
	})
		.composite([{ input: blurred, left: 0, top: Math.round(MASTER * 0.012) }])
		.png()
		.toBuffer();
};

/** White line art: the logo's dark outline pixels, everything else transparent. */
const monochromeOf = async (logo) => {
	const { data, info } = await sharp(logo)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const out = Buffer.alloc(data.length);
	for (let i = 0; i < data.length; i += 4) {
		const luminance = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
		const outline = Math.max(0, Math.min(1, (OUTLINE_LUMINANCE + 30 - luminance) / 60));
		out[i] = out[i + 1] = out[i + 2] = 255;
		out[i + 3] = Math.round(outline * data[i + 3]);
	}
	return sharp(out, { raw: info }).png().toBuffer();
};

const onIconCanvas = async (logo, x, y) => {
	const { width, height } = await sharp(logo).metadata();
	return sharp({
		create: {
			width: MASTER,
			height: MASTER,
			channels: 4,
			background: { r: 0, g: 0, b: 0, alpha: 0 }
		}
	})
		.composite([
			{
				input: logo,
				left: Math.round((MASTER - width) / 2) + x,
				top: Math.round((MASTER - height) / 2) + y
			}
		])
		.png()
		.toBuffer();
};

export async function renderAndroidIcons({ logo, glow, position, writeAsset }) {
	const { scale = 1, 'translation-in-points': [x, y] = [0, 0] } = position;
	const { width, height } = await sharp(logo).metadata();
	const drawn = await sharp(logo, { density: 72 * scale })
		.resize(Math.round(width * scale), Math.round(height * scale))
		.png()
		.toBuffer();
	const centred = await onIconCanvas(drawn, 0, 0);
	const adaptive = await placedLogo(centred);
	const square = x || y ? await onIconCanvas(drawn, Math.round(x), Math.round(y)) : centred;

	const { data, info } = await sharp(glow)
		.resize(MASTER, MASTER)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i] * 0.6);
	const fadedGlow = await sharp(data, { raw: info }).png().toBuffer();
	const background = await sharp(gradient)
		.composite([{ input: fadedGlow }])
		.png()
		.toBuffer();
	const foreground = await sharp(await shadowOf(adaptive))
		.composite([{ input: adaptive }])
		.png()
		.toBuffer();
	const monochrome = await monochromeOf(adaptive);
	// Legacy launchers and the Play Store use the flattened iOS placement.
	const flattened = await sharp(background)
		.composite([{ input: await shadowOf(square) }, { input: square }])
		.png()
		.toBuffer();

	const write = async (path, input, size) => {
		const png = await sharp(input).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
		await writeAsset(`mobile/android/${path}`, png);
	};
	for (const [density, factor] of Object.entries(densities)) {
		const dir = `app/src/main/res/mipmap-${density}`;
		await write(`${dir}/ic_launcher_background.png`, background, 108 * factor);
		await write(`${dir}/ic_launcher_foreground.png`, foreground, 108 * factor);
		await write(`${dir}/ic_launcher_monochrome.png`, monochrome, 108 * factor);
		await write(`${dir}/ic_launcher.png`, flattened, 48 * factor);
	}
	await write('play-store-icon.png', flattened, 512);
}
