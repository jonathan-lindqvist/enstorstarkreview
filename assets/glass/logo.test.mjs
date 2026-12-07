import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderGlass } from './glass.mjs';
import { renderLogo } from './logo.mjs';

test('the logo is the full glass with the title above and the banner over its foot', () => {
	const svg = renderLogo();
	assert.match(svg, /class="foam-overflow"/);
	assert.match(svg, /class="banner"/);
	assert.equal([...svg.matchAll(/class="panel"/g)].length, 2);
	const order = (name) => svg.indexOf(`class="${name}"`);
	assert.ok(order('logo-backing') < order('glass-body'));
	assert.ok(order('foam-overflow') < order('banner'));
	assert.ok(order('banner') < order('subtitle'));
});

test('the logo has no text or fonts, only outlines, and prefixed ids', () => {
	const svg = renderLogo();
	assert.doesNotMatch(svg, /<text|font-family|@font-face/);
	for (const [, id] of svg.matchAll(/ id="([^"]+)"/g)) assert.match(id, /^logo-/);
});

test('the full stamp and logo use the same mug artwork', () => {
	const stamp = renderGlass({ fill: 1, id: 'logo' });
	const mugLayers = stamp.trimEnd().split('\n').slice(1, -1);
	assert.ok(renderLogo().includes(mugLayers.map((layer) => `  ${layer}`).join('\n')));
});

test('the logo renders the same bytes every time', () => {
	assert.equal(renderLogo(), renderLogo());
});

test('the sticker has no drop shadow and no backing between the title and the foam', () => {
	const svg = renderLogo();
	assert.doesNotMatch(svg, /logo-shadow|opacity=/);
	const backing = svg.slice(svg.indexOf('class="logo-backing"'), svg.indexOf('class="glass-body"'));
	assert.doesNotMatch(backing, / A\d/);
});

test('the handwritten title shares its outline with the backing and the banner has its own outline', () => {
	const svg = renderLogo();
	assert.equal([...svg.matchAll(/<path id="logo-title" /g)].length, 1);
	assert.equal([...svg.matchAll(/href="#logo-title"/g)].length, 2);
	assert.match(svg, /<path class="subtitle"[^>]+d="M/);
	assert.ok(Buffer.byteLength(svg) < 20000);
});
