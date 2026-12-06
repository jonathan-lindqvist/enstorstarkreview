// Runs inside the pinned Node image (see Makefile): node build.mjs <out_dir>
// Writes one SVG per variant and SHA256SUMS, which hashes the inputs and every output.
// Hashing the inputs too means a source change without `make lock` fails `make verify`.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderGlass } from './glass.mjs';
import { variants } from './variants.mjs';

// Every file that can change the output. Add new sources here.
const INPUTS = [
	'Dockerfile',
	'build.mjs',
	'glass.mjs',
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

writeFileSync(join(outDir, 'SHA256SUMS'), sums.join('\n') + '\n');
console.log(`glass-svg: wrote ${variants.length} SVGs to ${outDir}`);
