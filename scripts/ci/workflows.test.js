import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { parse } from 'yaml';
import { checks } from './run.js';

const workflow = parse(
	readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')
);
const jobs = Object.entries(workflow.jobs);

const triggered = (eventName, action, branch = 'main') => {
	const trigger = workflow.on[eventName];
	if (!trigger || (trigger.branches && !trigger.branches.includes(branch))) return false;
	return (
		eventName !== 'pull_request' ||
		(trigger.types ?? ['opened', 'synchronize', 'reopened']).includes(action)
	);
};

// These workflow conditions use the shared JavaScript/GitHub boolean-expression subset.
// Evaluate the actual YAML so an omitted job guard is caught by the event matrix.
const admitted = (job, eventName, draft) => {
	const expression = String(job.if ?? 'true').replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, '$1');
	return Boolean(
		runInNewContext(
			expression,
			{
				github: {
					event_name: eventName,
					event: eventName === 'pull_request' ? { pull_request: { draft } } : {}
				},
				needs: { security: { outputs: { mobile: 'true' } } },
				cancelled: () => false
			},
			{ timeout: 100 }
		)
	);
};

test('draft PR events admit no CI job, including the required check', () => {
	for (const action of ['opened', 'synchronize', 'reopened', 'converted_to_draft']) {
		for (const [name, job] of jobs) {
			assert.equal(
				triggered('pull_request', action) && admitted(job, 'pull_request', true),
				false,
				`${action}: ${name}`
			);
		}
	}
});

test('active PRs run every check, including becoming ready without a new commit', () => {
	for (const action of ['opened', 'synchronize', 'reopened', 'ready_for_review']) {
		assert.equal(triggered('pull_request', action), true, action);
		for (const [name, job] of jobs) {
			assert.equal(admitted(job, 'pull_request', false), true, `${action}: ${name}`);
		}
	}
});

test('conversion back to draft cancels the previous run without starting jobs', () => {
	assert.equal(triggered('pull_request', 'converted_to_draft'), true);
	assert.equal(workflow.concurrency['cancel-in-progress'], true);
	const expression = workflow.concurrency.group.match(/\$\{\{([\s\S]*?)\}\}/)[1];
	const group = (draft) =>
		runInNewContext(expression, {
			github: { event: { pull_request: { number: 42, draft } }, ref: 'refs/pull/42/merge' }
		});
	assert.equal(group(false), group(true));
});

test('main pushes still run all jobs without a PR payload; pushes to other branches do not', () => {
	assert.equal(triggered('push'), true);
	assert.equal(triggered('push', undefined, 'feature'), false);
	for (const [name, job] of jobs) assert.equal(admitted(job, 'push'), true, name);
});

test('each check group of `make ci` runs as its own job, with the same entry point', () => {
	const { ci } = workflow.jobs;
	const groups = new Set(
		checks.filter((check) => !check.required).map((check) => check.group ?? 'checks')
	);
	assert.deepEqual([...ci.strategy.matrix.checks].sort(), [...groups].sort());
	assert.equal(ci.strategy['fail-fast'], false);
	const step = ci.steps.find((item) => item.run?.startsWith('make'));
	assert.equal(step.run.trim(), 'make ci CHECKS="$CHECKS"');
	assert.equal(step.env.CHECKS, '${{ matrix.checks }}');
	assert.equal(step['continue-on-error'], undefined);
});

test('only the read-only security scan can start before the other checks', () => {
	const { security, ci, mobile } = workflow.jobs;
	assert.deepEqual(
		jobs.filter(([, job]) => !job.needs).map(([name]) => name),
		['security']
	);
	assert.deepEqual(workflow.permissions, { contents: 'read' });
	assert.equal(security.permissions, undefined);
	assert.equal(security['timeout-minutes'], 5);
	assert.doesNotMatch(JSON.stringify(security), /secrets\.|bun install|docker build/);
	assert.equal(ci.needs, 'security');
	assert.equal(mobile.needs, 'security');
	assert.equal(mobile.uses, './.github/workflows/mobile.yml');
	for (const job of [ci, mobile]) assert.doesNotMatch(job.if, /always|cancelled|failure/);
	assert.equal(security['continue-on-error'], undefined);
	const scan = security.steps.find((step) => step.run?.includes('security-scan.js'));
	assert.ok(scan);
	assert.equal(scan['continue-on-error'], undefined);
	const artifact = security.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
	assert.equal(artifact.if, 'always()');
	assert.equal(artifact.with['retention-days'], 14);
});

