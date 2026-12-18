import {
	recordSessionActivity,
	sessionCookieName,
	setWebSessionCookie,
	validateSession
} from '#lib/server/auth.js';
import { authenticateApiRequest } from '#lib/server/api/auth.js';
import type { RequestEvent } from '@sveltejs/kit';

const passiveRoutes = new Set([
	'/api/[...path]',
	'/api/v1/images/[filename]',
	'/api/v1/push-devices',
	'/api/v1/push-devices/removal',
	'/api/v1/sessions',
	'/feed.xml',
	'/images/[filename]',
	'/logout',
	'/sitemap.xml'
]);

const countsAsSessionActivity = ({ request, route }: RequestEvent): boolean =>
	route.id !== null &&
	!passiveRoutes.has(route.id) &&
	request.method !== 'HEAD' &&
	request.method !== 'OPTIONS' &&
	!(route.id === '/api/v1/sessions/current' && request.method === 'DELETE') &&
	!(route.id === '/login' && request.method === 'POST') &&
	!request.headers.get('sec-purpose')?.includes('prefetch');

export const authenticateRequest = async (event: RequestEvent, isApiRequest: boolean) => {
	// Capture presence before validation can clear an invalid or revoked cookie.
	const webSessionId = isApiRequest ? undefined : event.cookies.get(sessionCookieName);
	const hasSessionCookie = webSessionId !== undefined;

	// The API accepts only bearer tokens and never reads or writes the session cookie.
	const validation = isApiRequest
		? await authenticateApiRequest(event.request.headers.get('authorization'), validateSession)
		: webSessionId
			? await validateSession(webSessionId)
			: { user: null, session: null };
	const session =
		validation.session && countsAsSessionActivity(event)
			? await recordSessionActivity(validation.session)
			: validation.session;
	const user = session ? validation.user : null;

	if (
		webSessionId &&
		(!session || session.expiresAt.getTime() !== validation.session?.expiresAt.getTime())
	) {
		setWebSessionCookie(event.cookies, session);
	}

	event.locals.user = user;
	event.locals.session = session;

	return { hasSessionCookie, isAuthenticated: Boolean(user) };
};
