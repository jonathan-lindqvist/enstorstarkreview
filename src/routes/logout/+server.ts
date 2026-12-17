import { redirect, text, type RequestHandler } from '@sveltejs/kit';
import { logoutSession, setWebSessionCookie } from '#lib/server/auth.js';
import { getRequestIp } from '#lib/server/request.js';

export const POST: RequestHandler = async (event) => {
	const { cookies, locals, request, url } = event;
	if (request.headers.get('origin') !== url.origin) {
		return text('Utloggningen måste startas från webbplatsens meny.', { status: 403 });
	}

	if (locals.user && locals.session) {
		try {
			await logoutSession(locals.session.id, {
				username: locals.user.username,
				ip: getRequestIp(event),
				channel: 'web'
			});
		} catch {
			return text('Kunde inte logga ut. Gå tillbaka och försök igen.', { status: 503 });
		}
		setWebSessionCookie(cookies, null);
	}
	redirect(303, '/');
};
