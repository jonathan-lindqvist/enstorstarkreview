import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { scanImage, scan } from './security-scan.js';

const integrity = 'sha512-' + 'A'.repeat(86) + '==';
const packages = {
	'@scope/lib': ['@scope/lib@1.0.0', '', { dependencies: { native: '2.0.0' } }, integrity],
	'@scope/lib/native': ['native@2.0.0', '', { bundled: true }]
};
const artifacts = [
	{ type: 'npm', name: '@scope/lib', version: '1.0.0', metadata: { integrity } },
	{ type: 'npm', name: 'native', version: '2.0.0' }
];

function fixture(
	t,
	{
		locked = packages,
		workspaces = {},
		inventory = artifacts,
		relationships = [{ type: 'dependency-of' }],
		syft = 0,
		refresh = 0,
		grype = 0,
		report = 'No vulnerabilities found'
	} = {}
) {
	const root = mkdtempSync(join(tmpdir(), 'security-scan-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const lock = join(root, 'bun.lock');
	writeFileSync(lock, JSON.stringify({ packages: locked, workspaces }));
	const output = join(root, 'reports');
	const calls = [];
	const run = (name, args, { cwd, env }) => {
		calls.push(args[0] === 'db' ? 'refresh' : name);
		assert.equal(cwd, output);
		if (name === 'syft') {
			assert.equal(env.SYFT_JAVASCRIPT_INCLUDE_DEV_DEPENDENCIES, 'true');
			assert.ok(JSON.parse(readFileSync(join(cwd, 'package-lock.json'), 'utf8')).packages);
			writeFileSync(
				join(cwd, 'sbom.json'),
				JSON.stringify({ artifacts: inventory, artifactRelationships: relationships })
			);
			return { status: syft };
		}
		assert.equal(name, 'grype');
		assert.equal(env.GRYPE_DB_REQUIRE_UPDATE_CHECK, 'true');
		assert.equal(env.GRYPE_DB_MAX_UPDATE_CHECK_FREQUENCY, '0s');
		if (args[0] === 'db') {
			assert.deepEqual(args, ['db', 'update']);
			assert.notEqual(env.GRYPE_DB_AUTO_UPDATE, 'false');
			return Promise.resolve(refresh).then((status) => ({ status }));
		}
		assert.equal(env.GRYPE_DB_AUTO_UPDATE, 'false');
		assert.deepEqual(args, [
			'sbom:sbom.json',
			'--fail-on',
			'high',
			'-o',
			'table',
			'--file',
			'grype.txt'
		]);
		writeFileSync(join(cwd, 'grype.txt'), report);
		return { status: grype };
	};
	return { calls, output, execute: () => scan(lock, output, run) };
}

test('Syft receives the original dependency tree, source and integrity', async (t) => {
	const root = { name: 'app', devDependencies: { '@scope/lib': '1.0.0' } };
	const { execute, output } = fixture(t, { workspaces: { '': root } });
	await execute();
	const { packages } = JSON.parse(readFileSync(join(output, 'package-lock.json'), 'utf8'));
	assert.deepEqual(packages[''], root);
	const parent = packages['node_modules/@scope/lib'];
	assert.deepEqual(parent.dependencies, { native: '2.0.0' });
	assert.equal(parent.integrity, integrity);
	assert.equal(parent.resolved, 'https://registry.npmjs.org/@scope/lib/-/lib-1.0.0.tgz');
	assert.equal(packages['node_modules/@scope/lib/node_modules/native'].inBundle, true);
});

test('inventory overlaps the mandatory refresh and matching waits for both', async (t) => {
	const refresh = Promise.withResolvers();
	const { execute, calls } = fixture(t, { refresh: refresh.promise });
	const pending = execute();
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(calls, ['refresh', 'syft']);
	refresh.resolve(0);
	assert.equal(await pending, 0);
	assert.deepEqual(calls, ['refresh', 'syft', 'grype']);
});

test('a failed database update prevents matching even with a complete SBOM', async (t) => {
	const { execute, calls } = fixture(t, { refresh: 1 });
	await assert.rejects(execute, /database/);
	assert.deepEqual(calls, ['refresh', 'syft']);
});

test('complete inventories allow clean and Medium reports, and preserve blocking reports', async (t) => {
	for (const [report, grype] of [
		['clean', 0],
		['Medium', 0],
		['High (no fix)', 2],
		['Critical', 2]
	]) {
		const { execute, output, calls } = fixture(t, { report, grype });
		assert.equal(await execute(), grype);
		assert.deepEqual(calls, ['refresh', 'syft', 'grype']);
		assert.equal(readFileSync(join(output, 'grype.txt'), 'utf8'), report);
	}
});

test('missing dev, optional or mismatched versions and Syft failures stop before matching', async (t) => {
	for (const options of [
		{ inventory: [] },
		{ inventory: [{ ...artifacts[0], metadata: {} }, artifacts[1]] },
		{ relationships: [] },
		{ inventory: artifacts.slice(1) },
		{ inventory: artifacts.slice(0, 1) },
		{ inventory: [artifacts[0], { ...artifacts[1], version: '1.0.0' }] },
		{ syft: 1 }
	]) {
		const { execute, calls } = fixture(t, options);
		await assert.rejects(execute, /Syft|SBOM/);
		assert.deepEqual(calls, ['refresh', 'syft']);
	}
});

test('scanner and database errors cannot pass as a clean scan', async (t) => {
	await assert.rejects(fixture(t, { grype: 1 }).execute, /Grype/);
	await assert.rejects(fixture(t, { report: '' }).execute, /Grype/);
});

test('workspace links retain full coverage of their nested dependencies', async (t) => {
	const locked = {
		...packages,
		'@app/api': ['@app/api@workspace:tools/api-types'],
		'@app/api/typescript': ['typescript@5.9.3', '', {}, integrity]
	};
	const workspaces = { 'tools/api-types': { name: '@app/api', version: '0.0.0' } };
	const inventory = [
		...artifacts,
		{ type: 'npm', name: '@app/api', version: '0.0.0' },
		{ type: 'npm', name: 'typescript', version: '5.9.3', metadata: { integrity } }
	];
	assert.equal(await fixture(t, { locked, workspaces, inventory }).execute(), 0);
	await assert.rejects(
		fixture(t, { locked, workspaces, inventory: inventory.slice(0, -1) }).execute,
		/typescript/
	);
	for (const entry of [
		'other@workspace:tools/api-types',
		'@app/api@workspace:../external',
		'file:unknown'
	]) {
		await assert.rejects(
			async () =>
				fixture(t, { locked: { ...locked, '@app/api': [entry] }, workspaces, inventory }).execute(),
			/Unsupported/
		);
	}
});

test('image scans require OS, Bun and native dependencies before gating on High', async (t) => {
	const inventory = [
		['binary', 'bun'],
		['apk', 'musl'],
		['npm', 'sharp'],
		['npm', 'argon2'],
		['npm', 'mongodb']
	].map(([type, name]) => ({ type, name, version: '1' }));
	const root = mkdtempSync(join(tmpdir(), 'image-scan-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (let i = 0; i <= inventory.length; i++) {
		const execute = () =>
			scanImage(join(root, String(i)), (name, args, { cwd }) => {
				if (name === 'syft') {
					assert.equal(args[0], 'docker:review-runtime');
					writeFileSync(
						join(cwd, 'sbom.json'),
						JSON.stringify({ artifacts: inventory.filter((_, index) => index !== i) })
					);
					return { status: 0 };
				}
				assert.equal(name, 'grype');
				if (args[0] === 'db') return { status: 0 };
				assert.deepEqual(args.slice(1, 3), ['--fail-on', 'high']);
				writeFileSync(join(cwd, 'grype.txt'), 'High');
				return { status: 2 };
			});
		if (i < inventory.length) await assert.rejects(execute, /Incomplete runtime/);
		else assert.equal(await execute(), 2);
	}
});
