// The logo: the full glass, the title arched above it and a banner over its foot.
import { glassLayers, INK, n, PAPER } from './glass.mjs';
import { REVIEW_OUTLINE, TITLE_OUTLINE } from './lettering.mjs';

const WIDTH = 640;
const HEIGHT = 644;
const ID = 'logo';
const GLASS_AT = { x: 108, y: 100 };
const BANNER_LIFT = 6;
const BANNER_AT = { x: 48, y: 432 - BANNER_LIFT, scale: 0.85 };
const BACKING_WIDTH = 30;

const BANNER_LEFT_TAIL = 'M122 77 Q74 91 22 105 L58 132 L20 170 Q87 173 154 155 L155 88 Z';
const BANNER_RIGHT_TAIL = 'M518 77 Q566 91 618 105 L582 132 L620 170 Q553 173 486 155 L485 88 Z';
const BANNER_FOLDS = 'M108 141 L154 155 L155 111 Z M532 141 L486 155 L485 111 Z';
const BANNER_FACE = 'M94 61 Q320 -7 546 61 L532 141 Q320 79 108 141 Z';

const indent = (lines) => lines.map((line) => `  ${line}`);

const at = ({ x, y, scale }, lines) => [
	`<g transform="translate(${x} ${y})${scale ? ` scale(${scale})` : ''}">`,
	...indent(lines),
	'</g>'
];

export function renderLogo() {
	const glass = glassLayers({ fill: 1, id: ID });
	const { backing, foamBacking, ...front } = glass;
	const titleId = `${ID}-title`;

	const sticker = [
		...at(GLASS_AT, [...backing, ...foamBacking]),
		`<use href="#${titleId}" stroke-width="${BACKING_WIDTH}"/>`,
		...at(BANNER_AT, [
			`<path d="${BANNER_LEFT_TAIL}" stroke-width="${n(BACKING_WIDTH / BANNER_AT.scale)}"/>`,
			`<path d="${BANNER_RIGHT_TAIL}" stroke-width="${n(BACKING_WIDTH / BANNER_AT.scale)}"/>`,
			`<path d="${BANNER_FACE}" stroke-width="${n(BACKING_WIDTH / BANNER_AT.scale)}"/>`
		])
	];

	const lines = [
		'<defs>',
		`  <path id="${titleId}" fill-rule="evenodd" d="${TITLE_OUTLINE}"/>`,
		'</defs>',
		`<g class="logo-backing" fill="${PAPER}" stroke="${PAPER}" stroke-linejoin="round">`,
		...indent(sticker),
		'</g>',
		...at(GLASS_AT, Object.values(front).flat()),
		`<use class="title" href="#${titleId}" fill="${INK}"/>`,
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
		`<path class="subtitle" fill="${INK}" fill-rule="evenodd" transform="translate(0 ${-BANNER_LIFT})" d="${REVIEW_OUTLINE}"/>`
	];

	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">`,
		...indent(lines),
		'</svg>',
		''
	].join('\n');
}
