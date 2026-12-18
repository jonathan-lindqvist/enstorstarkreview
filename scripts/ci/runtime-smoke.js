// Run through stdin in the production image, on an isolated loopback network.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { MongoClient } from 'mongodb';
import argon2 from 'argon2';
import sharp from 'sharp';
import { ARGON2_OPTIONS } from './src/lib/server/login/policy.js';

const require = createRequire(import.meta.url);
assert.equal(process.getuid(), 1000);
assert.equal(existsSync('/usr/local/bin/npm'), false);
assert.equal(existsSync('/bin/busybox'), false);
assert.ok(readFileSync('/app/package.json').length);
assert.ok(readFileSync('/app/scripts/create-user.js').length);
const entryFiles = readdirSync('/app/build/client/_app/immutable/entry');
assert.ok(entryFiles.length > 0);
assert.ok(readFileSync('/app/build/client/_app/immutable/entry/' + entryFiles[0]).length);
execFileSync('sh', ['-c', 'umask 077; exec tar -czf /dev/null -C /app/uploads/images .']);
for (const name of ['eslint', 'playwright', 'typescript', 'vite', 'vitest', 'openapi-typescript']) {
	assert.throws(() => require.resolve(name), { code: 'MODULE_NOT_FOUND' });
}
assert.equal(process.versions.node.split('.')[0], '26');
const [, nodeMinor, nodePatch] = process.versions.node.split('.').map(Number);
assert.ok(nodeMinor > 15 || (nodeMinor === 15 && nodePatch >= 1));

const pixel = Buffer.from([25, 50, 75]);
const encoded = await sharp(pixel, { raw: { width: 1, height: 1, channels: 3 } })
	.webp({ lossless: true })
	.toBuffer();
assert.deepEqual(await sharp(encoded).raw().toBuffer(), pixel);

process.env.HOST = '127.0.0.1';
process.env.PORT = '0';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/enstorstark';
// Only seed a throwaway database on the shared, isolated loopback interface.
assert.ok(
	Object.values(networkInterfaces())
		.flat()
		.every((address) => address.internal)
);
const username = 'runtime-test';
const password = randomBytes(24).toString('hex');
const hash = await argon2.hash(password, ARGON2_OPTIONS);
assert.ok(await argon2.verify(hash, password));
const client = new MongoClient(process.env.MONGO_URI);
try {
	await client.db().collection('users').insertOne({ username, password: hash });
} finally {
	await client.close();
}

const { server } = await import('./build/index.js');
if (!server.listening) await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
for (const path of ['/', '/about', '/feed.xml']) {
	assert.equal((await fetch(base + path)).status, 200);
}
const login = await fetch(base + '/login');
assert.equal(login.status, 200);
assert.match(login.headers.get('content-security-policy'), /object-src 'none'/);
assert.equal((await fetch(base + '/login', { method: 'POST' })).status, 403);
assert.equal((await fetch(base + '/api/v1/sessions/current', { method: 'DELETE' })).status, 401);

const created = await fetch(base + '/api/v1/sessions', {
	method: 'POST',
	headers: { 'content-type': 'application/json' },
	body: JSON.stringify({ username, password })
});
assert.equal(created.status, 201);
const { token } = await created.json();
const current = (method) =>
	fetch(base + '/api/v1/sessions/current', {
		method,
		headers: { authorization: 'Bearer ' + token }
	});
const authenticated = await current('GET');
assert.equal(authenticated.status, 200);
assert.equal((await authenticated.json()).user.username, username);
assert.equal((await current('DELETE')).status, 204);
assert.equal((await current('GET')).status, 401);
console.log('Production runtime verified');
process.exit(0);
