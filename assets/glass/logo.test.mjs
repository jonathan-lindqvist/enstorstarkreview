import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseFont } from './font.mjs';
import { renderLogo } from './logo.mjs';

const fonts = {
	regular: parseFont(readFileSync(new URL('fonts/ComicRelief-Regular.ttf', import.meta.url))),
	bold: parseFont(readFileSync(new URL('fonts/ComicRelief-Bold.ttf', import.meta.url)))
};

test('the font gives each character an outline and an advance', () => {
	const e = fonts.bold.glyph('E');
	assert.match(e.d, /^M-?\d+ -?\d+ /);
	assert.match(e.d, /Z$/);
	assert.ok(e.advance > 0);
	assert.equal(fonts.bold.glyph(' ').d, '');
	assert.ok(fonts.bold.glyph(' ').advance > 0);
	assert.throws(() => fonts.bold.glyph('☃'), RangeError);
});

test('the logo is the full glass with the title above and the banner over its foot', () => {
	const svg = renderLogo(fonts);
	assert.match(svg, /class="foam-overflow"/);
	assert.match(svg, /class="banner"/);
	assert.equal([...svg.matchAll(/class="title-glyph"/g)].length, 'EnStorStark'.length);
	assert.equal([...svg.matchAll(/class="banner-glyph"/g)].length, 'Review'.length);
	const order = (name) => svg.indexOf(`class="${name}"`);
	assert.ok(order('logo-backing') < order('glass-body'));
	assert.ok(order('foam-overflow') < order('banner'));
});

test('the logo has no text or fonts, only outlines, and prefixed ids', () => {
	const svg = renderLogo(fonts);
	assert.doesNotMatch(svg, /<text|font-family|@font-face/);
	for (const [, id] of svg.matchAll(/ id="([^"]+)"/g)) assert.match(id, /^logo-/);
});

test('the logo renders the same bytes every time', () => {
	assert.equal(renderLogo(fonts), renderLogo(fonts));
});

test('the sticker has no drop shadow and no backing between the title and the foam', () => {
	const svg = renderLogo(fonts);
	assert.doesNotMatch(svg, /logo-shadow|opacity=/);
	const backing = svg.slice(svg.indexOf('class="logo-backing"'), svg.indexOf('class="glass-body"'));
	assert.doesNotMatch(backing, / A\d/);
});

test('each letter outline is defined once and reused', () => {
	const svg = renderLogo(fonts);
	const defined = [...svg.matchAll(/<path id="logo-glyph-\d+" d="/g)].length;
	assert.equal(defined, new Set('EnStorStarkReview').size);
	assert.ok(Buffer.byteLength(svg) < 20000);
});
