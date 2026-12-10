import { expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ logoutSession: vi.fn(), setWebSessionCookie: vi.fn() }));
vi.mock('$lib/server/auth', () => auth);
vi.mock('$lib/server/request', () => ({ getRequestIp: () => '203.0.113.10' }));

import { POST } from './+server';

it('retains the web cookie and returns a retryable error when revocation fails', async () => {
	const url = new URL('https://review.example/login/logga-ut');
	const request = new Request(url, { method: 'POST', headers: { origin: url.origin } });
	auth.logoutSession.mockRejectedValueOnce(new Error('store unavailable'));
	const response = await POST({
		locals: { user: { username: 'test' }, session: { id: 'current-session' } },
		request,
		url
	} as Parameters<typeof POST>[0]);
	expect(response.status).toBe(503);
	expect(await response.text()).toContain('försök igen');
	expect(auth.logoutSession).toHaveBeenCalledExactlyOnceWith('current-session', {
		username: 'test',
		ip: '203.0.113.10',
		channel: 'web'
	});
	expect(auth.setWebSessionCookie).not.toHaveBeenCalled();
});
