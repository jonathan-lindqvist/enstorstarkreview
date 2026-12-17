import { fail, redirect } from '@sveltejs/kit';
import type { Actions } from './$types';
import { setWebSessionCookie } from '#lib/server/auth.js';
import { getRequestIp } from '#lib/server/request.js';
import { loginWithPassword } from '#lib/server/login/login.js';
import { loginDependencies } from '#lib/server/login/production.js';

export const actions: Actions = {
	login: async (event) => {
		const { request, cookies } = event;
		const formData = await request.formData();

		const result = await loginWithPassword(
			{
				username: formData.get('username'),
				password: formData.get('password'),
				ip: getRequestIp(event),
				channel: 'web'
			},
			loginDependencies,
			{ previousSessionId: event.locals.session?.id }
		);

		if (!result.ok) {
			return fail(result.kind === 'rate_limited' ? 429 : 400, { message: result.message });
		}

		setWebSessionCookie(cookies, result.session);

		throw redirect(302, '/admin/reviews');
	}
};
