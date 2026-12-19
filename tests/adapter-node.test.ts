import { spawn } from 'node:child_process';
import { expect } from '@playwright/test';
import {
	storedTokenKey,
	isolatedQuota,
	loginRateLimits,
	publisherPassword,
	publisherUsername,
	sessions,
	test
} from './fixtures/reviews';

test('adapter-node enforces the public web origin and accepts bodyless native logout', async ({
	request
}) => {
	test.skip(Boolean(process.env.PLAYWRIGHT_TEST_BASE_URL), 'Requires the managed production build');
	const server = spawn(process.execPath, ['build/index.js'], {
		env: {
			NODE_ENV: 'production',
			MONGO_URI: process.env.MONGO_URI,
			HOST: '127.0.0.1',
			PORT: '0'
		},
		stdio: ['ignore', 'pipe', 'inherit']
	});
	let output = '';
	server.stdout.on('data', (chunk) => {
		output += chunk;
	});
	try {
		const address = () => output.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
		await expect.poll(() => Boolean(address())).toBe(true);
		const base = address()!;
		// Production preserves Host and uses adapter-node's default HTTPS scheme.
		const origin = base.replace('http:', 'https:');
		// Anonymous proxy check. No credentials or login quota are needed.
		for (const source of [origin, 'https://foreign.example', undefined]) {
			const result = await request.post(base + '/logout', {
				headers: source ? { origin: source } : {},
				maxRedirects: 0
			});
			expect(result.status()).toBe(source === origin ? 303 : 403);
			expect(result.headers()['set-cookie']).toBeUndefined();
		}
		const asset = base + '/favicon.svg';
		const get = await request.get(asset);
		expect(get.status()).toBe(200);
		const etag = get.headers().etag;
		expect(etag).toBeTruthy();
		expect((await request.head(asset)).headers().etag).toBe(etag);
		expect((await request.get(asset, { headers: { 'if-none-match': etag } })).status()).toBe(304);

		await isolatedQuota(loginRateLimits, async () => {
			const action = base + '/login?/login';
			const form = { username: publisherUsername, password: 'incorrect-password' };
			const headers = { accept: 'application/json', 'x-sveltekit-action': 'true' };
			for (const source of [headers, { ...headers, origin: 'https://foreign.example' }]) {
				const denied = await request.post(action, { form, headers: source });
				expect(denied.status()).toBe(403);
				expect(denied.headers()['set-cookie']).toBeUndefined();
			}
			expect(await loginRateLimits.countDocuments()).toBe(0);
			const invalid = await request.post(action, { form, headers: { ...headers, origin } });
			expect(invalid.status()).toBe(400);
			const login = await request.post(base + '/api/v1/sessions', {
				data: { username: publisherUsername, password: publisherPassword }
			});
			expect(login.status()).toBe(201);
			const { token } = await login.json();
			const logout = base + '/api/v1/sessions/current';
			const encoded = base + '/%61pi/v1/sessions/current';
			const key = { _id: storedTokenKey(token) };
			const before = await sessions.findOne(key);
			expect(before).not.toBeNull();
			const cookie = 'auth_session=' + token;
			for (const url of [logout, encoded]) {
				const read = await request.get(url, { headers: { cookie } });
				expect(read.status()).toBe(401);
				expect(await read.json()).toMatchObject({ code: 'unauthorized' });
				expect(read.headers()['set-cookie']).toBeUndefined();
				const denied = await request.delete(url, {
					headers: url === encoded ? { cookie, origin } : { cookie }
				});
				expect(denied.status()).toBe(401);
				expect(await denied.json()).toMatchObject({ code: 'unauthorized' });
				expect(denied.headers()['set-cookie']).toBeUndefined();
				expect(await sessions.findOne(key)).toEqual(before);
			}
			const revoked = await request.delete(encoded, {
				headers: { authorization: 'Bearer ' + token }
			});
			expect(revoked.status()).toBe(204);
			expect(revoked.headers()['set-cookie']).toBeUndefined();
			expect(await sessions.countDocuments(key)).toBe(0);
		});
	} finally {
		// adapter-node drains HTTP on SIGTERM, but the Mongo client keeps the process alive.
		server.kill('SIGKILL');
	}
});
