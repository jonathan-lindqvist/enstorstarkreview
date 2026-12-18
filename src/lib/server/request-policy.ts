import { isApiRoute } from './api/auth';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Only the bearer-only channel may bypass the production origin check for writes.
export const requestPolicy = (
	request: Request,
	url: URL,
	routeId: string | null,
	development = false
): 'api' | 'web' | 'forbidden' => {
	if (isApiRoute(routeId, url.pathname)) return 'api';
	if (
		!development &&
		!SAFE_METHODS.has(request.method) &&
		request.headers.get('origin') !== url.origin
	) {
		return 'forbidden';
	}
	return 'web';
};
