// Runs before bun install. Keep this entry point limited to Bun built-ins.
import { JSONC } from 'bun';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, writeFileSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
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

// Syft's Bun catalog omits optional and nested packages. Give it a complete
// package-lock inventory in the disposable reports directory, without installing.
function inventory({ packages, workspaces }) {
	if (!Object.keys(packages).length) throw new Error('Empty Bun lockfile');
	const result = { '': workspaces[''] };
	for (const [path, [specifier, registry, metadata, integrity]] of Object.entries(packages)) {
		// In Bun's nested keys a scope and its package occupy a single level.
		const parts = path.match(/@[^/]+\/[^/]+|[^/]+/g);
		if (
			!parts ||
			parts.join('/') !== path ||
			parts.some((part) => !/^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(part))
		)
			throw new Error('Unsupported package path ' + path);
		const key = 'node_modules/' + parts.join('/node_modules/');
		const name = parts.at(-1);
		if (!specifier.startsWith(name + '@')) throw new Error('Unsupported package ' + path);
		const version = specifier.slice(name.length + 1);
		const workspace = /^workspace:(tools\/[a-z0-9-]+)$/.exec(version);
		if (workspace) {
			const target = workspaces[workspace[1]];
			if (target?.name !== name || !target.version)
				throw new Error('Unsupported workspace ' + path);
			result[key] = target;
			continue;
		}
		if (registry !== '' || !/^\d+\.\d+\.\d+[-+\w.]*$/.test(version))
			throw new Error('Unsupported resolution for ' + path);
		const { dependencies, optionalDependencies, peerDependencies, bundled } = metadata;
		const entry = { name, version, dependencies, optionalDependencies, peerDependencies };
		if (bundled) {
			result[key] = { ...entry, inBundle: true };
		} else {
			if (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity))
				throw new Error('Missing integrity for ' + path);
			const file = name.split('/').at(-1) + '-' + version + '.tgz';
			result[key] = {
				...entry,
				integrity,
				resolved: 'https://registry.npmjs.org/' + name + '/-/' + file
			};
		}
	}
	return result;
}

export function scan(lockfile, output, run = runScanner) {
	if (!lstatSync(lockfile).isFile()) throw new Error('Expected a regular bun.lock');
	const packages = inventory(JSONC.parse(readFileSync(lockfile, 'utf8')));
	mkdirSync(output);
	writeFileSync(
		join(output, 'package-lock.json'),
		JSON.stringify({ lockfileVersion: 3, packages })
	);
	return scanSource(
		'file:package-lock.json',
		output,
		run,
		({ artifacts, artifactRelationships }) => {
			const catalog = new Map(
				artifacts
					.filter((item) => item.type === 'npm')
					.map((item) => [item.name + '@' + item.version, item.metadata?.integrity])
			);
			for (const [path, entry] of Object.entries(packages)) {
				if (!path) continue;
				const { name, version, integrity } = entry;
				const key = name + '@' + version;
				if (!catalog.has(key) || (integrity && catalog.get(key) !== integrity))
					throw new Error('Incomplete SBOM for ' + key);
			}
			if (!artifactRelationships?.some(({ type }) => type === 'dependency-of'))
				throw new Error('Missing SBOM dependency relationships');
		}
	);
}

export function scanImage(output, run = runScanner) {
	mkdirSync(output);
	return scanSource('docker:review-runtime', output, run, ({ artifacts }) => {
		const packages = new Set(
			artifacts.filter((item) => item.version).map((item) => item.type + ':' + item.name)
		);
		for (const required of ['binary:bun', 'apk:musl', 'npm:sharp', 'npm:mongodb', 'npm:argon2']) {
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
		process.argv[3] === '--image' ? await scanImage(output) : await scan('bun.lock', output);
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
