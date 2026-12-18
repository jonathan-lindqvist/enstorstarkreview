import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Docker Node images pin a release with the JSON parser fix', () => {
	for (const file of ['Dockerfile', 'Dockerfile.dev', 'Dockerfile.ci']) {
		const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
		const images = [
			...source.matchAll(/^FROM node:(\d+)\.(\d+)\.(\d+)-[^@\s]+@sha256:([a-f0-9]{64})/gm)
		];
		const nodeStages = source.match(/^FROM node:/gm) ?? [];
		assert.equal(images.length, nodeStages.length, `${file} must pin every Node image and version`);
		assert.ok(images.length > 0, `${file} must contain a Node image`);
		for (const [, major, minor, patch] of images) {
			assert.equal(Number(major), 26, `${file} must use the reviewed Node major`);
			assert.ok(
				Number(minor) > 15 || (Number(minor) === 15 && Number(patch) >= 1),
				`${file} must use Node 26.15.1 or later for CVE-2026-143945`
			);
		}
	}
});
