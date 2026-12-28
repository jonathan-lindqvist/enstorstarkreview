import { expect } from '@playwright/test';
import { login } from './fixtures/browser';
import {
	storedTokenKey,
	auditLogs,
	isolatedQuota,
	loginRateLimits,
	publisherPassword,
	publisherUsername,
	sessions,
	test
} from './fixtures/reviews';

// Exercise native cookie transport without background client preloads renewing first.
test.use({ javaScriptEnabled: false });

const dayMs = 24 * 60 * 60 * 1000;
const logoutPath = '/logout';

test('renews secure web cookies and clears a revoked session after API logout', async ({
	page
}) => {
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	const cookie = (await page.context().cookies()).find((item) => item.name === 'auth_session');
	if (!cookie) throw new Error('Inloggningen skapade ingen sessionscookie.');
	expect({ path: cookie.path, httpOnly: cookie.httpOnly, sameSite: cookie.sameSite }).toEqual({
		path: '/',
		httpOnly: true,
		sameSite: 'Lax'
	});
	// The managed preview is a production build; development deliberately permits HTTP cookies.
	if (!process.env.PLAYWRIGHT_TEST_BASE_URL) expect(cookie.secure).toBe(true);

	const previousExpiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
	const update = await sessions.updateOne(
		{ _id: storedTokenKey(cookie.value) },
		{ $set: { expires_at: previousExpiry } }
	);
	expect(update.matchedCount).toBe(1);
	const renewed = await page.reload();
	// Playwright's headers() hides security headers; allHeaders() includes Set-Cookie.
	const cookieAttributes = (await renewed?.allHeaders())?.['set-cookie']
		?.split(';')
		.slice(1)
		.join(';');
	expect(cookieAttributes).toContain('HttpOnly');
	expect(cookieAttributes).toContain('SameSite=Lax');
	expect(cookieAttributes).toContain('Path=/');
	if (!process.env.PLAYWRIGHT_TEST_BASE_URL) expect(cookieAttributes).toContain('Secure');
	const session = await sessions.findOne({ _id: storedTokenKey(cookie.value) });
	if (!session) throw new Error('Missing renewed session');
	expect(session.expires_at.getTime()).toBeGreaterThan(previousExpiry.getTime());
	const renewedCookie = (await page.context().cookies()).find(
		({ name }) => name === 'auth_session'
	);
	if (!renewedCookie) throw new Error('Missing renewed web cookie');
	expect(Math.abs(renewedCookie.expires * 1000 - session.expires_at.getTime())).toBeLessThan(1000);
	await expect(page).toHaveURL('/');

	const logout = await page.request.delete('/api/v1/sessions/current', {
		headers: { authorization: `Bearer ${cookie.value}` }
	});
	expect(logout.status()).toBe(204);
	expect(await logout.text()).toBe('');
	expect(logout.headers()['set-cookie']).toBeUndefined();
	expect(await sessions.countDocuments({ _id: storedTokenKey(cookie.value) })).toBe(0);
	await page.goto('/admin/reviews/create');
	await expect(page).toHaveURL(/\/login$/);
	expect(
		(await page.context().cookies()).filter((item) => item.name === 'auth_session')
	).toHaveLength(0);
});

test('signs out from the reviewer menu and revokes only the current session', async ({
	page,
	request,
	baseURL
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto('/');
	const logoutButton = page.getByRole('button', { name: 'Logga ut', exact: true });
	await expect(logoutButton).toHaveCount(0);
	const independentLogin = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			data: { username: publisherUsername, password: publisherPassword }
		})
	);
	expect(independentLogin.status()).toBe(201);
	const independentToken = (await independentLogin.json()).token;
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	const cookie = (await page.context().cookies()).find(({ name }) => name === 'auth_session');
	if (!cookie) throw new Error('Missing web session');

	const expiryBeforeRejectedRequests = (
		await sessions.findOne({ _id: storedTokenKey(cookie.value) })
	)?.expires_at;
	expect(expiryBeforeRejectedRequests).toBeInstanceOf(Date);
	const protectedHeaders = { cookie: `auth_session=${cookie.value}` };
	const get = await request.get(logoutPath, { headers: protectedHeaders, maxRedirects: 0 });
	expect(get.status()).toBe(405);
	const crossOrigin = await request.post(logoutPath, {
		headers: { ...protectedHeaders, origin: 'https://other.invalid' },
		data: {},
		maxRedirects: 0
	});
	expect(crossOrigin.status()).toBe(403);
	const bearerOnly = await request.post(logoutPath, {
		headers: {
			origin: new URL(baseURL!).origin,
			authorization: `Bearer ${cookie.value}`
		},
		maxRedirects: 0
	});
	expect(bearerOnly.status()).toBe(303);
	expect((await sessions.findOne({ _id: storedTokenKey(cookie.value) }))?.expires_at).toEqual(
		expiryBeforeRejectedRequests
	);

	await expect(logoutButton).toBeVisible({ timeout: 3000 });
	await logoutButton.focus();
	const posted = page.waitForResponse(
		(response) => response.url().endsWith(logoutPath) && response.request().method() === 'POST'
	);
	await page.keyboard.press('Enter');
	const response = await posted;
	expect(response.status()).toBe(303);
	expect(response.headers()['cache-control']).toBe('private, no-store');
	await expect(page).toHaveURL('/');
	await expect(logoutButton).toHaveCount(0);
	expect((await page.context().cookies()).some(({ name }) => name === 'auth_session')).toBe(false);
	expect(await sessions.countDocuments({ _id: storedTokenKey(cookie.value) })).toBe(0);
	expect(
		await auditLogs.countDocuments({
			eventType: 'logout',
			outcome: 'success',
			username: publisherUsername,
			'details.channel': 'web'
		})
	).toBe(1);
	const oldBearer = await request.get('/api/v1/sessions/current', {
		headers: { authorization: `Bearer ${cookie.value}` }
	});
	expect(oldBearer.status()).toBe(401);
	expect(await oldBearer.json()).toMatchObject({ code: 'unauthorized' });
	const oldCookie = await request.get('/admin/reviews/create', {
		headers: { cookie: `auth_session=${cookie.value}` },
		maxRedirects: 0
	});
	expect(oldCookie.headers()['location']).toBe('/login');
	const independent = await request.get('/api/v1/sessions/current', {
		headers: { authorization: `Bearer ${independentToken}` }
	});
	expect(independent.status()).toBe(200);
	const retry = await page.request.post(logoutPath, {
		headers: { origin: new URL(baseURL!).origin },
		maxRedirects: 0
	});
	expect(retry.status()).toBe(303);
});

