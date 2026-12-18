// Runs before npm ci. Keep this entry point limited to Node built-ins.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, copyFileSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function runScanner(name, args, options) {
	const [status] = await once(spawn(name, args, options), 'close');
	return { status };
}

async function timed(label, task) {
	const start = performance.now();
	try {
		return await task();
	} finally {
		const message = label + ' took ' + Math.round(performance.now() - start) + ' ms';
		console.log(message);
		if (process.env.GITHUB_STEP_SUMMARY) {
			appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- ' + message + '\n');
		}
	}
}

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
export function scan(lockfile, output, run = runScanner) {
	if (!lstatSync(lockfile).isFile()) throw new Error('Expected a regular package-lock.json');
	mkdirSync(output);
	const lock = join(output, 'package-lock.json');
	copyFileSync(lockfile, lock);
	return scanSource('file:package-lock.json', output, run, (sbom) =>
		verifyInventory(readJson(lock), sbom)
	);
}

export function scanImage(output, run = runScanner) {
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

async function scanSource(source, output, run, verify) {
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
	// Refresh on every run, including cache hits. Only match the just-checked database.
	await Promise.all([
		timed('Grype database update', async () => {
			const update = await run('grype', ['db', 'update'], options);
			if (update.status !== 0) throw new Error('Grype database update failed');
		}),
		timed('Syft inventory and verification', async () => {
			const syft = await run('syft', [source, '-o', 'syft-json=sbom.json'], options);
			if (syft.status !== 0) throw new Error('Syft failed');
			verify(readJson(join(output, 'sbom.json')));
		})
	]);

	const grype = await timed('Grype vulnerability matching', () =>
		run('grype', ['sbom:sbom.json', '--fail-on', 'high', '-o', 'table', '--file', 'grype.txt'], {
			...options,
			env: { ...options.env, GRYPE_DB_AUTO_UPDATE: 'false' }
		})
	);
	if (grype.status !== 0 && grype.status !== 2) throw new Error('Grype failed');
	if (!readFileSync(join(output, 'grype.txt'), 'utf8').trim())
		throw new Error('Empty Grype report');
	return grype.status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const output = process.argv[2];
	const status =
		process.argv[3] === '--image'
			? await scanImage(output)
			: await scan('package-lock.json', output);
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
