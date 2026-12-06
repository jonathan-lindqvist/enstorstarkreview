// The glass drawing. The glass layers never depend on the fill.

const WIDTH = 360;
const HEIGHT = 480;

const LIQUID = { x: 110, top: 114, width: 204, bottom: 416 };

export const INK = '#191411';
export const PAPER = '#fffdf8';
const BEER = '#ffbe24';
const BEER_SHADE = '#dc8a10';
const FOAM = '#fff0bf';
const BEER_THROUGH_GLASS = '#ffe1a0';

const HANDLE_SHAPE =
	'M118 165 C59 153 29 179 28 250 C26 328 35 359 70 371 C85 376 103 377 119 371 L115 343 C99 348 86 345 77 339 C64 330 61 306 61 254 C62 204 75 188 113 198 Z';
const GLASS_SHAPE =
	'M106 117 C107 101 316 99 318 116 Q318 124 314 128 V415 C314 439 282 453 212 453 C142 453 110 439 110 415 V128 Q106 124 106 117 Z';
const RIM_FRONT = 'M106 117 C108 136 316 138 318 116';
const RIM_INSIDE = 'M120 116 C121 107 304 105 305 115 C305 126 121 128 120 116 Z';
const RIM_INSIDE_FILL = '#efe8d9';
// The liquid sits on a curved floor; the solid glass foot is below it.
const FLOOR = { side: 405, middle: 416 };
const FOOT = 'M118 412 Q212 434 306 412 Q306 438 212 444 Q118 438 118 412 Z';
// Panel angles around the front of the glass, in degrees.
const PANEL_ANGLES = [-48, -24, 0, 24, 48];
const FOAM_SHAPE =
	'M107 137 C91 132 89 114 96 99 C96 68 129 38 181 57 C211 27 255 27 281 55 C309 47 331 65 328 95 C338 108 335 125 322 133 C312 139 291 136 277 139 C263 142 267 153 268 162 C271 179 254 192 240 182 C228 173 218 168 215 178 C213 184 223 188 224 202 C225 209 220 213 213 213 C198 214 200 239 195 251 C191 267 180 275 168 266 C155 258 158 235 157 218 L155 161 C154 143 141 146 107 137 Z';

// Partial-fill foam in perspective like the rim, y 0 at the front of the liquid surface.
const HEAD = { cx: 212, rx: 104, ry: 17, height: 14, band: 6 };
const HEAD_BUMPS = [
	0.02, -0.03, 0.03, -0.02, 0.04, -0.03, 0.02, -0.04, 0.03, -0.02, 0.03, -0.03, 0.02, -0.02, 0.04,
	-0.03
];
const HEAD_LUMPS = [5, 3, 6, 4, 6, 3, 5, 4];
// Small bubbles scattered by a fixed seed, thinning out towards the floor.
const BUBBLES = (() => {
	let seed = 7;
	const random = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	return Array.from({ length: 46 }, () => [
		n(118 + random() * 188),
		n(132 + random() ** 1.7 * 268),
		n(0.9 + random() * 1.4)
	]);
})();
const BUBBLE = '#ffd98a';
// Pores in the overflowing foam as [x, y, rx, ry].
const FOAM_PORES = [
	[124, 116, 4, 3],
	[146, 100, 3, 2.5],
	[172, 121, 5, 3.5],
	[204, 92, 3.5, 3],
	[231, 114, 4.5, 3],
	[262, 92, 3, 2.5],
	[291, 113, 5, 3.5],
	[313, 96, 3, 2.5],
	[248, 132, 3, 2],
	[180, 182, 3.5, 3],
	[171, 236, 3, 2.5],
	[238, 158, 3, 2.5],
	[205, 199, 2.5, 2]
];
const FOAM_PORE = '#f4dc9e';
const FOAM_SIDE = '#fbe3a0';
const FOAM_SHADE = '#f2d58c';
const FOAM_TOP = '#fffaea';
const FOAM_TOP_SHADE = '#f6e2a6';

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

