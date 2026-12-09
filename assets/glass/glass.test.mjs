import assert from 'node:assert/strict';
import { test } from 'node:test';
import { glassLayers, renderGlass } from './glass.mjs';

const fills = [0, 0.1, 1 / 3, 0.5, 2 / 3, 0.99, 1];

test('the glass geometry is byte-identical at every fill level', () => {
	const [first, ...rest] = fills.map((fill) => glassLayers({ fill, id: 'g' }));
	for (const layers of rest) {
		assert.deepEqual(layers.backing, first.backing);
		assert.deepEqual(layers.handle, first.handle);
		assert.deepEqual(layers.handleFront, first.handleFront);
		assert.deepEqual(layers.body, first.body);
		const shape = (details) => details.join('\n').replace(/fill="#[a-f0-9]+"/g, '');
		assert.equal(shape(layers.details), shape(first.details));
		assert.deepEqual(layers.outline, first.outline);
	}
});

test('an empty glass has no liquid and no foam', () => {
	const svg = renderGlass({ fill: 0, id: 'g' });
	assert.doesNotMatch(svg, /class="(liquid|foam-head|foam-overflow|foam-backing)"/);
});

test('a partly filled glass has a foam head on the liquid but no overflowing foam', () => {
	const svg = renderGlass({ fill: 0.5, id: 'g' });
	assert.match(svg, /class="liquid"/);
	assert.match(svg, /class="foam-head"/);
	assert.doesNotMatch(svg, /class="(foam-overflow|foam-backing)"/);
});

test('a full glass has the overflowing foam and its backing instead of a head', () => {
	assert.match(glassLayers({ fill: 1, id: 'g' }).foamBacking.join(''), /class="foam-backing"/);
	const svg = renderGlass({ fill: 1, id: 'g' });
	assert.match(svg, /class="foam-overflow"/);
	assert.doesNotMatch(svg, /class="foam-head"/);
});

test('the liquid rises from the curved glass floor in proportion to the fill', () => {
	assert.match(
		renderGlass({ fill: 1, id: 'g' }),
		/<path d="M110 114 H314 V415 Q212 471 110 415 Z"\/>/
	);
	assert.match(
		renderGlass({ fill: 0.5, id: 'g' }),
		/<path d="M110 278.5 H314 V415 Q212 471 110 415 Z"\/>/
	);
});

test('every id is prefixed, so several glasses can share one HTML page', () => {
	const svg = renderGlass({ fill: 0.5, id: 'rating-2' });
	const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
	assert.ok(ids.length > 0);
	for (const id of ids) assert.ok(id.startsWith('rating-2-'), id);
	for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), ref);
});

test('rendering is deterministic', () => {
	assert.equal(renderGlass({ fill: 2 / 3, id: 'g' }), renderGlass({ fill: 2 / 3, id: 'g' }));
});

test('fill outside 0-1 and unsafe ids are rejected', () => {
	for (const fill of [-0.1, 1.1, Number.NaN]) {
		assert.throws(() => renderGlass({ fill, id: 'g' }), RangeError);
	}
	assert.throws(() => renderGlass({ fill: 1, id: 'a"b' }), TypeError);
});

test('the foam head is one shape that only moves with the liquid surface', () => {
	const shape = (fill) =>
		glassLayers({ fill, id: 'g' })
			.foamHead.join('\n')
			.replace(/translate\(0 [\d.]+\)/, 'translate(0 Y)');
	assert.equal(shape(0.2), shape(0.8));
	assert.match(glassLayers({ fill: 0.5, id: 'g' }).foamHead.join(''), /translate\(0 278.5\)/);
});

test('the handle stays clear until the glass is full, then gets the original beer tint', () => {
	const tint = (fill) => glassLayers({ fill, id: 'g' }).handleTint.join('\n');
	for (const fill of [0, 0.1, 0.5, 0.99]) assert.equal(tint(fill), '', `fill ${fill}`);
	assert.doesNotMatch(glassLayers({ fill: 0.5, id: 'g' }).handle.join(''), /#ffe1a0/);
	assert.match(tint(1), /<path class="handle-tint" d="M118 165 [^"]+" fill="#ffe1a0"\/>/);
});

test('the only white shine is the handle glint on a full glass', () => {
	const shine = /#fff0ad|#fff9dc|#fffaf0/;
	for (const fill of [0, 0.1, 0.5, 0.99]) {
		assert.doesNotMatch(renderGlass({ fill, id: 'g' }), shine, `fill ${fill}`);
	}
	const full = glassLayers({ fill: 1, id: 'g' }).shine.join('\n');
	assert.doesNotMatch(full, /#fff0ad/);
	assert.match(full, /M100 178 C63 173/);
});

test('the ink details belong to the glass and are drawn over the foam head', () => {
	const order = Object.keys(glassLayers({ fill: 0.5, id: 'g' }));
	assert.ok(order.indexOf('liquid') < order.indexOf('foamHead'));
	assert.ok(order.indexOf('foamHead') < order.indexOf('details'));
	assert.ok(order.indexOf('details') < order.indexOf('outline'));
});

test('the foam head is seen in perspective like the rim, without an ink outline', () => {
	const head = glassLayers({ fill: 0.5, id: 'g' }).foamHead.join('\n');
	assert.doesNotMatch(head, /#191411/);
	assert.match(head, /class="foam-side" d="[^"]+" fill="#fbe3a0"/);
	assert.match(head, /class="foam-band" d="[^"]+" fill="#f2d58c" clip-path="url\(#g-foam-band\)"/);
	assert.match(head, /class="foam-top" d="[^"]+" fill="#fffaea"/);
	assert.match(head, /class="foam-top-shade" [^>]*clip-path="url\(#g-foam-top\)"/);
	const defs = glassLayers({ fill: 0.5, id: 'g' }).defs.join('\n');
	assert.match(defs, /<clipPath id="g-foam-band">/);
	assert.match(defs, /<clipPath id="g-foam-top">/);
});

test('the glass has an oval rim, two short panel lines and a smoothly shaded foot', () => {
	const details = glassLayers({ fill: 0.5, id: 'g' }).details.join('\n');
	assert.match(details, /class="rim"/);
	assert.match(details, /class="rim-inside"[^>]*fill="#efe8d9"/);
	assert.equal([...details.matchAll(/class="panel"/g)].length, 2);
	assert.match(details, /class="panel" d="M[^"]+ Z" fill="#191411" stroke="none"\/>/);
	assert.match(details, /class="foot"[^>]*fill="#dc8a10" stroke="none"/);
	assert.doesNotMatch(details, /class="floor"/);
	assert.match(renderGlass({ fill: 0, id: 'g' }), /class="foot"[^>]*fill="#efe8d9"/);
});

test('the beer has rising bubbles inside the liquid and the full foam has pores', () => {
	const liquid = glassLayers({ fill: 0.5, id: 'g' }).liquid.join('\n');
	const bubbles = liquid.slice(liquid.indexOf('url(#g-level)'));
	assert.ok([...bubbles.matchAll(/<circle /g)].length >= 12);
	const foam = glassLayers({ fill: 1, id: 'g' }).foamOverflow.join('\n');
	assert.ok([...foam.matchAll(/<ellipse /g)].length >= 8);
	assert.doesNotMatch(renderGlass({ fill: 0.5, id: 'g' }), /foam-pores/);
});

test('the plain mug leaves the badge framing to the app', () => {
	for (const fill of [0, 0.5, 1]) {
		assert.doesNotMatch(renderGlass({ fill, id: 'g' }), /class="(glass|foam)-backing"/);
	}
});
