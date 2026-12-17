// Run through stdin in the production image, on an isolated loopback network.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
assert.equal(process.getuid(), 1000);
assert.equal(existsSync('/usr/local/bin/npm'), false);
assert.equal(existsSync('/bin/busybox'), false);
execFileSync('sh', ['-c', 'umask 077; exec tar -czf /dev/null -C /app/uploads/images .']);
for (const name of ['eslint', 'playwright', 'typescript', 'vite', 'vitest', 'openapi-typescript']) {
	assert.throws(() => require.resolve(name), { code: 'MODULE_NOT_FOUND' });
}
assert.equal(process.versions.node.split('.')[0], '26');
for (const name of ['argon2', 'sharp', 'mongodb']) await import(name);

process.env.HOST = '127.0.0.1';
process.env.PORT = '0';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/enstorstark';
const { server } = await import('./build/index.js');
if (!server.listening) await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
const login = await fetch(base + '/login');
assert.equal(login.status, 200);
assert.match(login.headers.get('content-security-policy'), /object-src 'none'/);
assert.equal((await fetch(base + '/login', { method: 'POST' })).status, 403);
assert.equal((await fetch(base + '/api/v1/sessions/current', { method: 'DELETE' })).status, 401);
console.log('Production runtime verified');
process.exit(0);
