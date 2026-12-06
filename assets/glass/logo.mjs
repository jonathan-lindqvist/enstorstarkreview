// The logo: the full glass, the title arched above it and a banner over its foot.
import { glassLayers, INK, n, PAPER } from './glass.mjs';

const WIDTH = 640;
const HEIGHT = 644;
const ID = 'logo';
const GLASS_AT = { x: 108, y: 100 };
const BANNER_AT = { x: 48, y: 432, scale: 0.85 };
const BACKING_WIDTH = 30;

const TITLE = { text: 'En Stor Stark', size: 64, cx: 320, cy: 574, r: 460, tracking: 0.9 };
// The banner's middle line, in canvas units, follows the curve of its face.
const SUBTITLE = { text: 'Review', size: 62, cx: 320, cy: 1166, r: 653, tracking: 1, weight: 1.6 };

const BANNER_LEFT_TAIL = 'M122 77 Q74 91 22 105 L58 132 L20 170 Q87 173 154 155 L155 88 Z';
const BANNER_RIGHT_TAIL = 'M518 77 Q566 91 618 105 L582 132 L620 170 Q553 173 486 155 L485 88 Z';
const BANNER_FOLDS = 'M108 141 L154 155 L155 111 Z M532 141 L486 155 L485 111 Z';
const BANNER_FACE = 'M94 61 Q320 -7 546 61 L532 141 Q320 79 108 141 Z';

const indent = (lines) => lines.map((line) => `  ${line}`);
// Glyph scales need more than the two decimals of `n()`.
const fine = (value) => String(Math.round(value * 1e5) / 1e5);

// Each glyph centred on its own point of the arc and turned to follow it.
// `tracking` tightens the spacing, since letters fan out above an arc.
function arcGlyphs(font, { text, size, cx, cy, r, tracking }) {
	const scale = size / font.unitsPerEm;
	const glyphs = [...text].map((char) => font.glyph(char));
	const width = glyphs.reduce((sum, glyph) => sum + glyph.advance * scale * tracking, 0);
	let along = -width / 2;
	return glyphs.flatMap((glyph) => {
		const half = (glyph.advance * scale) / 2;
		const angle = (along + half * tracking) / r;
		along += half * 2 * tracking;
		if (!glyph.d) return [];
		const x = cx + r * Math.sin(angle);
		const y = cy - r * Math.cos(angle);
		const transform = [
			`translate(${n(x)} ${n(y)})`,
			`rotate(${n((angle * 180) / Math.PI)})`,
			`translate(${n(-half)} 0)`,
			`scale(${fine(scale)} ${fine(-scale)})`
		].join(' ');
		return [{ transform, d: glyph.d, scale }];
	});
}

// Each distinct outline once, as defs that the glyphs reuse.
function glyphDefs(glyphs) {
	const ids = new Map();
	for (const glyph of glyphs) {
		if (!ids.has(glyph.d)) ids.set(glyph.d, `${ID}-glyph-${ids.size}`);
		glyph.href = ids.get(glyph.d);
	}
	return [...ids].map(([d, id]) => `<path id="${id}" d="${d}"/>`);
}

const glyphPath = (glyph, attributes) =>
	`<use ${attributes ? `${attributes} ` : ''}href="#${glyph.href}" transform="${glyph.transform}"/>`;

const at = ({ x, y, scale }, lines) => [
	`<g transform="translate(${x} ${y})${scale ? ` scale(${scale})` : ''}">`,
	...indent(lines),
	'</g>'
];

/**
 * @param {{ regular: ReturnType<import('./font.mjs').parseFont>, bold: ReturnType<import('./font.mjs').parseFont> }} fonts
 * @returns {string} A complete SVG document ending in a newline.
 */
export function renderLogo({ regular, bold }) {
	const glass = glassLayers({ fill: 1, id: ID });
	const { backing, foamBacking, ...front } = glass;
	const title = arcGlyphs(bold, TITLE);
	const subtitle = arcGlyphs(regular, SUBTITLE);
	const defs = glyphDefs([...title, ...subtitle]);

	const sticker = [
		...at(GLASS_AT, [...backing, ...foamBacking]),
		`<g stroke-width="${n(BACKING_WIDTH / title[0].scale)}">`,
		...indent(title.map((glyph) => glyphPath(glyph))),
		'</g>',
		...at(BANNER_AT, [
			`<path d="${BANNER_LEFT_TAIL}" stroke-width="${n(BACKING_WIDTH / BANNER_AT.scale)}"/>`,
			`<path d="${BANNER_RIGHT_TAIL}" stroke-width="${n(BACKING_WIDTH / BANNER_AT.scale)}"/>`,
			`<path d="${BANNER_FACE}" stroke-width="${n(BACKING_WIDTH / BANNER_AT.scale)}"/>`
		])
	];

	const lines = [
		'<defs>',
		...indent(defs),
		'</defs>',
		`<g class="logo-backing" fill="${PAPER}" stroke="${PAPER}" stroke-linejoin="round">`,
		...indent(sticker),
		'</g>',
		...at(GLASS_AT, Object.values(front).flat()),
		`<g class="title" fill="${INK}">`,
		...indent(title.map((glyph) => glyphPath(glyph, 'class="title-glyph"'))),
		'</g>',
		...at(BANNER_AT, [
			`<g class="banner" stroke="${INK}" stroke-width="9" stroke-linejoin="round">`,
			...indent([
				`<path d="${BANNER_LEFT_TAIL}" fill="#f1e8d5"/>`,
				`<path d="${BANNER_RIGHT_TAIL}" fill="#f1e8d5"/>`,
				`<path d="${BANNER_FOLDS}" fill="#d6c6a4"/>`,
				`<path d="${BANNER_FACE}" fill="#fdf9f0"/>`,
				'<path d="M112 70 Q320 12 528 70" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>'
			]),
			'</g>'
		]),
		`<g class="subtitle" fill="${INK}">`,
		...indent(
			subtitle.map((glyph) =>
				glyphPath(
					glyph,
					`class="banner-glyph" stroke="${INK}" stroke-width="${n(SUBTITLE.weight / glyph.scale)}" stroke-linejoin="round"`
				)
			)
		),
		'</g>'
	];

	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">`,
		...indent(lines),
		'</svg>',
		''
	].join('\n');
}
