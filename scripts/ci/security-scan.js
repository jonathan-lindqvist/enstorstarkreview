// Runs before npm ci. Keep this entry point limited to Node built-ins.
import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

function verifyInventory(lock, sbom) {
	const entries = Object.entries(lock.packages).filter(([path]) => path !== '');
	const catalog = new Set(
		sbom.artifacts
			.filter((item) => item.type === 'npm')
			.map((item) => item.name + '@' + item.version)
	);
	if (!entries.length) throw new Error('Empty npm lockfile');
	for (const [path, entry] of entries) {
		// npm symlinks have no version. The declared workspace itself and every
		// nested package still have to appear in the catalog below.
		if (entry.link) {
			const target = entry.resolved;
			const workspaces = lock.packages['']?.workspaces;
			if (
				entry.link !== true ||
				'version' in entry ||
				typeof target !== 'string' ||
				!/^tools\/[a-z0-9-]+$/.test(target) ||
				!Array.isArray(workspaces) ||
				!workspaces.includes(target) ||
				!lock.packages[target]?.name ||
				!lock.packages[target].version ||
				path !== 'node_modules/' + lock.packages[target].name
			)
				throw new Error('Unknown workspace link ' + JSON.stringify(path));
			continue;
		}
		const name = entry.name ?? path.split('node_modules/').at(-1);
		if (!entry.version || !catalog.has(name + '@' + entry.version)) {
			throw new Error('Incomplete SBOM for ' + JSON.stringify(path));
		}
	}
}

// A fresh directory keeps project scanner configuration and previous reports out of the scan.
export function scan(lockfile, output, run = spawnSync) {
	if (!lstatSync(lockfile).isFile()) throw new Error('Expected a regular package-lock.json');
	mkdirSync(output);
	const lock = join(output, 'package-lock.json');
	copyFileSync(lockfile, lock);
	return scanSource('file:package-lock.json', output, run, (sbom) =>
		verifyInventory(readJson(lock), sbom)
	);
}

export function scanImage(output, run = spawnSync) {
	mkdirSync(output);
	return scanSource('docker:review-runtime', output, run, ({ artifacts }) => {
		const packages = new Set(
			artifacts.filter((item) => item.version).map((item) => item.type + ':' + item.name)
		);
		for (const required of ['binary:node', 'apk:musl', 'npm:sharp', 'npm:mongodb', 'npm:argon2']) {
			if (!packages.has(required)) throw new Error('Incomplete runtime SBOM, missing ' + required);
		}
	});
}

function scanSource(source, output, run, verify) {
	const options = {
		cwd: output,
		stdio: 'inherit',
		env: {
			...process.env,
			SYFT_CHECK_FOR_APP_UPDATE: 'false',
			SYFT_JAVASCRIPT_INCLUDE_DEV_DEPENDENCIES: 'true',
			GRYPE_CHECK_FOR_APP_UPDATE: 'false',
			GRYPE_DB_REQUIRE_UPDATE_CHECK: 'true',
			GRYPE_DB_MAX_UPDATE_CHECK_FREQUENCY: '0s'
		}
	};
	const syft = run('syft', [source, '-o', 'syft-json=sbom.json'], options);
	if (syft.status !== 0) throw syft.error ?? new Error('Syft failed');
	verify(readJson(join(output, 'sbom.json')));

	const grype = run(
		'grype',
		['sbom:sbom.json', '--fail-on', 'high', '-o', 'table', '--file', 'grype.txt'],
		options
	);
	if (grype.status !== 0 && grype.status !== 2) throw grype.error ?? new Error('Grype failed');
	if (!readFileSync(join(output, 'grype.txt'), 'utf8').trim())
		throw new Error('Empty Grype report');
	return grype.status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const output = process.argv[2];
	const status =
		process.argv[3] === '--image' ? scanImage(output) : scan('package-lock.json', output);
	const report = readFileSync(join(output, 'grype.txt'), 'utf8');
	if (process.env.GITHUB_STEP_SUMMARY) {
		const escaped = report
			.slice(0, 50000)
			.replaceAll('&', '&amp;')
			.replaceAll('<', '&lt;')
			.replaceAll('>', '&gt;');
		const title =
			status === 2
				? 'Blocked by High or Critical vulnerabilities'
				: 'No High or Critical vulnerabilities';
		appendFileSync(
			process.env.GITHUB_STEP_SUMMARY,
			'## ' + title + '\n\n<pre>' + escaped + '</pre>\n'
		);
	} else {
		console.log(report);
	}
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'scanned=true\n');
	process.exitCode = status;
}