function backing() {
	return group(
		`class="glass-backing" fill="${PAPER}" stroke="${PAPER}" stroke-width="27" stroke-linejoin="round"`,
		[`<path d="${HANDLE_SHAPE}"/>`, `<path d="${GLASS_SHAPE}"/>`]
	);
}

function handle() {
	return [`<path class="handle" d="${HANDLE_SHAPE}" fill="${PAPER}"/>`];
}

function handleTint() {
	return [`<path class="handle-tint" d="${HANDLE_SHAPE}" fill="${BEER_THROUGH_GLASS}"/>`];
}

function handleFront() {
	return [
		`<path class="handle-front" d="${HANDLE_SHAPE}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>`
	];
}

function body() {
	return [`<path class="glass-body" d="${GLASS_SHAPE}" fill="${PAPER}"/>`];
}

// The front halves of the rim and floor ellipses, so the panels follow the 3D shape.
function rimFront(x) {
	return 117 + 15 * Math.sqrt(1 - ((x - 212) / 106) ** 2);
}

function floorFront(x) {
	const { side, middle } = FLOOR;
	return side + (middle - side) * (1 - ((x - 212) / 102) ** 2);
}

// A tapered stroke, 3 wide at its middle, from under the rim to the floor.
function panelPath(angle) {
	const x = 212 + 102 * Math.sin((angle * Math.PI) / 180);
	const top = rimFront(x) + 14;
	const bottom = floorFront(x) - 14;
	const y1 = top + (bottom - top) / 3;
	const y2 = top + ((bottom - top) * 2) / 3;
	return [
		`M${n(x)} ${n(top)}`,
		`C${n(x + 3)} ${n(y1)} ${n(x + 3)} ${n(y2)} ${n(x)} ${n(bottom)}`,
		`C${n(x - 3)} ${n(y2)} ${n(x - 3)} ${n(y1)} ${n(x)} ${n(top)} Z`
	].join(' ');
}

// The front of the floor ellipse, from the right wall back to the left.
function floorEdge() {
	const { side, middle } = FLOOR;
	return `V${side} Q212 ${2 * middle - side} ${LIQUID.x} ${side}`;
}

function floorPath() {
	const { side, middle } = FLOOR;
	return `M114 ${side} Q212 ${2 * middle - side} 310 ${side}`;
}

function details() {
	return group(`class="glass-details" fill="none" stroke="${INK}" stroke-linecap="round"`, [
		`<path class="foot" d="${FOOT}" fill="${RIM_INSIDE_FILL}" stroke="none"/>`,
		`<path class="floor" d="${floorPath()}" stroke-width="4"/>`,
		`<path class="rim" d="${RIM_FRONT}" stroke-width="7"/>`,
		`<path class="rim-inside" d="${RIM_INSIDE}" fill="${RIM_INSIDE_FILL}" stroke-width="4"/>`,
		...PANEL_ANGLES.map(
			(angle) => `<path class="panel" d="${panelPath(angle)}" fill="${INK}" stroke="none"/>`
		)
	]);
}

function outline() {
	return [
		`<path class="glass-outline" d="${GLASS_SHAPE}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>`
	];
}

function shine() {
	return [
		'<path class="shine" d="M100 178 C63 173 45 197 44 252 C43 304 49 335 60 345" fill="none" stroke="#fff9dc" stroke-width="6" stroke-linecap="round"/>'
	];
}

function liquidTop(fill) {
	return LIQUID.bottom - (LIQUID.bottom - LIQUID.top) * fill;
}

function liquid(id) {
	return group(`class="liquid" clip-path="url(#${id}-interior)"`, [
		...group(`clip-path="url(#${id}-level)"`, [
			`<path d="${GLASS_SHAPE}" fill="${BEER}"/>`,
			`<path d="M115 132 L143 141 V408 Q143 431 171 445 Q115 436 115 415 Z" fill="${BEER_SHADE}"/>`,
			...group(
				`class="bubbles" fill="${BUBBLE}"`,
				BUBBLES.map(([x, y, r]) => `<circle class="bubble" cx="${x}" cy="${y}" r="${r}"/>`)
			)
		])
	]);
}

