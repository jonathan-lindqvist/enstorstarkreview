// node build.mjs <out_dir>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFont } from './font.mjs';
import { renderGlass } from './glass.mjs';
import { renderLogo } from './logo.mjs';
import { variants } from './variants.mjs';

// Hashed into SHA256SUMS.
const INPUTS = [
	'Dockerfile',
	'build.mjs',
	'glass.mjs',
	'font.mjs',
	'logo.mjs',
	'variants.mjs',
	'fonts/ComicRelief-Regular.ttf',
	'fonts/ComicRelief-Bold.ttf',
	'fonts/OFL.txt'
];
const here = new URL('.', import.meta.url).pathname;
const outDir = process.argv[2];
if (!outDir) throw new Error('usage: node build.mjs <out_dir>');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sums = [];

for (const input of INPUTS) {
	sums.push(`${sha256(readFileSync(join(here, input)))}  input/${input}`);
}
sums.push(`${sha256(process.version)}  input/node-${process.version}`);

const names = new Set();
for (const variant of variants) {
	if (names.has(variant.name)) throw new Error(`duplicate variant ${variant.name}`);
	names.add(variant.name);
	const svg = Buffer.from(renderGlass({ fill: variant.fill, id: `glass-${variant.name}` }), 'utf8');
	const file = `${variant.name}.svg`;
	writeFileSync(join(outDir, file), svg);
	sums.push(`${sha256(svg)}  output/${file}`);
}

const fonts = {
	regular: parseFont(readFileSync(join(here, 'fonts/ComicRelief-Regular.ttf'))),
	bold: parseFont(readFileSync(join(here, 'fonts/ComicRelief-Bold.ttf')))
};
const logo = Buffer.from(renderLogo(fonts), 'utf8');
writeFileSync(join(outDir, 'logo.svg'), logo);
sums.push(`${sha256(logo)}  output/logo.svg`);

writeFileSync(join(outDir, 'SHA256SUMS'), sums.join('\n') + '\n');
console.log(`glass-svg: wrote ${variants.length} SVGs to ${outDir}`);
