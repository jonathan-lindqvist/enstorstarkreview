import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'bun:test';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

test('every Bun stage pins the project runtime by version and digest', () => {
	const manifest = JSON.parse(read('package.json'));
	assert.equal(manifest.engines.bun, '1.5.0');
	assert.equal(manifest.packageManager, 'bun@' + manifest.engines.bun);
	for (const file of ['Dockerfile', 'Dockerfile.dev', 'Dockerfile.ci', 'assets/glass/Dockerfile']) {
		const source = read(file);
		const stages = source.match(/^FROM oven\/bun:\S+/gm) ?? [];
		assert.ok(stages.length, file);
		for (const stage of stages) {
			assert.match(stage, /^FROM oven\/bun:1\.5\.0(-alpine)?@sha256:[a-f0-9]{64}$/, file);
		}
		assert.match(source, /bun install --frozen-lockfile --ignore-scripts/, file);
		assert.doesNotMatch(source, /^FROM node:|\bnpm ci\b/m, file);
	}
});

test('the browser layer uses only frozen Playwright inputs before warming the project cache', () => {
	const source = read('Dockerfile.ci');
	assert.match(
		source,
		/COPY --from=install-inputs \/inputs\/playwright\/[\s\S]*playwright install[\s\S]*COPY --from=install-inputs \/inputs\/dependencies\//
	);
});

test('password hashing and OpenAPI parsing need no installed runtime packages', () => {
	const { dependencies } = JSON.parse(read('package.json'));
	for (const name of ['argon2', 'yaml']) assert.ok(!(name in dependencies), name);
});