// An uneven ellipse through quadratic curves, like the rim.
function foamTop() {
	const { cx, rx, ry, height } = HEAD;
	const points = HEAD_BUMPS.map((bump, i) => {
		const a = (i / HEAD_BUMPS.length) * 2 * Math.PI;
		return [cx + Math.cos(a) * rx * (1 + bump / 3), -height + Math.sin(a) * ry * (1 + bump * 2)];
	});
	const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
	const start = mid(points.at(-1), points[0]);
	const curves = points.map((p, i) => {
		const m = mid(p, points[(i + 1) % points.length]);
		return `Q${n(p[0])} ${n(p[1])} ${n(m[0])} ${n(m[1])}`;
	});
	return `M${n(start[0])} ${n(start[1])} ${curves.join(' ')} Z`;
}

// The lumpy front half of the ellipse at depth y, left to right.
function frontEdge(y) {
	const { cx, rx, ry } = HEAD;
	const at = (t, lift = 0) => {
		const a = Math.PI - t * Math.PI;
		return `${n(cx + Math.cos(a) * rx)} ${n(y + Math.sin(a) * ry + lift)}`;
	};
	const k = HEAD_LUMPS.length;
	const curves = HEAD_LUMPS.map((lump, i) => `Q${at((i + 0.5) / k, lump)} ${at((i + 1) / k)}`);
	return `M${at(0)} ${curves.join(' ')}`;
}

function foamSide() {
	const { cx, rx, height } = HEAD;
	return `M${cx - rx} ${-height} L${frontEdge(0).slice(1)} L${cx + rx} ${-height} Z`;
}

function foamHead(fill, id) {
	const { cx, rx, ry, height } = HEAD;
	return group(`class="foam-head" clip-path="url(#${id}-interior)"`, [
		...group(`transform="translate(0 ${n(liquidTop(fill))})"`, [
			`<path class="foam-side" d="${foamSide()}" fill="${FOAM_SIDE}"/>`,
			`<path class="foam-band" d="${foamSide()}" fill="${FOAM_SHADE}" clip-path="url(#${id}-foam-band)"/>`,
			`<path class="foam-top" d="${foamTop()}" fill="${FOAM_TOP}"/>`,
			`<ellipse class="foam-top-shade" cx="${cx}" cy="${n(-height - ry * 0.9)}" rx="${n(rx * 1.2)}" ry="${ry}" fill="${FOAM_TOP_SHADE}" clip-path="url(#${id}-foam-top)"/>`
		])
	]);
}

function foamDefs(id) {
	const { cx, rx, band } = HEAD;
	return [
		`<clipPath id="${id}-foam-band">`,
		`  <path d="${frontEdge(-band)} L${cx + rx + 10} 40 L${cx - rx - 10} 40 Z"/>`,
		'</clipPath>',
		`<clipPath id="${id}-foam-top">`,
		`  <path d="${foamTop()}"/>`,
		'</clipPath>'
	];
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
		...group(
			`class="foam-pores" fill="${FOAM_PORE}" stroke="none"`,
			FOAM_PORES.map(
				([x, y, rx, ry]) => `<ellipse class="foam-pore" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`
			)
		),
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
			`  <path d="M${n(LIQUID.x)} ${n(top)} H${n(LIQUID.x + LIQUID.width)} ${floorEdge()} Z"/>`,
			'</clipPath>',
			...(fill < 1 ? foamDefs(id) : [])
		]),
		'</defs>'
	];
}

function check({ fill, id }) {
	if (!(fill >= 0 && fill <= 1)) throw new RangeError(`fill must be 0-1, got ${fill}`);
	if (!/^[a-z][a-z0-9-]*$/.test(id))
		throw new TypeError(`id must match [a-z][a-z0-9-]*, got ${id}`);
}

// Layers bottom to top; empty layers are [].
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

// The rating glasses, without the sticker border the logo uses.
export function renderGlass(options) {
	const { backing: _backing, foamBacking: _foamBacking, ...layers } = glassLayers(options);
	const lines = Object.values(layers).flat();
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">`,
		...indent(lines),
		'</svg>',
		''
	].join('\n');
}
