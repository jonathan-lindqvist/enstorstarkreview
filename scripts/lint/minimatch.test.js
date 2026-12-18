import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

test('TypeScript ESLint resolves a glob matcher that treats escaped file names literally', () => {
	const resolveParser = createRequire(import.meta.url).resolve(
		'@typescript-eslint/typescript-estree'
	);
	const { escape, minimatch } = createRequire(resolveParser)('minimatch');
	for (const name of ['!draft.ts', '#review.ts', 'bar[1].ts']) {
		assert.equal(minimatch(name, escape(name)), true);
		assert.equal(minimatch('other.ts', escape(name)), false);
	}
	assert.equal(minimatch('src/.hidden.ts', 'src/*.ts', { dot: true }), true);
});
