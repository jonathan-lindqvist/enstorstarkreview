// Docker uses the content of each generated directory as a separate cache key.
import { JSONC } from 'bun';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const lock = JSONC.parse(readFileSync('bun.lock', 'utf8'));
const test = '@playwright/test';
const browsers = {
	name: 'ci-browsers',
	dependencies: { [test]: lock.workspaces[''].devDependencies[test] }
};
mkdirSync('/inputs/playwright', { recursive: true });
writeFileSync('/inputs/playwright/package.json', JSON.stringify(browsers));
writeFileSync(
	'/inputs/playwright/bun.lock',
	JSON.stringify({
		lockfileVersion: lock.lockfileVersion,
		configVersion: lock.configVersion,
		workspaces: { '': browsers },
		packages: Object.fromEntries(
			[test, 'playwright', 'playwright-core'].map((name) => [name, lock.packages[name]])
		)
	})
);

for (const path of ['.', 'tools/api-types']) {
	const manifest = JSON.parse(readFileSync(path + '/package.json', 'utf8'));
	delete manifest.scripts;
	const directory = '/inputs/dependencies/' + path;
	mkdirSync(directory, { recursive: true });
	writeFileSync(directory + '/package.json', JSON.stringify(manifest));
}
for (const file of ['bun.lock', 'bunfig.toml']) copyFileSync(file, '/inputs/dependencies/' + file);
