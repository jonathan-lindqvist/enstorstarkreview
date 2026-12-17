import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { scanImage, scan } from './security-scan.js';

const packages = {
	'': { name: 'app' },
	'node_modules/@scope/lib': { version: '1.0.0', dev: true },
	'node_modules/parent/node_modules/native': { version: '2.0.0', optional: true }
};
const artifacts = [
	{ type: 'npm', name: '@scope/lib', version: '1.0.0' },
	{ type: 'npm', name: 'native', version: '2.0.0' }
];

function fixture(
	t,
	{
		locked = packages,
		inventory = artifacts,
		syft = 0,
		grype = 0,
		report = 'No vulnerabilities found'
	} = {}
) {
	const root = mkdtempSync(join(tmpdir(), 'security-scan-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const lock = join(root, 'package-lock.json');
	writeFileSync(lock, JSON.stringify({ packages: locked }));
	const output = join(root, 'reports');
	const calls = [];
	const run = (name, args, { cwd, env }) => {
		calls.push(name);
		assert.equal(cwd, output);
		if (name === 'syft') {
			assert.equal(env.SYFT_JAVASCRIPT_INCLUDE_DEV_DEPENDENCIES, 'true');
			assert.equal(
				readFileSync(join(cwd, 'package-lock.json'), 'utf8'),
				readFileSync(lock, 'utf8')
			);
			writeFileSync(join(cwd, 'sbom.json'), JSON.stringify({ artifacts: inventory }));
			return { status: syft };
		}
		assert.equal(name, 'grype');
		assert.equal(env.GRYPE_DB_REQUIRE_UPDATE_CHECK, 'true');
		assert.equal(env.GRYPE_DB_MAX_UPDATE_CHECK_FREQUENCY, '0s');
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

test('complete inventories allow clean and Medium reports, and preserve blocking reports', (t) => {
	for (const [report, grype] of [
		['clean', 0],
		['Medium', 0],
		['High (no fix)', 2],
		['Critical', 2]
	]) {
		const { execute, output, calls } = fixture(t, { report, grype });
		assert.equal(execute(), grype);
		assert.deepEqual(calls, ['syft', 'grype']);
		assert.equal(readFileSync(join(output, 'grype.txt'), 'utf8'), report);
	}
});

test('missing dev, optional or mismatched versions and Syft failures stop before Grype', (t) => {
	for (const options of [
		{ inventory: [] },
		{ inventory: artifacts.slice(1) },
		{ inventory: artifacts.slice(0, 1) },
		{ inventory: [artifacts[0], { ...artifacts[1], version: '1.0.0' }] },
		{ syft: 1 }
	]) {
		const { execute, calls } = fixture(t, options);
		assert.throws(execute, /Syft|SBOM/);
		assert.deepEqual(calls, ['syft']);
	}
});

test('scanner and database errors cannot pass as a clean scan', (t) => {
	assert.throws(fixture(t, { grype: 1 }).execute, /Grype/);
	assert.throws(fixture(t, { report: '' }).execute, /Grype/);
});

test('workspace links retain full coverage of their nested dependencies', (t) => {
	const locked = {
		...packages,
		'': { workspaces: ['tools/api-types'] },
		'node_modules/@enstorstarkreview/api-types': { link: true, resolved: 'tools/api-types' },
		'tools/api-types': { name: '@enstorstarkreview/api-types', version: '0.0.0' },
		'tools/api-types/node_modules/typescript': { version: '5.9.3' }
	};
	const rootInventory = [
		...artifacts,
		{ type: 'npm', name: '@enstorstarkreview/api-types', version: '0.0.0' }
	];
	const inventory = [...rootInventory, { type: 'npm', name: 'typescript', version: '5.9.3' }];
	assert.equal(fixture(t, { locked, inventory }).execute(), 0);
	assert.throws(fixture(t, { locked, inventory: rootInventory }).execute, /typescript/);
	const link = 'node_modules/@enstorstarkreview/api-types';
	for (const change of [
		{ '': { workspaces: [] } },
		{ '': { workspaces: 'tools/api-types' } },
		{ [link]: { ...locked[link], version: '1.0.0' } }
	]) {
		assert.throws(
			fixture(t, { locked: { ...locked, ...change }, inventory }).execute,
			/workspace link/
		);
	}
	for (const resolved of ['../external', 'tools/api-types']) {
		assert.throws(
			fixture(t, {
				locked: { ...locked, 'node_modules/other': { link: true, resolved } },
				inventory
			}).execute,
			/other/
		);
	}
});

test('image scans require OS, Node and native dependencies before gating on High', (t) => {
	const inventory = [
		['binary', 'node'],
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
				assert.deepEqual(args.slice(1, 3), ['--fail-on', 'high']);
				writeFileSync(join(cwd, 'grype.txt'), 'High');
				return { status: 2 };
			});
		if (i < inventory.length) assert.throws(execute, /Incomplete runtime/);
		else assert.equal(execute(), 2);
	}
});