test('CI passed fails on blocked security even when the matrix is skipped', () => {
	const { passed } = workflow.jobs;
	assert.equal(passed.name, 'CI passed');
	assert.deepEqual(passed.needs, ['security', 'ci', 'image']);
	assert.match(passed.if, /!cancelled\(\)/);
	const [step] = passed.steps;
	assert.deepEqual(step.env, {
		SECURITY: '${{ needs.security.result }}',
		RESULT: '${{ needs.ci.result }}',
		IMAGE: '${{ needs.image.result }}'
	});
	for (const [SECURITY, RESULT, ok, IMAGE = 'success'] of [
		['success', 'success', false, 'skipped'],
		['success', 'success', false, 'failure'],
		['success', 'success', true],
		['failure', 'skipped', false],
		['failure', 'success', false],
		['skipped', 'success', false],
		['success', 'failure', false],
		['success', 'skipped', false]
	]) {
		assert.equal(
			spawnSync('bash', ['-ec', step.run], {
				env: { PATH: process.env.PATH, SECURITY, RESULT, IMAGE }
			}).status === 0,
			ok
		);
	}
});

test('make ci on GitHub can cache the CI image in the Actions cache', () => {
	const { steps } = workflow.jobs.ci;
	const index = (predicate) => steps.findIndex(predicate);
	const makeCi = index((step) => step.run?.startsWith('make ci'));
	const buildx = index((step) => step.uses?.startsWith('docker/setup-buildx-action@'));
	const runtime = index(
		(step) =>
			step.uses?.startsWith('actions/github-script@') &&
			step.with.script.includes('core.exportVariable') &&
			step.with.script.includes("startsWith('ACTIONS_')")
	);
	assert.ok(buildx >= 0 && buildx < makeCi, 'buildx is set up before make ci');
	assert.ok(runtime >= 0 && runtime < makeCi, 'the cache token is exported before make ci');
});

test('CI runs on pull requests stacked on other branches, but pushes only on main', () => {
	assert.equal(triggered('pull_request', 'opened', 'glass/generator'), true);
	assert.equal(triggered('push', undefined, 'glass/generator'), false);
	assert.equal(triggered('push', undefined, 'main'), true);
});

test('the checks group verifies the shipped glass images', () => {
	const verify = workflow.jobs.ci.steps.find((step) => step.run === 'make -C assets/glass verify');
	assert.ok(verify, 'CI runs the asset verifier');
	assert.equal(verify.if, "matrix.checks == 'checks'");
});

test('mobile checks cover app, contract and workflow paths and default to running if the base is unavailable', () => {
	const dir = mkdtempSync(join(tmpdir(), 'mobile-paths-'));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
	const { security, mobile } = workflow.jobs;
	const step = security.steps.find(({ id }) => id === 'changes');
	assert.equal(
		step.env.BASE_SHA,
		'${{ github.event.pull_request.base.sha || github.event.before }}'
	);
	assert.equal(security.outputs.mobile, '${{ steps.changes.outputs.mobile }}');
	assert.match(mobile.if, /needs\.security\.outputs\.mobile == 'true'/);
	const git = `git() {
		if [[ "$1" == cat-file ]]; then [[ "$BASE_SHA" != missing ]]; return; fi
		[[ "$*" == "diff --quiet --no-renames $BASE_SHA HEAD -- mobile openapi .github/workflows/mobile.yml" ]] || exit 3
		return "$DIFFERENT"
	}`;
	for (const [BASE_SHA, DIFFERENT, expected] of [
		['base', '0', 'false'],
		['base', '1', 'true'],
		['missing', '0', 'true']
	]) {
		const GITHUB_OUTPUT = join(dir, BASE_SHA + DIFFERENT);
		const result = spawnSync('bash', ['-ec', git + '\n' + step.run], {
			encoding: 'utf8',
			env: { PATH: process.env.PATH, BASE_SHA, DIFFERENT, GITHUB_OUTPUT }
		});
		assert.equal(result.status, 0, result.stderr);
		assert.equal(readFileSync(GITHUB_OUTPUT, 'utf8').trim(), 'mobile=' + expected);
	}
});

