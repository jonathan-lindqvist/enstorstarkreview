// The glass drawing, from reference/glass-full.svg. Pure: the same options always give the same bytes.
// The glass layers never depend on the fill, so every fill level has exactly the same glass.
// - Format computed numbers with `n()`, so floating point never leaks into the output.
// - No text or fonts, no dates, no randomness, no environment lookups.
// - Prefix every id with the caller's `id`, so several glasses can share one HTML page.

const WIDTH = 360;
const HEIGHT = 480;

// The liquid fills this box from the bottom; at fill 1 it reaches the rim.
const LIQUID = { x: 110, top: 114, width: 204, bottom: 453 };

const INK = '#191411';
const PAPER = '#fffdf8';
const BEER = '#ffbe24';
const BEER_SHADE = '#dc8a10';
const FOAM = '#fff0bf';
const BEER_THROUGH_GLASS = '#ffe1a0';

const HANDLE_SHAPE =
	'M118 165 C59 153 29 179 28 250 C26 328 35 359 70 371 C85 376 103 377 119 371 L115 343 C99 348 86 345 77 339 C64 330 61 306 61 254 C62 204 75 188 113 198 Z';
const GLASS_SHAPE = 'M110 114 H314 V415 C314 439 282 453 212 453 C142 453 110 439 110 415 Z';
const FOAM_SHAPE =
	'M107 137 C91 132 89 114 96 99 C96 68 129 38 181 57 C211 27 255 27 281 55 C309 47 331 65 328 95 C338 108 335 125 322 133 C312 139 291 136 277 139 C263 142 267 153 268 162 C271 179 254 192 240 182 C228 173 218 168 215 178 C213 184 223 188 224 202 C225 209 220 213 213 213 C198 214 200 239 195 251 C191 267 180 275 168 266 C155 258 158 235 157 218 L155 161 C154 143 141 146 107 137 Z';

// The foam head for partial fills, drawn with y 0 at the liquid surface and moved there whole.
// Soft cream with round tops and no ink outline, and a darker band where it meets the beer.
// It overhangs the glass sides, and the interior clip trims it.
const HEAD_SHAPE =
	'M100 28 L100 0 C110 -14 132 -16 142 -4 C152 -18 180 -18 190 -4 C200 -16 226 -16 236 -4 C246 -18 274 -18 284 -4 C294 -14 316 -14 324 0 L324 28 Z';
const HEAD_SHADE = 'M100 18 C150 24 180 14 212 20 C250 26 280 14 324 18 L324 30 L100 30 Z';
const FOAM_SHADE = '#f2d58c';

/** Rounds to two decimals and drops trailing zeros and negative zero. */
export function n(value) {
	const rounded = Math.round(value * 100) / 100;
	return String(Object.is(rounded, -0) ? 0 : rounded);
}

const group = (attributes, children) => [
	`<g ${attributes}>`,
	...children.map((c) => `  ${c}`),
	'</g>'
];
const indent = (lines) => lines.map((line) => `  ${line}`);

/** The sticker-style white outline behind the glass. */
function backing() {
	return group(
		`class="glass-backing" fill="${PAPER}" stroke="${PAPER}" stroke-width="27" stroke-linejoin="round"`,
		[`<path d="${HANDLE_SHAPE}"/>`, `<path d="${GLASS_SHAPE}"/>`]
	);
}

/** The handle as clear glass; the beer tint goes on top of it, the outline over both. */
function handle() {
	return [`<path class="handle" d="${HANDLE_SHAPE}" fill="${PAPER}"/>`];
}

/** The beer seen through the handle: the whole handle is tinted only when the glass is full. */
function handleTint() {
	return [`<path class="handle-tint" d="${HANDLE_SHAPE}" fill="${BEER_THROUGH_GLASS}"/>`];
}

function handleFront() {
	return [
		`<path class="handle-front" d="${HANDLE_SHAPE}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>`
	];
}

/** The empty inside of the glass, drawn under the liquid. */
function body() {
	return [`<path class="glass-body" d="${GLASS_SHAPE}" fill="${PAPER}"/>`];
}

/** The ink lines inside the glass and the top of its base, drawn over the foam head. */
function details() {
	return group(`class="glass-details" fill="none" stroke="${INK}" stroke-linecap="round"`, [
		'<path d="M155 306 V396 M242 269 V396" stroke-width="6"/>',
		'<path d="M110 415 Q212 439 314 415" stroke-width="7"/>'
	]);
}

