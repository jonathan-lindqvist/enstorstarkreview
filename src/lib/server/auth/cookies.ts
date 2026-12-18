import { dev } from '$app/environment';
import type { Cookies } from '@sveltejs/kit';
import type { Session } from '../auth';

export const sessionCookieName = 'auth_session';

export const setWebSessionCookie = (cookies: Cookies, session: Session | null): void => {
	const attributes = { path: '/', httpOnly: true, secure: !dev, sameSite: 'lax' } as const;
	if (session) {
		cookies.set(sessionCookieName, session.id, { ...attributes, expires: session.expiresAt });
	} else {
		cookies.delete(sessionCookieName, attributes);
	}
};