test('rejects sessions at the 30-day cutoff even with a later stored expiry', async ({
	page,
	request
}) => {
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	const cookie = (await page.context().cookies()).find(({ name }) => name === 'auth_session');
	if (!cookie) throw new Error('Missing web session');
	const now = Date.now();
	await sessions.updateOne(
		{ _id: storedTokenKey(cookie.value) },
		{ $set: { created_at: new Date(now - 30 * dayMs), expires_at: new Date(now + dayMs) } }
	);

	const rejected = await request.get('/api/v1/sessions/current', {
		headers: { authorization: `Bearer ${cookie.value}` }
	});
	expect(rejected.status()).toBe(401);
	expect(await rejected.json()).toMatchObject({ code: 'unauthorized' });
	await page.goto('/admin/reviews/create');
	await expect(page).toHaveURL(/\/login$/);
	expect((await page.context().cookies()).some(({ name }) => name === 'auth_session')).toBe(false);
});

test('revocation survives concurrent API renewal and browser logout', async ({
	page,
	request,
	baseURL
}) => {
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	const cookie = (await page.context().cookies()).find(({ name }) => name === 'auth_session');
	if (!cookie) throw new Error('Missing web session');

	const previousExpiry = new Date(Date.now() + dayMs);
	const update = await sessions.updateOne(
		{ _id: storedTokenKey(cookie.value) },
		{ $set: { expires_at: previousExpiry } }
	);
	expect(update.matchedCount).toBe(1);

	const bearer = { authorization: `Bearer ${cookie.value}` };
	const [activity, logout] = await Promise.all([
		request.get('/api/v1/sessions/current', { headers: bearer }),
		request.post(logoutPath, {
			headers: { cookie: `auth_session=${cookie.value}`, origin: new URL(baseURL!).origin },
			maxRedirects: 0
		})
	]);
	expect(logout.status()).toBe(303);
	expect((logout.headers()['set-cookie'] ?? '').startsWith('auth_session=;')).toBe(true);
	// Either request may reach MongoDB first. A completed renewal cannot outlive revocation.
	expect([200, 401]).toContain(activity.status());
	if (activity.ok()) {
		expect(Date.parse((await activity.json()).expiresAt)).toBeGreaterThan(previousExpiry.getTime());
	}
	expect(await sessions.countDocuments({ _id: storedTokenKey(cookie.value) })).toBe(0);

	const oldBearer = await request.get('/api/v1/sessions/current', { headers: bearer });
	expect(oldBearer.status()).toBe(401);
	expect(await oldBearer.json()).toMatchObject({ code: 'unauthorized' });
	const oldCookie = await request.get('/admin/reviews/create', {
		headers: { cookie: `auth_session=${cookie.value}` },
		maxRedirects: 0
	});
	expect(oldCookie.headers()['location']).toBe('/login');
});

