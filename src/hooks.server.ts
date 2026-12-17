import { start_mongo } from '#lib/db/db.js';
import {
	recordSessionActivity,
	sessionCookieName,
	setWebSessionCookie,
	validateSession
} from '#lib/server/auth.js';
import { authenticateApiRequest, isApiPath } from '#lib/server/api/auth.js';
import { applyResponseCachePolicy } from '#lib/server/cache-policy.js';
import { parseTheme, THEME_COOKIE } from '#lib/theme.js';
import { ANALYTICS_COOKIE, parseAnalyticsConsent } from '#lib/preferences.js';
import type { Handle, RequestEvent } from '@sveltejs/kit';

start_mongo()
	.then(() => {
		console.log('Mongo started');
	})
	.catch((error) => {
		console.error(error);
	});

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

export const handle: Handle = async ({ event, resolve }) => {
	const isApiRequest = isApiPath(event.url.pathname);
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

	// Render the saved theme into <html> so the first paint already uses it.
	const theme = parseTheme(event.cookies.get(THEME_COOKIE));
	const analyticsConsent = parseAnalyticsConsent(event.cookies.get(ANALYTICS_COOKIE));
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replace('%app.theme%', theme)
				.replace('%app.analyticsConsent%', analyticsConsent === 'granted' ? 'granted' : 'denied')
	});
	// resolve includes cookies from session renewal and route actions in the response headers.
	applyResponseCachePolicy(response, {
		method: event.request.method,
		routeId: event.route.id,
		isApiRequest,
		hasSessionCookie,
		isAuthenticated: Boolean(user)
	});
	response.headers.set('x-content-type-options', 'nosniff');
	response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
	response.headers.set('x-frame-options', 'DENY');
	response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(self)');

	return response;
};