test('main requires the Actions CI result and allows merging without review approval', () => {
	const readPolicy = (name) => {
		try {
			return readFileSync(new URL('../../.github/' + name, import.meta.url), 'utf8');
		} catch (error) {
			if (error.code === 'ENOENT') return '';
			throw error;
		}
	};
	const policy = JSON.parse(readPolicy('main.ruleset.json') || '{}');
	assert.equal(policy.enforcement, 'active');
	assert.deepEqual(policy.conditions.ref_name, { include: ['refs/heads/main'], exclude: [] });
	assert.deepEqual(policy.bypass_actors, []);
	const rule = (type) => policy.rules.find((item) => item.type === type).parameters;
	assert.deepEqual(rule('required_status_checks').required_status_checks, [
		{ context: workflow.jobs.passed.name, integration_id: 15368 }
	]);
	assert.equal(rule('pull_request').required_approving_review_count, 0);
	assert.equal(rule('pull_request').require_last_push_approval, false);
	assert.equal(rule('pull_request').require_code_owner_review, false);
	assert.equal(rule('pull_request').dismiss_stale_reviews_on_push, true);
});

test('all four maintainers share ownership of CI and build files', () => {
	const owners = readFileSync(new URL('../../.github/CODEOWNERS', import.meta.url), 'utf8');
	const maintainers = ['@jonathan-lindqvist', '@eliaskc', '@Victor-Ek', '@theowiik'];
	for (const path of [
		'/.github/',
		'/scripts/ci/',
		'/Dockerfile',
		'/Dockerfile.ci',
		'/docker-compose.ci*.yml',
		'/Makefile'
	]) {
		const entries = owners.split('\n').filter((line) => line.startsWith(path + ' '));
		assert.deepEqual(entries, [[path, ...maintainers].join(' ')]);
	}
});

test('the production image is built and scanned after the fast lockfile gate', () => {
	const { image } = workflow.jobs;
	assert.equal(image?.needs, 'security');
	assert.doesNotMatch(image.if, /always|cancelled|failure/);
	assert.doesNotMatch(JSON.stringify(image), /secrets\.|continue-on-error/);
	const commands = image.steps.map((step) => step.run).join('\n');
	assert.match(commands, /chmod -R go-rwx -- \.\n\s*docker build/);
	assert.match(
		commands,
		/docker build .* -t review-runtime \.[\s\S]*runtime-smoke\.js[\s\S]*security-scan\.js .* --image/
	);
	const report = image.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
	assert.equal(report.if, 'always()');
	assert.equal(report.with['retention-days'], 14);
});

test('runtime verification shares only Mongo loopback and cleans up even on failure', () => {
	const step = workflow.jobs.image.steps.find((item) => item.run?.includes('runtime-smoke.js'));
	const docker = `chmod() { :; }
	docker() {
		echo "$*" >&2
		if [[ "$1" == run && "$*" == *mongo:7* ]]; then echo disposable; fi
		if [[ "$1" == run && "$*" == *review-runtime* ]]; then return "$SMOKE_EXIT"; fi
	}`;
	for (const SMOKE_EXIT of ['0', '1']) {
		const result = spawnSync('bash', ['-ec', docker + '\n' + step.run], {
			env: { PATH: process.env.PATH, SMOKE_EXIT },
			encoding: 'utf8'
		});
		assert.match(result.stderr, /run --rm -d --network none mongo:7/);
		assert.match(result.stderr, /run --rm -i --network container:disposable review-runtime/);
		assert.match(result.stderr, /rm -f disposable/);
		assert.equal(result.status, Number(SMOKE_EXIT));
	}
});

test('both scans restore only the published Grype database and reject malformed cache keys', () => {
	const dir = mkdtempSync(join(tmpdir(), 'database-key-'));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
	const GITHUB_OUTPUT = join(dir, 'output');
	const checksum = 'sha256:' + 'a'.repeat(64);
	for (const job of [workflow.jobs.security, workflow.jobs.image]) {
		const restore = job.steps.find(({ id }) => id === 'database');
		const keys = job.steps.find(({ id }) => id === 'keys');
		assert.equal(restore.with['restore-keys'], undefined);
		assert.equal(restore.with.key, 'grype-db-v6-${{ steps.keys.outputs.checksum }}');
		const run = (value) =>
			spawnSync('bash', ['-ec', 'curl() { echo "$LISTING"; }\n' + keys.run], {
				env: { PATH: process.env.PATH, GITHUB_OUTPUT, LISTING: JSON.stringify({ checksum: value }) }
			});
		assert.equal(run(checksum).status, 0);
		assert.notEqual(run([checksum]).status, 0);
		assert.notEqual(run(checksum + '\n').status, 0);
		assert.notEqual(run(checksum + '\nbad=true').status, 0);
		assert.notEqual(run('invalid').status, 0);
	}
	assert.equal(readFileSync(GITHUB_OUTPUT, 'utf8'), ('checksum=' + checksum + '\n').repeat(2));
});