function outline() {
	return [
		`<path class="glass-outline" d="${GLASS_SHAPE}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>`
	];
}

/** The white glints on the glass and the handle, only on a full glass. */
function shine() {
	return group(`class="shine" fill="none" stroke-linecap="round"`, [
		'<path d="M289 153 V402" stroke="#fff0ad" stroke-width="7"/>',
		'<path d="M100 178 C63 173 45 197 44 252 C43 304 49 335 60 345" stroke="#fff9dc" stroke-width="6"/>'
	]);
}

function liquidTop(fill) {
	return LIQUID.bottom - (LIQUID.bottom - LIQUID.top) * fill;
}

function liquid(id) {
	return group(`class="liquid" clip-path="url(#${id}-interior)"`, [
		...group(`clip-path="url(#${id}-level)"`, [
			`<path d="${GLASS_SHAPE}" fill="${BEER}"/>`,
			`<path d="M115 132 L143 141 V408 Q143 431 171 445 Q115 436 115 415 Z" fill="${BEER_SHADE}"/>`
		])
	]);
}

function foamHead(fill, id) {
	return group(`class="foam-head" clip-path="url(#${id}-interior)"`, [
		...group(`transform="translate(0 ${n(liquidTop(fill))})"`, [
			`<path d="${HEAD_SHAPE}" fill="${FOAM}"/>`,
			`<path d="${HEAD_SHADE}" fill="${FOAM_SHADE}"/>`
		])
	]);
}

function foamBacking() {
	return group(
		`class="foam-backing" fill="${PAPER}" stroke="${PAPER}" stroke-width="27" stroke-linejoin="round"`,
		[`<path d="${FOAM_SHAPE}"/>`]
	);
}

function foamOverflow() {
	return group(`class="foam-overflow" stroke="${INK}" stroke-width="9" stroke-linejoin="round"`, [
		`<path d="${FOAM_SHAPE}" fill="${FOAM}"/>`,
		'<path d="M112 92 C125 67 153 62 180 72 M193 66 C211 48 247 45 265 60" fill="none" stroke="#fffaf0" stroke-width="7" stroke-linecap="round"/>'
	]);
}

function defs(fill, id) {
	const top = liquidTop(fill);
	return [
		'<defs>',
		...indent([
			`<clipPath id="${id}-interior">`,
			`  <path d="${GLASS_SHAPE}"/>`,
			'</clipPath>',
			`<clipPath id="${id}-level">`,
			`  <rect x="${n(LIQUID.x)}" y="${n(top)}" width="${n(LIQUID.width)}" height="${n(LIQUID.bottom - top)}"/>`,
			'</clipPath>'
		]),
		'</defs>'
	];
}

function check({ fill, id }) {
	if (!(fill >= 0 && fill <= 1)) throw new RangeError(`fill must be 0-1, got ${fill}`);
	if (!/^[a-z][a-z0-9-]*$/.test(id))
		throw new TypeError(`id must match [a-z][a-z0-9-]*, got ${id}`);
}

/**
 * Every layer, bottom to top, as lines of SVG. Empty layers are empty arrays.
 * The glass layers (backing, handle, handleFront, body, details, outline) are the same at every fill.
 * @param {{ fill: number, id: string }} options fill 0-1; id prefixes every SVG id
 */
export function glassLayers({ fill, id }) {
	check({ fill, id });
	const full = fill === 1;
	return {
		defs: fill > 0 ? defs(fill, id) : [],
		backing: backing(),
		foamBacking: full ? foamBacking() : [],
		handle: handle(),
		handleTint: full ? handleTint() : [],
		handleFront: handleFront(),
		body: body(),
		liquid: fill > 0 ? liquid(id) : [],
		foamHead: fill > 0 && !full ? foamHead(fill, id) : [],
		details: details(),
		outline: outline(),
		shine: full ? shine() : [],
		foamOverflow: full ? foamOverflow() : []
	};
}

/**
 * @param {{ fill: number, id: string }} options
 * @returns {string} A complete SVG document ending in a newline.
 */
export function renderGlass(options) {
	const layers = glassLayers(options);
	const lines = Object.values(layers).flat();
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">`,
		...indent(lines),
		'</svg>',
		''
	].join('\n');
}
