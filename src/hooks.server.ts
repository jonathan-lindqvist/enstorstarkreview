import { start_mongo } from '#lib/db/db.js';
import { authenticateRequest } from '#lib/server/auth/request.js';
import { isApiPath } from '#lib/server/api/auth.js';
import { applyResponseCachePolicy } from '#lib/server/cache-policy.js';
import { parseTheme, THEME_COOKIE } from '#lib/theme.js';
import { ANALYTICS_COOKIE, parseAnalyticsConsent } from '#lib/preferences.js';
import { dev } from '$app/env';
import { isForbiddenWebOrigin } from '#lib/server/request-origin.js';
import type { RequestEvent } from '@sveltejs/kit';
import type { Handle, ResolveOptions } from '@sveltejs/kit/hooks';

start_mongo()
	.then(() => {
		console.log('Mongo started');
	})
	.catch((error) => {
		console.error(error);
	});

const withSecurityHeaders = (response: Response): Response => {
	response.headers.set('x-content-type-options', 'nosniff');
	response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
	response.headers.set('x-frame-options', 'DENY');
	response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(self)');
	return response;
};

const pageOptions = (event: RequestEvent): ResolveOptions => {
	// Render the saved theme into <html> so the first paint already uses it.
	const theme = parseTheme(event.cookies.get(THEME_COOKIE));
	const analyticsConsent = parseAnalyticsConsent(event.cookies.get(ANALYTICS_COOKIE));
	return {
		transformPageChunk: ({ html }) =>
			html
				.replace('%app.theme%', theme)
				.replace('%app.analyticsConsent%', analyticsConsent === 'granted' ? 'granted' : 'denied')
	};
};

export const handle: Handle = async ({ event, resolve }) => {
	if (!dev && isForbiddenWebOrigin(event.request, event.url)) {
		const message = 'Förfrågan kunde inte verifieras.';
		const response =
			event.request.headers.get('accept') === 'application/json'
				? Response.json({ message }, { status: 403 })
				: new Response(message, { status: 403 });
		response.headers.set('cache-control', 'private, no-store');
		return withSecurityHeaders(response);
	}
	const isApiRequest = isApiPath(event.url.pathname);
	const auth = await authenticateRequest(event, isApiRequest);
	const response = await resolve(event, isApiRequest ? undefined : pageOptions(event));
	// resolve includes cookies from session renewal and route actions in the response headers.
	applyResponseCachePolicy(response, {
		method: event.request.method,
		routeId: event.route.id,
		isApiRequest,
		...auth
	});
	return withSecurityHeaders(response);
};