test('rejects unexpired Lucia cookies and API tokens without refreshing their stored row', async ({
	request
}) => {
	const signedIn = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			data: { username: publisherUsername, password: publisherPassword }
		})
	);
	expect(signedIn.status()).toBe(201);
	const { token } = await signedIn.json();
	const current = await sessions.findOne({ _id: storedTokenKey(token) });
	if (!current?.created_at) throw new Error('Missing session sign-in time');
	const legacy = { ...current, _id: 'a'.repeat(40), expires_at: new Date(Date.now() + dayMs) };
	await sessions.insertOne(legacy);
	try {
		const api = await request.get('/api/v1/sessions/current', {
			headers: { authorization: `Bearer ${legacy._id}` }
		});
		expect(api.status()).toBe(401);
		expect(await api.json()).toMatchObject({ code: 'unauthorized' });
		expect(api.headers()['set-cookie']).toBeUndefined();
		const web = await request.get('/admin/reviews/create', {
			headers: { cookie: `auth_session=${legacy._id}` },
			maxRedirects: 0
		});
		expect(web.status()).toBe(302);
		expect(web.headers().location).toBe('/login');
		expect(web.headers()['set-cookie']).toMatch(/^auth_session=;/);
		expect(await sessions.findOne({ _id: legacy._id })).toEqual(legacy);
		expect(await sessions.findOne({ _id: current._id })).toEqual(current);
	} finally {
		await sessions.deleteOne({ _id: legacy._id, user_id: current.user_id });
	}
});

test('rejects a session with a valid-looking expiry and no sign-in time', async ({ request }) => {
	const signedIn = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			data: { username: publisherUsername, password: publisherPassword }
		})
	);
	expect(signedIn.status()).toBe(201);
	const { token } = await signedIn.json();
	await sessions.updateOne({ _id: storedTokenKey(token) }, { $unset: { created_at: '' } });

	const rejected = await request.get('/api/v1/sessions/current', {
		headers: { authorization: `Bearer ${token}` }
	});
	expect(rejected.status()).toBe(401);
	expect(await rejected.json()).toMatchObject({ code: 'unauthorized' });
});

test('renews API activity up to the absolute deadline and denies idle expiry', async ({
	request
}) => {
	const signedIn = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			data: { username: publisherUsername, password: publisherPassword }
		})
	);
	expect(signedIn.status()).toBe(201);
	const { token, expiresAt } = await signedIn.json();
	const stored = await sessions.findOne({ _id: storedTokenKey(token) });
	if (!stored?.created_at) throw new Error('Missing session sign-in time');
	expect(Math.abs(Date.parse(expiresAt) - stored.created_at.getTime() - 14 * dayMs)).toBeLessThan(
		1000
	);
	const now = Date.now();
	const createdAt = new Date(now - 29 * dayMs);
	await sessions.updateOne(
		{ _id: storedTokenKey(token) },
		{ $set: { created_at: createdAt, expires_at: new Date(now + 60000) } }
	);
	const headers = { authorization: `Bearer ${token}` };
	const current = await request.get('/api/v1/sessions/current', { headers });
	expect(current.status()).toBe(200);
	const absoluteExpiry = createdAt.getTime() + 30 * dayMs;
	expect(Date.parse((await current.json()).expiresAt)).toBe(absoluteExpiry);
	expect((await sessions.findOne({ _id: storedTokenKey(token) }))?.expires_at.getTime()).toBe(
		absoluteExpiry
	);

	await sessions.updateOne({ _id: storedTokenKey(token) }, { $set: { expires_at: new Date() } });
	const expired = await request.get('/api/v1/sessions/current', { headers });
	expect(expired.status()).toBe(401);
	expect(await expired.json()).toMatchObject({ code: 'unauthorized' });
});

test('password sign-in rotates only the session presented on that transport', async ({
	page,
	request
}) => {
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	const web = (await page.context().cookies()).find(({ name }) => name === 'auth_session');
	if (!web) throw new Error('Missing web session');
	const credentials = { username: publisherUsername, password: publisherPassword };
	const api = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			data: credentials,
			headers: { cookie: `auth_session=${web.value}` }
		})
	);
	expect(api.status()).toBe(201);
	expect(await sessions.countDocuments({ _id: storedTokenKey(web.value) })).toBe(1);
	const { token } = await api.json();
	const headers = { authorization: `Bearer ${token}` };
	const failed = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', {
			data: { ...credentials, password: 'a-wrong-test-password' },
			headers
		})
	);
	expect(failed.status()).toBe(401);
	expect(await sessions.countDocuments({ _id: storedTokenKey(token) })).toBe(1);

	const replaced = await isolatedQuota(loginRateLimits, () =>
		request.post('/api/v1/sessions', { data: credentials, headers })
	);
	expect(replaced.status()).toBe(201);
	expect((await replaced.json()).token === token).toBe(false);
	expect(await sessions.countDocuments({ _id: storedTokenKey(token) })).toBe(0);
	expect(await sessions.countDocuments({ _id: storedTokenKey(web.value) })).toBe(1);
	await isolatedQuota(loginRateLimits, () => login(page, publisherUsername, publisherPassword));
	const newWeb = (await page.context().cookies()).find(({ name }) => name === 'auth_session');
	expect(Boolean(newWeb && newWeb.value !== web.value)).toBe(true);
	expect(await sessions.countDocuments({ _id: storedTokenKey(web.value) })).toBe(0);
});
